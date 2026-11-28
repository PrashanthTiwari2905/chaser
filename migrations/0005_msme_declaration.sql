-- One-time MSME setup. Every workspace answers once, before using Chaser: registered (Udyam details + declaration)
-- or not registered (a declaration of that). The exact words agreed to are kept as a record.
ALTER TABLE workspaces ADD COLUMN msme_answered_at TEXT;   -- NULL = setup not done yet: dashboard and Claude are locked
ALTER TABLE workspaces ADD COLUMN msme_declared_at TEXT;   -- when the current answer was declared
ALTER TABLE workspaces ADD COLUMN msme_declaration TEXT;   -- the declaration text the owner ticked, word for word
