-- Preserve BMC signup-link attribution when the referred customer makes a
-- later Homes or Agrovest order without manually re-entering the referral code.
-- Explicit checkout referral codes continue to take precedence.
create or replace function public.record_bmc_division_order_referral()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  referral public.bmc_division_referral_codes;
  target_division text;
  has_agrovest boolean := false;
  has_non_agrovest boolean := false;
begin
  -- A BMC referral is only attributable to an authenticated customer account.
  if new.user_id is null then
    new.bmc_referral_code_id := null;
    return new;
  end if;

  if new.user_id is not null and (
    select count(distinct a.referrer_user_id)
    from public.bmc_division_referral_attributions a
    where a.referred_user_id = new.user_id
  ) > 1 then
    raise exception 'This customer has conflicting BMC referral history and needs support review';
  end if;

  if new.bmc_referral_code_id is not null then
    select c.* into referral
    from public.bmc_division_referral_codes c
    join public.bmc_identity_referral_codes identity_code
      on identity_code.user_id = c.user_id
     and identity_code.referral_code = c.referral_code
     and identity_code.is_active is true
    join public.bmc_partner_divisions application
      on application.id = c.application_id
     and application.user_id = c.user_id
     and application.division = c.division
     and application.application_status not in ('suspended','rejected','withdrawn')
    where c.id = new.bmc_referral_code_id
      and c.division in ('homes','agrovest')
      and c.is_active is true
    for share of c, identity_code, application;

    if not found then
      raise exception 'Invalid or inactive Bridgefort division referral code';
    end if;

    -- An order code is only valid when the customer was already linked
    -- through signup metadata or the authenticated profile.
    if not exists (
      select 1 from public.bmc_division_referral_attributions trusted
      where trusted.source_type in ('signup','profile')
        and trusted.referred_user_id = new.user_id
        and trusted.referrer_user_id = referral.user_id
    ) then
      raise exception 'Link the BMC referral in your profile or register using the BMC referral link before checkout';
    end if;

    -- A trusted signup/profile referral cannot be replaced by a different
    -- code entered later at checkout.
    if new.user_id is not null and exists (
      select 1
      from public.bmc_division_referral_attributions trusted
      where trusted.source_type in ('signup','profile')
        and trusted.referred_user_id = new.user_id
        and trusted.referrer_user_id <> referral.user_id
    ) then
      raise exception 'This customer is already linked to a different BMC partner and the referral cannot be changed at checkout';
    end if;

    if jsonb_typeof(coalesce(new.items,'[]'::jsonb)) <> 'array'
       or jsonb_array_length(coalesce(new.items,'[]'::jsonb)) = 0 then
      raise exception 'Referral code cannot be used with this order';
    end if;

    if referral.division = 'agrovest' and exists (
      select 1 from jsonb_array_elements(coalesce(new.items,'[]'::jsonb)) as entries(item)
      where coalesce(entries.item ->> 'property_type','') <> 'Agrovest'
    ) then
      raise exception 'Agrovest referral codes can only be used for Agrovest-only orders';
    end if;

    if referral.division = 'homes' and exists (
      select 1 from jsonb_array_elements(coalesce(new.items,'[]'::jsonb)) as entries(item)
      where coalesce(entries.item ->> 'property_type','') = 'Agrovest'
    ) then
      raise exception 'Homes referral codes cannot be used for Agrovest items';
    end if;
  else
    -- A signup or profile referral is the customer's durable referral identity. Resolve
    -- its matching division-specific code for this order, even when the cart
    -- was created in a later browser session and has no URL referral parameter.
    if jsonb_typeof(coalesce(new.items,'[]'::jsonb)) <> 'array'
       or jsonb_array_length(coalesce(new.items,'[]'::jsonb)) = 0 then
      return new;
    end if;

    has_agrovest := exists (
      select 1 from jsonb_array_elements(coalesce(new.items,'[]'::jsonb)) as entries(item)
      where coalesce(entries.item ->> 'property_type','') = 'Agrovest'
    );
    has_non_agrovest := exists (
      select 1 from jsonb_array_elements(coalesce(new.items,'[]'::jsonb)) as entries(item)
      where coalesce(entries.item ->> 'property_type','') <> 'Agrovest'
    );

    -- A single order attribution belongs to one division. Reject a mixed
    -- cart rather than silently dropping attribution or crediting the wrong
    -- business. The customer can check out each division separately.
    if has_agrovest and has_non_agrovest then
      raise exception 'Homes and Agrovest items must be checked out separately to preserve correct BMC referral attribution';
    end if;

    target_division := case when has_agrovest then 'agrovest' else 'homes' end;

    select target_code.* into referral
    from public.bmc_division_referral_attributions trusted_attribution
    join public.bmc_division_referral_codes attributed_code
      on attributed_code.id = trusted_attribution.referral_code_id
     and attributed_code.user_id = trusted_attribution.referrer_user_id
    join public.bmc_identity_referral_codes identity_code
      on identity_code.user_id = trusted_attribution.referrer_user_id
     and identity_code.referral_code = attributed_code.referral_code
     and identity_code.is_active is true
    join public.bmc_division_referral_codes target_code
      on target_code.user_id = identity_code.user_id
     and target_code.referral_code = identity_code.referral_code
     and target_code.division = target_division
     and target_code.is_active is true
    join public.bmc_partner_divisions target_application
      on target_application.id = target_code.application_id
     and target_application.user_id = target_code.user_id
     and target_application.division = target_code.division
     and target_application.application_status not in ('suspended','rejected','withdrawn')
    where trusted_attribution.source_type in ('signup','profile')
      and trusted_attribution.referred_user_id = new.user_id
    order by trusted_attribution.created_at desc
    limit 1
    for share of target_code, target_application, identity_code;

    if not found then
      return new;
    end if;
  end if;

  if referral.user_id = new.user_id then
    raise exception 'You cannot use your own BMC referral code';
  end if;

  -- Persist the resolved code on the order so downstream commission triggers
  -- can resolve the canonical attribution on the paid order.
  new.bmc_referral_code_id := referral.id;

  if referral.user_id <> new.user_id then
    insert into public.bmc_division_referral_attributions
      (referral_code_id, division, referrer_user_id, referred_user_id, source_type, source_record_id)
    values (referral.id, referral.division, referral.user_id, new.user_id, 'order', new.id)
    on conflict (source_type, source_record_id) do nothing;
  end if;

  return new;
