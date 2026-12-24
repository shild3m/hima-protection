-- ============================================================
-- 059: Partner vehicle intake on referrals (staging only)
-- ============================================================
-- Goal:
--   Allow the partner to submit the vehicle serial number (VIN) and size when
--   registering a customer, WITHOUT creating a vehicle row at referral time.
--
-- Single source of truth for vehicles remains public.vehicles:
--   * vehicles.vin is mandatory and globally unique (migration 054)
--   * vehicles.size (small/medium/large) drives material consumption
--   * the vehicle is registered/created ONCE when a referral-linked booking
--     enters service (in_progress), using public.vehicles_by_serial(vin):
--       - existing serial => link the existing vehicle (no duplicate)
--       - new serial      => create one vehicle with the submitted size
--
-- These two columns are staging/review fields on referrals only. Multiple
-- referrals may carry the same serial number (repeat visits) — no unique index.
-- ============================================================

ALTER TABLE public.referrals
  ADD COLUMN IF NOT EXISTS vin  text,
  ADD COLUMN IF NOT EXISTS size text;

DO $$
BEGIN
  ALTER TABLE public.referrals
    ADD CONSTRAINT referrals_vin_digits_check
    CHECK (vin IS NULL OR (length(trim(vin)) BETWEEN 1 AND 32 AND vin ~ '^[0-9]+$'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE public.referrals
    ADD CONSTRAINT referrals_size_check
    CHECK (size IS NULL OR size IN ('small', 'medium', 'large'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_referrals_vin
  ON public.referrals (vin)
  WHERE vin IS NOT NULL;

COMMENT ON COLUMN public.referrals.vin IS
  'Mandatory partner-submitted vehicle serial number (staging only; nullable in DB to allow pre-existing referrals). Vehicle is created/linked via vehicles_by_serial when the referral booking enters service.';
COMMENT ON COLUMN public.referrals.size IS
  'Partner-submitted vehicle size (small/medium/large), staging only; the authoritative size lives on public.vehicles.size.';
