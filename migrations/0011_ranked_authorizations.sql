-- Existing tickets retain their original lifecycle. Only newly issued v1
-- authorizations require a claim within the short menu authorization window.
ALTER TABLE run_tickets ADD COLUMN authorization_version INTEGER NOT NULL DEFAULT 0 CHECK (authorization_version IN (0, 1));
ALTER TABLE run_tickets ADD COLUMN claimed_at INTEGER;
