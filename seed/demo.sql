-- Reviewer demo workspace. Safe to re-run: wipes and recreates the demo data only.
-- Key: demo-chaser-reviewer-2026-key-0001. Dates are relative to "now" in IST so the demo always looks current.

DELETE FROM events WHERE invoice_id IN (SELECT id FROM invoices WHERE workspace_id IN (SELECT id FROM workspaces WHERE token = 'demo-chaser-reviewer-2026-key-0001'));
DELETE FROM reminders WHERE invoice_id IN (SELECT id FROM invoices WHERE workspace_id IN (SELECT id FROM workspaces WHERE token = 'demo-chaser-reviewer-2026-key-0001'));
DELETE FROM invoice_items WHERE invoice_id IN (SELECT id FROM invoices WHERE workspace_id IN (SELECT id FROM workspaces WHERE token = 'demo-chaser-reviewer-2026-key-0001'));
DELETE FROM invoices WHERE workspace_id IN (SELECT id FROM workspaces WHERE token = 'demo-chaser-reviewer-2026-key-0001');
DELETE FROM workspaces WHERE token = 'demo-chaser-reviewer-2026-key-0001';

INSERT INTO workspaces (name, email, token, sender_name, upi_id, next_invoice_seq, created_at)
VALUES ('Riya Sharma Design', 'riya@example.com', 'demo-chaser-reviewer-2026-key-0001', 'Riya Sharma Design', 'chaser-demo@upi', 4,
        strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-40 days'));
-- Registered micro enterprise (needs migration 0004), so reviewers see MSME protection on the pay pages.
-- Needs migrations 0004 and 0005. The one-time setup is already answered, with the declaration on record.
UPDATE workspaces SET msme_udyam = 'UDYAM-KA-00-0000001', msme_size = 'micro', msme_activity = 'services',
  msme_answered_at = created_at, msme_declared_at = created_at,
  msme_declaration = 'I, the owner of Riya Sharma Design, declare that Udyam registration number UDYAM-KA-00-0000001 belongs to this business, that it is a micro enterprise in services, and that these details are true. I understand that Chaser shows this number and the related payment rules to my clients, that Chaser does not verify it, and that I am responsible for it.'
WHERE token = 'demo-chaser-reviewer-2026-key-0001';

-- INV-0001: paid
INSERT INTO invoices (workspace_id, number, public_id, client_name, client_email, title, notes, issue_date, due_date, status, total_paise,
  view_count, first_viewed_at, sent_at, paid_at, created_at, updated_at)
SELECT id, 'INV-0001', 'DemoNorthwind01', 'Northwind Traders', 'accounts@northwind.example', 'Logo and brand guidelines',
  'Payment within 15 days. GSTIN 29ABCDE1234F1Z5.',
  date('now', '+330 minutes', '-30 days'), date('now', '+330 minutes', '-15 days'), 'paid', 4200000,
  2, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-29 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-30 days'),
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-16 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-30 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-16 days')
FROM workspaces WHERE token = 'demo-chaser-reviewer-2026-key-0001';

-- INV-0002: sent, overdue, viewed, two reminders already sent
INSERT INTO invoices (workspace_id, number, public_id, client_name, client_email, title, notes, issue_date, due_date, status, total_paise,
  view_count, first_viewed_at, sent_at, created_at, updated_at)
SELECT id, 'INV-0002', 'DemoBluefin0002', 'Bluefin Labs', 'finance@bluefin.example', 'Website redesign, phase 1',
  'Payment by UPI or bank transfer. GSTIN 29ABCDE1234F1Z5.',
  date('now', '+330 minutes', '-21 days'), date('now', '+330 minutes', '-6 days'), 'sent', 12500000,
  3, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-20 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-21 days'),
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-21 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-3 days')
FROM workspaces WHERE token = 'demo-chaser-reviewer-2026-key-0001';

-- INV-0003: sent recently, viewed, client pressed "I've paid"
INSERT INTO invoices (workspace_id, number, public_id, client_name, client_email, title, notes, issue_date, due_date, status, total_paise,
  view_count, first_viewed_at, sent_at, client_claimed_paid_at, created_at, updated_at)
SELECT id, 'INV-0003', 'DemoKiteCo00003', 'Kite & Co', 'hello@kiteco.example', 'Social media kit, November',
  NULL, date('now', '+330 minutes', '-2 days'), date('now', '+330 minutes', '+12 days'), 'sent', 1850000,
  1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-2 days'),
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-3 hours'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-2 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-3 hours')
FROM workspaces WHERE token = 'demo-chaser-reviewer-2026-key-0001';

