package com.basketverse.desktop.media;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.TimeUnit;

/**
 * Accès aux programmes ffmpeg et ffprobe embarqués (org.bytedeco:ffmpeg, build LGPL, extraits au
 * premier usage par JavaCPP). Pour le développement, {@code -Dbasketverse.ffmpeg=<dossier>} désigne
 * un dossier contenant déjà ffmpeg et ffprobe.
 */
public final class FfmpegTools {

    /** Encodeurs retenus pour produire un WebM lisible par le Chromium embarqué. */
    public record Encoders(String video, String audio, List<String> extraArgs) {}

    private final Path ffmpeg;
    private final Path ffprobe;
    private Encoders encoders;

    public FfmpegTools(Path ffmpeg, Path ffprobe) {
        this.ffmpeg = ffmpeg;
        this.ffprobe = ffprobe;
    }

    /** Localise les programmes : propriété système, sinon binaires embarqués. Peut prendre quelques secondes. */
    public static FfmpegTools locate() {
        String dir = System.getProperty("basketverse.ffmpeg");
        if (dir != null && !dir.isBlank()) {
            return new FfmpegTools(executable(Path.of(dir), "ffmpeg"), executable(Path.of(dir), "ffprobe"));
        }
        try {
            String f = org.bytedeco.javacpp.Loader.load(org.bytedeco.ffmpeg.ffmpeg.class);
            String p = org.bytedeco.javacpp.Loader.load(org.bytedeco.ffmpeg.ffprobe.class);
            return new FfmpegTools(Path.of(f), Path.of(p));
        } catch (Throwable t) {
            throw new IllegalStateException("FFmpeg embarqué indisponible : " + t.getMessage(), t);
        }
    }

    private static Path executable(Path dir, String name) {
        Path exe = dir.resolve(name + (System.getProperty("os.name", "").toLowerCase().contains("win") ? ".exe" : ""));
        if (!Files.isExecutable(exe)) throw new IllegalStateException("Programme introuvable : " + exe);
        return exe;
    }

    public Path ffmpeg() {
        return ffmpeg;
    }

    public Path ffprobe() {
        return ffprobe;
    }

    /** Choisit, parmi les encodeurs disponibles, VP9 puis VP8 puis AV1 (vidéo), Opus puis Vorbis (audio). */
    public synchronized Encoders encoders() throws IOException, InterruptedException {
        if (encoders == null) encoders = choose(availableEncoders());
        return encoders;
    }

    private String mp4Encoder;

    /** Encodeur vidéo pour l'export MP4 : H.264 matériel ou système si présent, sinon MPEG-4 (toujours présent). */
    public synchronized String mp4VideoEncoder() throws IOException, InterruptedException {
        if (mp4Encoder == null) mp4Encoder = chooseMp4(availableEncoders());
        return mp4Encoder;
    }

    static String chooseMp4(Set<String> available) {
        for (String e : List.of("h264_mf", "h264_videotoolbox", "libopenh264", "h264_qsv", "h264_amf", "h264_nvenc")) {
            if (available.contains(e)) return e;
        }
        return "mpeg4";
    }

    static Encoders choose(Set<String> available) {
        String video = available.contains("libvpx-vp9") ? "libvpx-vp9"
                : available.contains("libvpx") ? "libvpx"
                : available.contains("libsvtav1") ? "libsvtav1" : null;
        if (video == null) throw new IllegalStateException("Aucun encodeur VP9, VP8 ou AV1 dans FFmpeg");
        List<String> extra = new ArrayList<>();
        String audio;
        if (available.contains("libopus")) {
            audio = "libopus";
        } else if (available.contains("libvorbis")) {
            audio = "libvorbis";
        } else if (available.contains("opus")) {
            audio = "opus";
            extra.addAll(List.of("-strict", "-2"));
        } else {
            throw new IllegalStateException("Aucun encodeur Opus ou Vorbis dans FFmpeg");
        }
        return new Encoders(video, audio, List.copyOf(extra));
    }

    private Set<String> availableEncoders() throws IOException, InterruptedException {
        Process p = new ProcessBuilder(ffmpeg.toString(), "-hide_banner", "-encoders").redirectErrorStream(true).start();
        String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        if (!p.waitFor(30, TimeUnit.SECONDS)) p.destroyForcibly();
        return parseEncoders(out);
    }

    /** Lignes de la forme « V....D libvpx-vp9  libvpx VP9 (codec vp9) ». */
    static Set<String> parseEncoders(String listing) {
        Set<String> names = new HashSet<>();
        for (String line : listing.split("\\R")) {
            String t = line.trim();
            String[] parts = t.split("\\s+");
            if (parts.length >= 2 && parts[0].length() == 6 && "VAS".indexOf(parts[0].charAt(0)) >= 0 && !parts[1].equals("=")) {
                names.add(parts[1]);
            }
        }
        return names;
    }
}
