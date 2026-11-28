-- "I've paid" claims: the client can add their UPI reference (UTR), and the owner can say "not received".
ALTER TABLE invoices ADD COLUMN client_claim_ref TEXT;          -- UTR / transaction reference the client typed, optional
ALTER TABLE invoices ADD COLUMN claim_rejected_at TEXT;         -- owner said the money didn't arrive; cleared by a new claim
