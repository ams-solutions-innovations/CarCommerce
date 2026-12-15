-- Emergency rollback: disable future automatic redaction/synchronization.
-- Existing hidden values remain in the private backup and are NOT republished.
-- Disable public listing writes first, or subsequent writes can leak addresses.
drop trigger if exists sync_listing_email_privacy on public.profiles;
drop trigger if exists zz_redact_listing_hidden_email on public.listings;
drop function if exists private.sync_listing_email_privacy();
drop function if exists private.redact_listing_hidden_email();
-- Keep private.listing_hidden_email_fields and restore_listing_email_fields:
-- they contain original user data and must not be dropped without a reviewed,
-- privacy-preserving export/restore plan.
