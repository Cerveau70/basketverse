package com.basketverse.desktop.media;

import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Export de la vidéo annotée (F-VID-10) : assemblage des morceaux, conversion MP4 avec le vrai FFmpeg. */
class VideoExportServiceTest {

    @TempDir
    Path dir;

    @Test
    void assembleLesMorceauxDansLOrdre() throws Exception {
        VideoExportService s = new VideoExportService(dir.resolve("tmp"), () -> null);
        assertEquals(1, s.append("exp-aaaaaaaa", 0, "abc".getBytes(StandardCharsets.UTF_8), 0));
        assertThrows(VideoExportService.ExportException.class, () -> s.append("exp-aaaaaaaa", 2, new byte[1], 1));
        assertEquals(2, s.append("exp-aaaaaaaa", 1, "def".getBytes(StandardCharsets.UTF_8), 2));
        Path f = s.take("exp-aaaaaaaa");
        assertArrayEquals("abcdef".getBytes(StandardCharsets.UTF_8), Files.readAllBytes(f));
        assertThrows(VideoExportService.ExportException.class, () -> s.take("exp-aaaaaaaa"));
        // Un export qui ne commence pas par le morceau 0 est refusé
        assertThrows(VideoExportService.ExportException.class, () -> s.append("exp-bbbbbbbb", 1, new byte[1], 3));
    }

    @Test
    void supprimeLesExportsAbandonnes() throws Exception {
        VideoExportService s = new VideoExportService(dir.resolve("tmp"), () -> null);
        s.append("exp-aaaaaaaa", 0, new byte[10], 0);
        s.append("exp-bbbbbbbb", 0, new byte[10], VideoExportService.IDLE_MS + 5);
        assertEquals(1, s.pendingCount());
        s.close();
        try (var files = Files.list(dir.resolve("tmp"))) {
            assertEquals(0, files.count());
        }
    }

    @Test
    void choisitUnEncodeurMp4() {
        assertEquals("h264_mf", FfmpegTools.chooseMp4(Set.of("mpeg4", "h264_mf", "libvpx")));
        assertEquals("mpeg4", FfmpegTools.chooseMp4(Set.of("mpeg4", "libvpx")));
        List<String> c = Transcode.mp4Command(Path.of("ffmpeg"), Path.of("in.webm"), Path.of("out.mp4"), "mpeg4");
        assertTrue(c.containsAll(List.of("-c:v", "mpeg4", "-c:a", "aac", "-movflags", "+faststart")));
        assertFalse(c.contains("-b:v"));
    }

    @Test
    void enregistreEnWebmOuConvertitEnMp4() throws Exception {
        FfmpegTools tools;
        try {
            tools = FfmpegTools.locate();
        } catch (Throwable e) {
            tools = null;
        }
        Assumptions.assumeTrue(tools != null && Files.isExecutable(tools.ffmpeg()), "FFmpeg indisponible");
        // Vidéo WebM de 2 s avec son, comme celle que produit le navigateur
        Path webm = dir.resolve("rendu.webm");
        Process gen = new ProcessBuilder(tools.ffmpeg().toString(), "-hide_banner", "-loglevel", "error", "-y",
                "-f", "lavfi", "-i", "testsrc=size=640x360:rate=30:duration=2", "-f", "lavfi", "-i", "sine=frequency=440:duration=2",
                "-c:v", "libvpx", "-b:v", "1M", "-c:a", "libopus", "-shortest", webm.toString()).redirectErrorStream(true).start();
        gen.getInputStream().readAllBytes();
        assertEquals(0, gen.waitFor());
        byte[] all = Files.readAllBytes(webm);

        FfmpegTools t = tools;
        VideoExportService s = new VideoExportService(dir.resolve("tmp"), () -> t);
        int third = all.length / 3;
        s.append("exp-cccccccc", 0, Arrays.copyOfRange(all, 0, third), 0);
        s.append("exp-cccccccc", 1, Arrays.copyOfRange(all, third, 2 * third), 0);
        s.append("exp-cccccccc", 2, Arrays.copyOfRange(all, 2 * third, all.length), 0);
        Path mp4 = s.finish(s.take("exp-cccccccc"), dir.resolve("Analyse.mp4"), "mp4").get();
        assertTrue(Files.size(mp4) > 1000);
        Process probe = new ProcessBuilder(tools.ffprobe().toString(), "-v", "error", "-show_entries", "stream=codec_type,codec_name",
                "-of", "csv=p=0", mp4.toString()).redirectErrorStream(true).start();
        String streams = new String(probe.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        assertTrue(streams.contains("video") && streams.contains("aac"), streams);
        assertFalse(Files.exists(dir.resolve("Analyse.mp4.part")));

        s.append("exp-dddddddd", 0, all, 0);
        Path out = s.finish(s.take("exp-dddddddd"), dir.resolve("Analyse.webm"), "webm").get();
        assertArrayEquals(all, Files.readAllBytes(out));
        try (var files = Files.list(dir.resolve("tmp"))) {
            assertEquals(0, files.count(), "fichiers temporaires supprimés");
        }
        s.close();
    }
}