end;
$function$;

revoke all on function public.record_bmc_division_order_referral() from public, anon, authenticated;


-- Carry the same durable signup or profile referral into a later Travels booking when
-- the booking is created in a new browser session without a referral URL.
create or replace function public.record_bmc_travel_booking_referral()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  referral public.bmc_division_referral_codes;
begin
  -- Guest bookings have no authenticated profile to anchor a direct referral.
  if new.customer_id is null then
    new.bmc_referral_code_id := null;
    return new;
  end if;

  if new.customer_id is not null and (
    select count(distinct a.referrer_user_id)
    from public.bmc_division_referral_attributions a
    where a.referred_user_id = new.customer_id
  ) > 1 then
    raise exception 'This customer has conflicting BMC referral history and needs support review';
  end if;

  if new.bmc_referral_code_id is not null then
    select c.* into referral
    from public.bmc_division_referral_codes c
    join public.bmc_identity_referral_codes identity_code
      on identity_code.user_id = c.user_id
     and identity_code.referral_code = c.referral_code
     and identity_code.is_active is true
    join public.bmc_partner_divisions application
      on application.id = c.application_id
     and application.user_id = c.user_id
     and application.division = c.division
     and application.application_status not in ('suspended','rejected','withdrawn')
    where c.id = new.bmc_referral_code_id
      and c.division = 'travels'
      and c.is_active is true
    for share of c, identity_code, application;

    if not found then
      raise exception 'Invalid or inactive Bridgefort Travels referral code';
    end if;

    -- Reject self-referrals before checking whether the customer has a saved
    -- sponsor, so the user receives the correct validation reason.
    if referral.user_id = new.customer_id then
      raise exception 'You cannot use your own BMC Travels referral code';
    end if;

    -- A Travels code is only valid when signup or the authenticated profile
    -- has already established this direct BMC relationship.
    if not exists (
      select 1 from public.bmc_division_referral_attributions trusted
      where trusted.source_type in ('signup','profile')
        and trusted.referred_user_id = new.customer_id
        and trusted.referrer_user_id = referral.user_id
    ) then
      raise exception 'Link the BMC referral in your profile or register using the BMC referral link before booking';
    end if;

    -- Preserve an existing signup/profile sponsor. A conflicting explicit
    -- booking code must not redirect an established downline.
    if new.customer_id is not null and exists (
      select 1
      from public.bmc_division_referral_attributions trusted
      where trusted.source_type in ('signup','profile')
        and trusted.referred_user_id = new.customer_id
        and trusted.referrer_user_id <> referral.user_id
    ) then
      raise exception 'This customer is already linked to a different BMC partner and the referral cannot be changed on this booking';
    end if;
  else
    if new.customer_id is null then
      return new;
    end if;

    select target_code.* into referral
    from public.bmc_division_referral_attributions trusted_attribution
    join public.bmc_division_referral_codes attributed_code
      on attributed_code.id = trusted_attribution.referral_code_id
     and attributed_code.user_id = trusted_attribution.referrer_user_id
    join public.bmc_identity_referral_codes identity_code
      on identity_code.user_id = trusted_attribution.referrer_user_id
     and identity_code.referral_code = attributed_code.referral_code
     and identity_code.is_active is true
    join public.bmc_division_referral_codes target_code
      on target_code.user_id = identity_code.user_id
     and target_code.referral_code = identity_code.referral_code
     and target_code.division = 'travels'
     and target_code.is_active is true
    join public.bmc_partner_divisions target_application
      on target_application.id = target_code.application_id
     and target_application.user_id = target_code.user_id
     and target_application.division = target_code.division
     and target_application.application_status not in ('suspended','rejected','withdrawn')
    where trusted_attribution.source_type in ('signup','profile')
      and trusted_attribution.referred_user_id = new.customer_id
    order by trusted_attribution.created_at desc
    limit 1
    for share of target_code, target_application, identity_code;

    if not found then
      return new;
    end if;
  end if;

  if referral.user_id = new.customer_id then
    raise exception 'You cannot use your own BMC Travels referral code';
  end if;

  -- Persist the resolved code on the booking for downstream payment/commission handling.
  new.bmc_referral_code_id := referral.id;

  if new.customer_id is not null and referral.user_id <> new.customer_id then
    insert into public.bmc_division_referral_attributions
      (referral_code_id, division, referrer_user_id, referred_user_id, source_type, source_record_id)
    values (referral.id, 'travels', referral.user_id, new.customer_id, 'travel_booking', new.id)
    on conflict (source_type, source_record_id) do nothing;
  end if;

  return new;
