-- Per-invoice UPI id: a business may collect into different accounts. NULL = use the workspace's default UPI id.
ALTER TABLE invoices ADD COLUMN upi_id TEXT;
