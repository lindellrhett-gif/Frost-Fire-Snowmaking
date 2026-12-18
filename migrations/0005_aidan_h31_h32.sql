-- H31 and H32 from Aidan's latest pins (he moved them at 13:02 on 2026-12-18, after 0004 was converted).
-- Same conversion as 0004 (exact affine fit over the other 31 hydrants).
UPDATE hydrants SET x = 0.12374, y = 0.55332, updated_at = 1797601000000, updated_by = 'aidan-map' WHERE id = 'kh31';
UPDATE hydrants SET x = 0.08353, y = 0.68058, updated_at = 1797601000000, updated_by = 'aidan-map' WHERE id = 'kh32';
