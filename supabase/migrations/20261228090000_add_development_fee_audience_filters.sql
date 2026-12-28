-- Default the Development Fee communication to every registered customer account.
-- Account activity and payment status are filters, not hard-coded exclusions.
-- Internal admin roles, invalid/deleted accounts, email preferences and duplicate protection remain enforced.
update public.crm_automation_campaigns
set
  description = 'Branded MD/CEO notice available to all customer accounts, with configurable estate and Development Fee payment-status filters.',
  audience_rules = (
    coalesce(audience_rules, '{}'::jsonb)
      - 'exclude_inactive_profiles'
      - 'only_outstanding_development_fee'
      - 'skip_fully_paid_obligations'
      - 'skip_obligations_with_pending_payment_evidence'
  ) || jsonb_build_object(
    'audience_mode', 'all_customer_accounts',
    'fee_status', 'all',
    'estate_names', '[]'::jsonb,
    'exclude_admins', true
  ),
  updated_at = now()
where campaign_key = 'development_fee_notice';
