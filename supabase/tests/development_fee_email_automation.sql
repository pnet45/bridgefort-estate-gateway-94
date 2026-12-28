-- Catalog/data checks for the Development Fee notice campaign.
-- This test does not send mail or mutate customer obligations/payments.
do $$
declare
  c public.crm_automation_campaigns%rowtype;
begin
  select * into c from public.crm_automation_campaigns where campaign_key='development_fee_notice';
  if not found then raise exception 'Development Fee notice campaign was not seeded'; end if;
  if c.category <> 'property' or c.timezone <> 'Africa/Lagos' or c.schedule_time::text not like '09:00%' then
    raise exception 'Development Fee notice schedule/category is incorrect';
  end if;
  if c.cooldown_days <> 30 then raise exception 'Development Fee notice cooldown must be 30 days'; end if;
  if position('DR. DALVIN SILVA' in c.body)=0
     or position('1. DEVELOPMENT LEVY' in c.body)=0
     or position('2. DOCUMENTATION FEES' in c.body)=0
     or position('3. URGENT COMMENCEMENT OF ESTATE DEVELOPMENT' in c.body)=0
     or position('4. FENCING AND COMMENCEMENT OF BUILDING' in c.body)=0 then
    raise exception 'Development Fee notice is missing required MD/CEO message sections';
  end if;
  if coalesce(c.audience_rules->>'audience_mode','')<>'all_customer_accounts'
     or coalesce(c.audience_rules->>'fee_status','')<>'all'
     or jsonb_typeof(c.audience_rules->'estate_names')<>'array' then
    raise exception 'Development Fee notice must default to all customer accounts and all statuses, with estate filter support';
  end if;
end;
$$;
