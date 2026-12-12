package com.basketverse.desktop.media;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

/** Ligne de commande de conversion en WebM et lecture de la progression de ffmpeg. */
public final class Transcode {

    /** Largeur maximale conservée : au-delà, la vidéo est réduite (analyse sur écran, fichier plus léger). */
    public static final int MAX_WIDTH = 1920;

    private Transcode() {}

    /**
     * Images-clés toutes les secondes environ pour un déplacement image par image réactif (F-VID-02).
     * Réglage VP9 « temps réel » rapide, qualité constante (crf) adaptée à l'analyse.
     */
    public static List<String> command(Path ffmpeg, Path input, Path output, FfmpegTools.Encoders enc, double fps) {
        int gop = (int) Math.max(1, Math.round(fps > 0 ? fps : 30));
        List<String> c = new ArrayList<>(List.of(ffmpeg.toString(), "-hide_banner", "-nostdin", "-y", "-loglevel", "error",
                "-i", input.toString(), "-map", "0:v:0", "-map", "0:a:0?", "-sn", "-dn",
                "-vf", "scale=w='trunc(min(" + MAX_WIDTH + ",iw)/2)*2':h=-2", "-c:v", enc.video()));
        switch (enc.video()) {
            case "libvpx-vp9" -> c.addAll(List.of("-deadline", "realtime", "-cpu-used", "6", "-row-mt", "1", "-crf", "30", "-b:v", "0"));
            case "libvpx" -> c.addAll(List.of("-deadline", "realtime", "-cpu-used", "6", "-crf", "10", "-b:v", "4M"));
            default -> c.addAll(List.of("-preset", "10", "-crf", "35"));
        }
        c.addAll(List.of("-g", String.valueOf(gop), "-c:a", enc.audio(), "-b:a", "96k"));
        c.addAll(enc.extraArgs());
        c.addAll(List.of("-f", "webm", "-progress", "pipe:1", "-nostats", output.toString()));
        return c;
    }

    /**
     * Conversion de l'export annoté (WebM rendu par React) en MP4 lisible partout : H.264 si l'encodeur choisi en
     * est un, sinon MPEG-4 (qualité constante) ; son AAC ; index en tête de fichier pour une lecture immédiate.
     */
    public static List<String> mp4Command(Path ffmpeg, Path input, Path output, String videoEncoder) {
        List<String> c = new ArrayList<>(List.of(ffmpeg.toString(), "-hide_banner", "-nostdin", "-y", "-loglevel", "error",
                "-i", input.toString(), "-map", "0:v:0", "-map", "0:a:0?", "-c:v", videoEncoder));
        if (videoEncoder.equals("mpeg4")) c.addAll(List.of("-q:v", "3", "-tag:v", "mp4v"));
        else c.addAll(List.of("-b:v", "8M"));
        c.addAll(List.of("-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", "-f", "mp4", output.toString()));
        return c;
    }

    /** Dimensions après réduction éventuelle (mêmes règles que le filtre scale). */
    public static int[] outputSize(int width, int height) {
        if (width <= 0 || height <= 0) return new int[] {width, height};
        int w = (Math.min(MAX_WIDTH, width) / 2) * 2;
        int h = (int) Math.round(height * (double) w / width / 2) * 2;
        return new int[] {w, h};
    }

    /**
     * Avancement 0..1 d'après une ligne de {@code -progress} (« out_time_us=… », ou « out_time_ms=… » qui est
     * aussi en microsecondes), ou -1 si la ligne ne renseigne pas l'avancement.
     */
    public static double progress(String line, long durationMs) {
        if (line.startsWith("progress=end")) return 1;
        if (durationMs <= 0) return -1;
        String value = null;
        if (line.startsWith("out_time_us=")) value = line.substring("out_time_us=".length());
        else if (line.startsWith("out_time_ms=")) value = line.substring("out_time_ms=".length());
        if (value == null) return -1;
        try {
            long us = Long.parseLong(value.trim());
            if (us < 0) return 0;
            return Math.min(0.999, us / 1000.0 / durationMs);
        } catch (NumberFormatException e) {
            return -1;
        }
    }
}
