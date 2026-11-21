-- A person's sessions all carry this number. Raising it ends every session they have, at once (password change, sign out everywhere).
ALTER TABLE users ADD COLUMN session_epoch integer NOT NULL DEFAULT 0;
