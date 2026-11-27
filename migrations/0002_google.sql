-- Google sign-in and Gmail sending. Run once after 0001_init.sql.
ALTER TABLE workspaces ADD COLUMN google_sub TEXT;             -- Google account id ("sub"), for Sign in with Google
ALTER TABLE workspaces ADD COLUMN gmail_address TEXT;          -- the Gmail address invoices are sent from
ALTER TABLE workspaces ADD COLUMN gmail_refresh_token TEXT;    -- AES-GCM encrypted, never stored in plain text
ALTER TABLE workspaces ADD COLUMN gmail_connected_at TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_workspaces_google_sub ON workspaces(google_sub);
