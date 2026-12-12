package com.basketverse.backend.storage;

import com.basketverse.backend.common.ApiException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.UUID;

/**
 * Stockage des fichiers hors base (§7.1, couche 3) : photos, puis vidéos et documents.
 * Les chemins sont toujours produits par le serveur et confinés au dossier racine.
 */
@Service
public class FileStorage {

    /** Image acceptée : type déterminé par la signature du fichier, jamais par l'extension annoncée. */
    public record StoredImage(String path, String contentType) {}

    public static final int MAX_IMAGE_BYTES = 2 * 1024 * 1024;

    private final Path root;

    public FileStorage(@Value("${basketverse.storage.dir}") String dir) {
        this.root = Path.of(dir).toAbsolutePath().normalize();
    }

    /** Type MIME d'après la signature (JPEG, PNG, WebP), ou null. */
    public static String imageType(byte[] b) {
        if (b.length >= 3 && (b[0] & 0xFF) == 0xFF && (b[1] & 0xFF) == 0xD8 && (b[2] & 0xFF) == 0xFF) return "image/jpeg";
        if (b.length >= 8 && (b[0] & 0xFF) == 0x89 && b[1] == 'P' && b[2] == 'N' && b[3] == 'G'
                && b[4] == 0x0D && b[5] == 0x0A && b[6] == 0x1A && b[7] == 0x0A) return "image/png";
        if (b.length >= 12 && b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F'
                && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P') return "image/webp";
        return null;
    }

    public StoredImage saveImage(String folder, byte[] data) {
        if (data == null || data.length == 0) throw new ApiException(HttpStatus.BAD_REQUEST, "EMPTY_FILE", "Fichier vide");
        if (data.length > MAX_IMAGE_BYTES) {
            throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "FILE_TOO_LARGE", "Image trop volumineuse (2 Mo au plus)");
        }
        String type = imageType(data);
        if (type == null) {
            throw new ApiException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "UNSUPPORTED_IMAGE", "Format accepté : JPEG, PNG ou WebP");
        }
        String ext = switch (type) {
            case "image/png" -> ".png";
            case "image/webp" -> ".webp";
            default -> ".jpg";
        };
        String relative = folder + "/" + UUID.randomUUID() + ext;
        Path target = resolve(relative);
        try {
            Files.createDirectories(target.getParent());
            Path tmp = Files.createTempFile(target.getParent(), "upload-", ".part");
            Files.write(tmp, data);
            Files.move(tmp, target, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        return new StoredImage(relative, type);
    }

    public byte[] read(String relative) {
        try {
            return Files.readAllBytes(resolve(relative));
        } catch (IOException e) {
            throw ApiException.notFound("FILE_NOT_FOUND");
        }
    }

    public void delete(String relative) {
        if (relative == null) return;
        try {
            Files.deleteIfExists(resolve(relative));
        } catch (IOException ignored) {
            // fichier orphelin sans conséquence
        }
    }

    /** Média accepté : type déterminé par la signature du fichier, jamais par l'extension. */
    public record StoredVideo(String path, String contentType, long sizeBytes) {}

    public enum MediaFamily { VIDEO, AUDIO, IMAGE }

    /** Type MIME d'une vidéo d'après ses premiers octets, ou null. */
    public static String videoType(byte[] b, int n) {
        return mediaType(MediaFamily.VIDEO, b, n);
    }

    /**
     * Type MIME d'après les premiers octets, pour la famille attendue : vidéo (MP4, WebM), son (MP3, OGG, WAV,
     * M4A, WebM issu de l'enregistreur du navigateur), image (PNG, JPEG, WebP). Null si non reconnu.
     */
    public static String mediaType(MediaFamily family, byte[] b, int n) {
        boolean ftyp = n >= 12 && b[4] == 'f' && b[5] == 't' && b[6] == 'y' && b[7] == 'p';
        boolean ebml = n >= 4 && (b[0] & 0xFF) == 0x1A && (b[1] & 0xFF) == 0x45 && (b[2] & 0xFF) == 0xDF && (b[3] & 0xFF) == 0xA3;
        return switch (family) {
            case VIDEO -> ftyp ? "video/mp4" : ebml ? "video/webm" : null;
            case AUDIO -> {
                if (n >= 3 && b[0] == 'I' && b[1] == 'D' && b[2] == '3') yield "audio/mpeg";
                if (n >= 2 && (b[0] & 0xFF) == 0xFF && (b[1] & 0xE0) == 0xE0) yield "audio/mpeg";
                if (n >= 4 && b[0] == 'O' && b[1] == 'g' && b[2] == 'g' && b[3] == 'S') yield "audio/ogg";
                if (n >= 12 && b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F' && b[8] == 'W' && b[9] == 'A' && b[10] == 'V' && b[11] == 'E') yield "audio/wav";
                if (ftyp) yield "audio/mp4";
                if (ebml) yield "audio/webm";
                yield null;
            }
            case IMAGE -> {
                if (n >= 8 && (b[0] & 0xFF) == 0x89 && b[1] == 'P' && b[2] == 'N' && b[3] == 'G') yield "image/png";
                if (n >= 3 && (b[0] & 0xFF) == 0xFF && (b[1] & 0xFF) == 0xD8 && (b[2] & 0xFF) == 0xFF) yield "image/jpeg";
                if (n >= 12 && b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F' && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P') yield "image/webp";
                yield null;
            }
        };
    }

    private static String extension(String type) {
        return switch (type) {
            case "video/webm", "audio/webm" -> ".webm";
            case "audio/mpeg" -> ".mp3";
            case "audio/ogg" -> ".ogg";
            case "audio/wav" -> ".wav";
            case "audio/mp4" -> ".m4a";
            case "image/png" -> ".png";
            case "image/jpeg" -> ".jpg";
            case "image/webp" -> ".webp";
            default -> ".mp4";
        };
    }

    public StoredVideo saveVideo(String folder, InputStream in, long maxBytes) {
        return saveMedia(MediaFamily.VIDEO, folder, in, maxBytes);
    }

    /**
     * Enregistre un média reçu en flux, sans le charger en mémoire. Le fichier est écrit à côté puis
     * déplacé : un envoi interrompu ou refusé ne laisse rien dans le stockage.
     */
    public StoredVideo saveMedia(MediaFamily family, String folder, InputStream in, long maxBytes) {
        try {
            byte[] head = in.readNBytes(16);
            String type = mediaType(family, head, head.length);
            if (head.length == 0) throw new ApiException(HttpStatus.BAD_REQUEST, "EMPTY_FILE", "Fichier vide");
            if (type == null) {
                String expected = switch (family) {
                    case VIDEO -> "MP4 (H.264) ou WebM";
                    case AUDIO -> "MP3, OGG, WAV, M4A ou WebM";
                    case IMAGE -> "PNG, JPEG ou WebP";
                };
                throw new ApiException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, family == MediaFamily.VIDEO ? "UNSUPPORTED_VIDEO" : "UNSUPPORTED_MEDIA",
                        "Format accepté : " + expected);
            }
            String relative = folder + "/" + UUID.randomUUID() + extension(type);
            Path target = resolve(relative);
            Files.createDirectories(target.getParent());
            Path tmp = Files.createTempFile(target.getParent(), "upload-", ".part");
            long total = 0;
            try (OutputStream out = Files.newOutputStream(tmp)) {
                out.write(head);
                total = head.length;
                byte[] buf = new byte[1 << 16];
                int r;
                while ((r = in.read(buf)) != -1) {
                    total += r;
                    if (total > maxBytes) {
                        throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "FILE_TOO_LARGE", "Fichier trop volumineux");
                    }
                    out.write(buf, 0, r);
                }
            } catch (RuntimeException | IOException e) {
                Files.deleteIfExists(tmp);
                throw e;
            }
            try {
                Files.move(tmp, target, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            } catch (java.nio.file.AtomicMoveNotSupportedException e) {
                Files.move(tmp, target, StandardCopyOption.REPLACE_EXISTING);
            }
            return new StoredVideo(relative, type, total);
        } catch (IOException e) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "UPLOAD_INTERRUPTED", "Envoi interrompu");
        }
    }

    /** Copie d'un fichier stocké (applications générées : les contenus sont dupliqués avec leurs médias). */
    public String copy(String relative, String folder) {
        try {
            Path src = file(relative);
            String name = src.getFileName().toString();
            String rel = folder + "/" + UUID.randomUUID() + name.substring(name.lastIndexOf('.'));
            Path target = resolve(rel);
            Files.createDirectories(target.getParent());
            Files.copy(src, target);
            return rel;
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    /** Fichier stocké, pour une lecture par plages. */
    public Path file(String relative) {
        Path p = resolve(relative);
        if (!Files.isRegularFile(p)) throw ApiException.notFound("FILE_NOT_FOUND");
        return p;
    }

    private Path resolve(String relative) {
        Path p = root.resolve(relative).normalize();
        if (!p.startsWith(root)) throw new IllegalArgumentException("Chemin hors du stockage");
        return p;
    }
}
