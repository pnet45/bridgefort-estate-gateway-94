-- Public BMC signup lookup exposes only the active referrer's display name and canonical code.
create or replace function public.lookup_bmc_referral_sponsor(_referral_code text)
returns table(referral_code text,sponsor_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select c.referral_code,
         coalesce(nullif(btrim(concat_ws(' ',p.first_name,p.last_name)),''),'Bridgefort BMC Partner') as sponsor_name
  from public.bmc_identity_referral_codes c
  join public.profiles p on p.id=c.user_id
  where c.is_active is true
    and upper(c.referral_code)=upper(btrim(coalesce(_referral_code,'')))
    and length(btrim(coalesce(_referral_code,''))) between 4 and 80
    and btrim(coalesce(_referral_code,'')) ~ '^[A-Za-z0-9-]+$'
  limit 1;
$$;
revoke all on function public.lookup_bmc_referral_sponsor(text) from public;
grant execute on function public.lookup_bmc_referral_sponsor(text) to anon,authenticated;
