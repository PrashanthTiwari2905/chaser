-- MSME protection: a registered micro or small business (Udyam) gets a legal pay-by date on every invoice.
-- Section 15, MSMED Act 2006: pay within the agreed period, never more than 45 days.
-- Section 16: late payments carry compound interest (monthly rests) at 3x the RBI bank rate.
-- Section 43B(h), Income Tax Act: a buyer who pays late can only deduct the expense in the year they pay.
ALTER TABLE workspaces ADD COLUMN msme_udyam TEXT;       -- UDYAM-MH-12-0012345, NULL = not registered
ALTER TABLE workspaces ADD COLUMN msme_size TEXT;        -- micro | small (medium is not covered by these rules)
ALTER TABLE workspaces ADD COLUMN msme_activity TEXT;    -- services | manufacturing | trading (traders are not covered)
