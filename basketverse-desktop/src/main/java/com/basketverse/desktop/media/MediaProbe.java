package com.basketverse.desktop.media;

import com.fasterxml.jackson.databind.JsonNode;

import java.util.Locale;
import java.util.Set;

/**
 * Analyse d'une vidéo avant import (F-VID-01) : type de conteneur reconnu par sa signature, puis
 * caractéristiques lues par ffprobe. Décide si le Chromium embarqué peut la lire telle quelle.
 *
 * <p>Les versions libres de Chromium (dont JCEF) n'incluent pas les codecs propriétaires : H.264,
 * H.265 et AAC ne sont pas lisibles. Seuls VP8, VP9 et AV1 (vidéo), Opus et Vorbis (audio) le sont.</p>
 */
public final class MediaProbe {

    public enum Container { MP4, WEBM, UNKNOWN }

    /** Caractéristiques utiles de la vidéo. Les champs absents valent 0 ou null. */
    public record Info(String format, long durationMs, int width, int height, double fps, String videoCodec, String audioCodec) {}

    private static final Set<String> PLAYABLE_VIDEO = Set.of("vp8", "vp9", "av1");
    private static final Set<String> PLAYABLE_AUDIO = Set.of("opus", "vorbis");

    private MediaProbe() {}

    /** Reconnaît MP4/MOV (boîte « ftyp ») et WebM/Matroska (en-tête EBML) d'après les premiers octets. */
    public static Container sniff(byte[] head) {
        if (head.length >= 12 && head[4] == 'f' && head[5] == 't' && head[6] == 'y' && head[7] == 'p') return Container.MP4;
        if (head.length >= 4 && (head[0] & 0xFF) == 0x1A && (head[1] & 0xFF) == 0x45 && (head[2] & 0xFF) == 0xDF && (head[3] & 0xFF) == 0xA3) {
            return Container.WEBM;
        }
        return Container.UNKNOWN;
    }

    /** Lit la sortie {@code ffprobe -print_format json -show_format -show_streams}. */
    public static Info parse(JsonNode probe) {
        JsonNode video = null;
        JsonNode audio = null;
        for (JsonNode s : probe.path("streams")) {
            String type = s.path("codec_type").asText();
            boolean cover = s.path("disposition").path("attached_pic").asInt(0) == 1;
            if ("video".equals(type) && video == null && !cover) video = s;
            if ("audio".equals(type) && audio == null) audio = s;
        }
        double seconds = probe.path("format").path("duration").asDouble(0);
        if (seconds <= 0 && video != null) seconds = video.path("duration").asDouble(0);
        return new Info(
                probe.path("format").path("format_name").asText(""),
                Math.round(seconds * 1000),
                video == null ? 0 : video.path("width").asInt(0),
                video == null ? 0 : video.path("height").asInt(0),
                video == null ? 0 : frameRate(video.path("avg_frame_rate").asText(video.path("r_frame_rate").asText(""))),
                video == null ? null : video.path("codec_name").asText(null),
                audio == null ? null : audio.path("codec_name").asText(null));
    }

    /** Le Chromium embarqué lit-il cette vidéo sans conversion ? */
    public static boolean playableByEmbeddedChromium(Container container, Info info) {
        if (info.videoCodec() == null) return false;
        boolean videoOk = PLAYABLE_VIDEO.contains(info.videoCodec().toLowerCase(Locale.ROOT));
        boolean audioOk = info.audioCodec() == null || PLAYABLE_AUDIO.contains(info.audioCodec().toLowerCase(Locale.ROOT));
        // WebM : seul sous-ensemble de Matroska lu par Chromium ; on exige l'étiquette « webm ».
        boolean containerOk = container == Container.MP4 || (container == Container.WEBM && info.format().contains("webm"));
        return videoOk && audioOk && containerOk;
    }

    static double frameRate(String ratio) {
        int slash = ratio.indexOf('/');
        try {
            if (slash < 0) return ratio.isEmpty() ? 0 : Double.parseDouble(ratio);
            double num = Double.parseDouble(ratio.substring(0, slash));
            double den = Double.parseDouble(ratio.substring(slash + 1));
            return den == 0 ? 0 : Math.round(num / den * 1000) / 1000.0;
        } catch (NumberFormatException e) {
            return 0;
        }
    }
}