end;
$function$;

revoke all on function public.record_bmc_travel_booking_referral() from public, anon, authenticated;


-- Record a canonical signup or profile referral using any active division-specific code.
-- This allows a BMC who is active in Travels or Agrovest (but not Homes) to
-- retain attribution for that division without inventing a Homes approval.
create or replace function public.record_bmc_homes_signup_referral()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  referral public.bmc_division_referral_codes;
  submitted_code text;
begin
  submitted_code := upper(trim(coalesce(new.raw_user_meta_data ->> 'bmc_referral_code','')));
  if submitted_code = '' then return new; end if;

  select c.* into referral
  from public.bmc_division_referral_codes c
  join public.bmc_identity_referral_codes identity_code
    on identity_code.user_id = c.user_id
   and identity_code.referral_code = c.referral_code
   and identity_code.is_active is true
  join public.bmc_partner_divisions application
    on application.id = c.application_id
   and application.user_id = c.user_id
   and application.division = c.division
  where c.referral_code = submitted_code
    and c.is_active is true
    and application.application_status not in ('suspended','rejected','withdrawn')
  order by case c.division when 'homes' then 0 when 'travels' then 1 else 2 end,
           c.created_at
  limit 1
  for share of c, identity_code, application;

  if found and referral.user_id <> new.id then
    insert into public.bmc_division_referral_attributions
      (referral_code_id, division, referrer_user_id, referred_user_id, source_type, source_record_id)
    values (referral.id, referral.division, referral.user_id, new.id, 'signup', new.id)
    on conflict (source_type, source_record_id) do nothing;
  end if;
  return new;
end;
$function$;

revoke all on function public.record_bmc_homes_signup_referral() from public, anon, authenticated;


-- The referral IDs are assigned to NEW rows, so these must run BEFORE INSERT.
-- The previous AFTER INSERT triggers could not persist a changed NEW record.
drop trigger if exists bmc_record_division_order_referral on public.orders;
create trigger bmc_record_division_order_referral
before insert on public.orders
for each row execute function public.record_bmc_division_order_referral();

drop trigger if exists bmc_record_travel_booking_referral on public.travel_bookings;
create trigger bmc_record_travel_booking_referral
before insert on public.travel_bookings
for each row execute function public.record_bmc_travel_booking_referral();


-- Capture the BMC referral supplied in signup metadata at the moment the
-- authenticated customer account is created. This is the durable attribution
-- anchor used by later Homes, Agrovest and Travels purchases.
drop trigger if exists bmc_record_signup_referral_attribution on auth.users;
create trigger bmc_record_signup_referral_attribution
after insert on auth.users
for each row execute function public.record_bmc_homes_signup_referral();
