-- Logo de l'équipe (image JPEG, PNG ou WebP rangée dans le stockage de fichiers)
ALTER TABLE team ADD COLUMN logo_path VARCHAR(300);
ALTER TABLE team ADD COLUMN logo_type VARCHAR(40);
