package com.basketverse.desktop.media;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

class MediaProbeTest {

    private static final ObjectMapper JSON = new ObjectMapper();

    private static MediaProbe.Info info(String json) throws Exception {
        return MediaProbe.parse(JSON.readTree(json));
    }

    @Test
    void signatures() {
        byte[] mp4 = {0, 0, 0, 0x20, 'f', 't', 'y', 'p', 'i', 's', 'o', 'm'};
        byte[] webm = {0x1A, 0x45, (byte) 0xDF, (byte) 0xA3, 0, 0, 0, 0, 0, 0, 0, 0};
        assertEquals(MediaProbe.Container.MP4, MediaProbe.sniff(mp4));
        assertEquals(MediaProbe.Container.WEBM, MediaProbe.sniff(webm));
        assertEquals(MediaProbe.Container.UNKNOWN, MediaProbe.sniff("MZ\u0090\u0000 exécutable".getBytes(StandardCharsets.ISO_8859_1)));
        assertEquals(MediaProbe.Container.UNKNOWN, MediaProbe.sniff(new byte[3]));
    }

    @Test
    void h264AacNonLisibleParChromiumEmbarque() throws Exception {
        MediaProbe.Info i = info("""
                {"streams":[{"codec_type":"video","codec_name":"h264","width":1920,"height":1080,"avg_frame_rate":"30000/1001"},
                            {"codec_type":"audio","codec_name":"aac"}],
                 "format":{"format_name":"mov,mp4,m4a,3gp,3g2,mj2","duration":"5400.25"}}""");
        assertEquals(5_400_250, i.durationMs());
        assertEquals(1920, i.width());
        assertEquals(29.97, i.fps(), 0.001);
        assertEquals("h264", i.videoCodec());
        assertFalse(MediaProbe.playableByEmbeddedChromium(MediaProbe.Container.MP4, i));
    }

    @Test
    void vp9OpusWebmLisibleTelQuel() throws Exception {
        MediaProbe.Info i = info("""
                {"streams":[{"codec_type":"video","codec_name":"vp9","width":1280,"height":720,"avg_frame_rate":"25/1"},
                            {"codec_type":"audio","codec_name":"opus"}],
                 "format":{"format_name":"matroska,webm","duration":"12.5"}}""");
        assertTrue(MediaProbe.playableByEmbeddedChromium(MediaProbe.Container.WEBM, i));
        // Même vidéo sans son : lisible aussi.
        MediaProbe.Info muet = new MediaProbe.Info(i.format(), i.durationMs(), 1280, 720, 25, "vp9", null);
        assertTrue(MediaProbe.playableByEmbeddedChromium(MediaProbe.Container.WEBM, muet));
        // VP9 avec AAC : le son bloque la lecture, conversion nécessaire.
        MediaProbe.Info aac = new MediaProbe.Info("mov,mp4", 1, 1, 1, 25, "vp9", "aac");
        assertFalse(MediaProbe.playableByEmbeddedChromium(MediaProbe.Container.MP4, aac));
    }

    @Test
    void imageDeCouvertureIgnoree() throws Exception {
        MediaProbe.Info i = info("""
                {"streams":[{"codec_type":"video","codec_name":"mjpeg","disposition":{"attached_pic":1}},
                            {"codec_type":"video","codec_name":"hevc","width":3840,"height":2160,"avg_frame_rate":"60/1"}],
                 "format":{"format_name":"mov,mp4","duration":"1"}}""");
        assertEquals("hevc", i.videoCodec());
        assertNull(i.audioCodec());
    }

    @Test
    void cadenceIllisibleVautZero() {
        assertEquals(0, MediaProbe.frameRate("0/0"));
        assertEquals(0, MediaProbe.frameRate("abc"));
        assertEquals(24, MediaProbe.frameRate("24"));
    }

    @Test
    void choixDesEncodeurs() {
        String listing = """
                Encoders:
                 V..... = Video
                 ------
                 V....D libvpx               libvpx VP8 (codec vp8)
                 V....D libvpx-vp9           libvpx VP9 (codec vp9)
                 A....D libopus              libopus Opus (codec opus)
                 A..X.D opus                 Opus
                """;
        Set<String> found = FfmpegTools.parseEncoders(listing);
        assertTrue(found.containsAll(List.of("libvpx", "libvpx-vp9", "libopus", "opus")));
        assertFalse(found.contains("="));
        FfmpegTools.Encoders best = FfmpegTools.choose(found);
        assertEquals("libvpx-vp9", best.video());
        assertEquals("libopus", best.audio());
        FfmpegTools.Encoders repli = FfmpegTools.choose(Set.of("libsvtav1", "opus"));
        assertEquals("libsvtav1", repli.video());
        assertEquals(List.of("-strict", "-2"), repli.extraArgs());
        assertThrows(IllegalStateException.class, () -> FfmpegTools.choose(Set.of("libx264", "aac")));
    }

    @Test
    void progressionEtDimensions() {
        assertEquals(0.5, Transcode.progress("out_time_us=5000000", 10_000), 1e-9);
        assertEquals(0.5, Transcode.progress("out_time_ms=5000000", 10_000), 1e-9);
        assertEquals(0.999, Transcode.progress("out_time_us=99000000", 10_000), 1e-9);
        assertEquals(1, Transcode.progress("progress=end", 10_000));
        assertEquals(-1, Transcode.progress("bitrate=1000kbits/s", 10_000));
        assertEquals(-1, Transcode.progress("out_time_us=N/A", 10_000));
        assertArrayEquals(new int[] {1920, 1080}, Transcode.outputSize(3840, 2160));
        assertArrayEquals(new int[] {1280, 720}, Transcode.outputSize(1280, 720));
        assertArrayEquals(new int[] {640, 360}, Transcode.outputSize(641, 360));
    }
}
