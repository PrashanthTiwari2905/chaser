-- Opt-in: let Claude send invoices and reminders (MCP send_invoice / send_reminder). Off by default, so out of the
-- box only a person pressing Send can email a client, as the spec requires. The owner switches it on in Settings.
ALTER TABLE workspaces ADD COLUMN claude_can_send INTEGER NOT NULL DEFAULT 0;
