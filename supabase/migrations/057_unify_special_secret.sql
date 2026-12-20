-- One special code for the whole system.
-- Everything now reads `booking_delete_secret`:
--   * delete booking / bulk delete
--   * delete customer
--   * change a staff password
-- The old password-only key is no longer used.
DELETE FROM public.system_settings WHERE key = 'password_change_secret';
