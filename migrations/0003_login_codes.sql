-- One-time email login codes. Only a salted SHA-256 hash of each code is stored.
CREATE TABLE IF NOT EXISTS login_codes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL,                       -- lower-cased
  salt TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,       -- wrong guesses; the code dies at 5
  expires_at TEXT NOT NULL,                  -- 10 minutes after created_at
  used_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_login_codes_email ON login_codes(email, created_at);
-- 1 once the email has been proven (Google sign-in or an email code). Email-code login only opens verified workspaces.
ALTER TABLE workspaces ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0;
UPDATE workspaces SET email_verified = 1 WHERE google_sub IS NOT NULL;