-- Line items
INSERT INTO invoice_items (invoice_id, position, description, quantity, unit_price_paise)
SELECT id, 1, 'Logo design, 3 concepts and 2 revision rounds', 1, 3000000 FROM invoices WHERE public_id = 'DemoNorthwind01';

-- Line items
INSERT INTO invoice_items (invoice_id, position, description, quantity, unit_price_paise)
SELECT id, 2, 'Brand guidelines PDF (24 pages)', 1, 1200000 FROM invoices WHERE public_id = 'DemoNorthwind01';

-- Line items
INSERT INTO invoice_items (invoice_id, position, description, quantity, unit_price_paise)
SELECT id, 1, 'UX audit and wireframes', 1, 4500000 FROM invoices WHERE public_id = 'DemoBluefin0002';

-- Line items
INSERT INTO invoice_items (invoice_id, position, description, quantity, unit_price_paise)
SELECT id, 2, 'Visual design, 8 page templates', 8, 1000000 FROM invoices WHERE public_id = 'DemoBluefin0002';

-- Line items
INSERT INTO invoice_items (invoice_id, position, description, quantity, unit_price_paise)
SELECT id, 1, 'Instagram post templates', 12, 100000 FROM invoices WHERE public_id = 'DemoKiteCo00003';

-- Line items
INSERT INTO invoice_items (invoice_id, position, description, quantity, unit_price_paise)
SELECT id, 2, 'Story highlight covers', 1, 650000 FROM invoices WHERE public_id = 'DemoKiteCo00003';

-- Reminders
INSERT INTO reminders (invoice_id, position, days_from_due, tone, subject, body, send_on, status, sent_at)
SELECT id, 1, -2, 'friendly', 'Quick heads-up: {{invoice_number}} is due soon',
  'Hi {{client_name}},' || char(10) || char(10) || 'Hope phase 1 is landing well with the team! Just a friendly note that invoice {{invoice_number}} for {{amount}} is due on {{due_date}}.' || char(10) || char(10) || 'You can pay by UPI here: {{pay_link}}' || char(10) || char(10) || 'Thanks!' || char(10) || 'Riya',
  date(due_date, '-2 days'), 'sent', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-8 days') FROM invoices WHERE public_id = 'DemoBluefin0002';

-- Reminders
INSERT INTO reminders (invoice_id, position, days_from_due, tone, subject, body, send_on, status, sent_at)
SELECT id, 2, 3, 'polite', 'Following up on invoice {{invoice_number}}',
  'Hi {{client_name}},' || char(10) || char(10) || 'Invoice {{invoice_number}} for {{amount}} was due on {{due_date}} and I haven''t seen it come through yet. Could you check on it when you get a chance?' || char(10) || char(10) || '{{pay_link}}' || char(10) || char(10) || 'Thanks,' || char(10) || 'Riya',
  date(due_date, '+3 days'), 'sent', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-3 days') FROM invoices WHERE public_id = 'DemoBluefin0002';

-- Reminders
INSERT INTO reminders (invoice_id, position, days_from_due, tone, subject, body, send_on, status, sent_at)
SELECT id, 3, 10, 'firm', 'Action needed: invoice {{invoice_number}} is 10 days overdue',
  'Hi {{client_name}},' || char(10) || char(10) || 'Invoice {{invoice_number}} for {{amount}} is now 10 days past due. Please arrange payment this week, or reply to let me know when to expect it.' || char(10) || char(10) || '{{pay_link}}' || char(10) || char(10) || 'Regards,' || char(10) || 'Riya Sharma',
  date(due_date, '+10 days'), 'pending', NULL FROM invoices WHERE public_id = 'DemoBluefin0002';

-- Reminders
INSERT INTO reminders (invoice_id, position, days_from_due, tone, subject, body, send_on, status, sent_at)
SELECT id, 1, -2, 'friendly', 'Invoice {{invoice_number}} is due in 2 days',
  'Hi {{client_name}},' || char(10) || char(10) || 'A quick heads-up that invoice {{invoice_number}} for {{amount}} is due on {{due_date}}.' || char(10) || char(10) || '{{pay_link}}' || char(10) || char(10) || 'Thanks!',
  date(due_date, '-2 days'), 'pending', NULL FROM invoices WHERE public_id = 'DemoKiteCo00003';

