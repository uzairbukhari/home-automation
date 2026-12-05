-- One-off: Tuya's cloud plan expired and every call made while it was expired was refused, but each attempt was still
-- counted against the December budget. Restart December's count from the renewal (2026-12-05 15:34 Pakistan time).
UPDATE provider_budget SET used=(SELECT COUNT(*) FROM provider_requests WHERE provider='tuya' AND timestamp>='2026-12-05T10:34:00Z') WHERE provider='tuya' AND period='2026-12';