-- Reminders
INSERT INTO reminders (invoice_id, position, days_from_due, tone, subject, body, send_on, status, sent_at)
SELECT id, 2, 3, 'polite', 'Gentle reminder: invoice {{invoice_number}}',
  'Hi {{client_name}},' || char(10) || char(10) || 'Just checking in on invoice {{invoice_number}} for {{amount}}, due {{due_date}}.' || char(10) || char(10) || '{{pay_link}}',
  date(due_date, '+3 days'), 'pending', NULL FROM invoices WHERE public_id = 'DemoKiteCo00003';

-- Reminders
INSERT INTO reminders (invoice_id, position, days_from_due, tone, subject, body, send_on, status, sent_at)
SELECT id, 1, -2, 'friendly', 'Invoice {{invoice_number}} is due in 2 days', 'Hi {{client_name}}, a friendly heads-up. {{pay_link}}',
  date(due_date, '-2 days'), 'skipped', NULL FROM invoices WHERE public_id = 'DemoNorthwind01';

-- Timeline events
INSERT INTO events (invoice_id, type, detail, created_at)
SELECT id, 'created', '{"by":"claude","msg":"Drafted by Claude"}', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-30 days', '-10 minutes') FROM invoices WHERE public_id = 'DemoNorthwind01';

-- Timeline events
INSERT INTO events (invoice_id, type, detail, created_at)
SELECT id, 'sent', '{"by":"you","msg":"Invoice emailed to accounts@northwind.example"}', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-30 days') FROM invoices WHERE public_id = 'DemoNorthwind01';

-- Timeline events
INSERT INTO events (invoice_id, type, detail, created_at)
SELECT id, 'viewed', '{"by":"client","msg":"Client opened the invoice for the first time"}', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-29 days') FROM invoices WHERE public_id = 'DemoNorthwind01';

-- Timeline events
INSERT INTO events (invoice_id, type, detail, created_at)
SELECT id, 'paid', '{"by":"you","msg":"Marked paid"}', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-16 days') FROM invoices WHERE public_id = 'DemoNorthwind01';

-- Timeline events
INSERT INTO events (invoice_id, type, detail, created_at)
SELECT id, 'created', '{"by":"claude","msg":"Drafted by Claude"}', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-21 days', '-30 minutes') FROM invoices WHERE public_id = 'DemoBluefin0002';

-- Timeline events
INSERT INTO events (invoice_id, type, detail, created_at)
SELECT id, 'sent', '{"by":"you","msg":"Invoice emailed to finance@bluefin.example"}', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-21 days') FROM invoices WHERE public_id = 'DemoBluefin0002';

-- Timeline events
INSERT INTO events (invoice_id, type, detail, created_at)
SELECT id, 'viewed', '{"by":"client","msg":"Client opened the invoice for the first time"}', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-20 days') FROM invoices WHERE public_id = 'DemoBluefin0002';

-- Timeline events
INSERT INTO events (invoice_id, type, detail, created_at)
SELECT id, 'reminder_sent', '{"by":"system","msg":"Friendly reminder sent on schedule"}', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-8 days') FROM invoices WHERE public_id = 'DemoBluefin0002';

-- Timeline events
INSERT INTO events (invoice_id, type, detail, created_at)
SELECT id, 'reminder_sent', '{"by":"system","msg":"Polite reminder sent on schedule"}', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-3 days') FROM invoices WHERE public_id = 'DemoBluefin0002';

-- Timeline events
INSERT INTO events (invoice_id, type, detail, created_at)
SELECT id, 'viewed', '{"by":"client","msg":"Client viewed the invoice"}', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-3 days', '+2 hours') FROM invoices WHERE public_id = 'DemoBluefin0002';

-- Timeline events
INSERT INTO events (invoice_id, type, detail, created_at)
SELECT id, 'created', '{"by":"claude","msg":"Drafted by Claude"}', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-2 days', '-15 minutes') FROM invoices WHERE public_id = 'DemoKiteCo00003';

-- Timeline events
INSERT INTO events (invoice_id, type, detail, created_at)
SELECT id, 'sent', '{"by":"you","msg":"Invoice emailed to hello@kiteco.example"}', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-2 days') FROM invoices WHERE public_id = 'DemoKiteCo00003';

-- Timeline events
INSERT INTO events (invoice_id, type, detail, created_at)
SELECT id, 'viewed', '{"by":"client","msg":"Client opened the invoice for the first time"}', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 days') FROM invoices WHERE public_id = 'DemoKiteCo00003';

-- Timeline events
INSERT INTO events (invoice_id, type, detail, created_at)
SELECT id, 'claimed_paid', '{"by":"client","msg":"Client says they have paid. Confirm to stop reminders."}', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-3 hours') FROM invoices WHERE public_id = 'DemoKiteCo00003';
