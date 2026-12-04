-- BMC partner network tree: show only recruited BMC partners, not ordinary customers.
-- The RPC is scoped to auth.uid() and traverses signup attribution records only.

create or replace function public.get_my_bmc_network()
returns table (
  bmc_user_id uuid,
  referrer_user_id uuid,
  network_level integer,
  first_name text,
  last_name text,
  joined_at timestamptz,
  divisions text[],
  division_statuses jsonb
)
language plpgsql
security definer
set search_path = ''
as $bmc_network$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'Authentication required';
  end if;

  return query
  with recursive network as (
    select
      a.referred_user_id as member_id,
      a.referrer_user_id as parent_id,
      1 as depth,
      array[current_user_id, a.referred_user_id]::uuid[] as visited
    from public.bmc_division_referral_attributions a
    where a.referrer_user_id = current_user_id
      and a.source_type = 'signup'
      and a.referred_user_id is not null
      and a.referred_user_id <> current_user_id
      and exists (
        select 1 from public.bmc_partner_divisions d
        where d.user_id = a.referred_user_id
      )

    union all

    select
      child.referred_user_id,
      child.referrer_user_id,
      parent.depth + 1,
      parent.visited || child.referred_user_id
    from network parent
    join public.bmc_division_referral_attributions child
      on child.referrer_user_id = parent.member_id
     and child.source_type = 'signup'
     and child.referred_user_id is not null
    where child.referred_user_id <> all(parent.visited)
      and exists (
        select 1 from public.bmc_partner_divisions d
        where d.user_id = child.referred_user_id
      )
  )
  select
    n.member_id,
    n.parent_id,
    n.depth,
    coalesce(p.first_name, ''),
    coalesce(p.last_name, ''),
    u.created_at,
    coalesce(division_data.divisions, array[]::text[]),
    coalesce(division_data.statuses, '[]'::jsonb)
  from network n
  join auth.users u on u.id = n.member_id
  left join public.profiles p on p.id = n.member_id
  left join lateral (
    select
      array_agg(d.division order by d.division) as divisions,
      jsonb_agg(
        jsonb_build_object('division', d.division, 'status', d.application_status)
        order by d.division
      ) as statuses
    from public.bmc_partner_divisions d
    where d.user_id = n.member_id
  ) division_data on true
  order by n.depth, p.first_name, p.last_name;
end;
$bmc_network$;

revoke all on function public.get_my_bmc_network() from public, anon;
grant execute on function public.get_my_bmc_network() to authenticated;


-- Expand the restricted admin directory payload with verified account contact fields.
drop function if exists public.admin_list_bmc_division_applications();
create function public.admin_list_bmc_division_applications()
returns table (
  application_id uuid,
  user_id uuid,
  division text,
  application_status text,
  requested_at timestamptz,
  reviewed_at timestamptz,
  review_note text,
  first_name text,
  last_name text,
  referral_code text,
  agreement_version text,
  agreement_accepted_at timestamptz,
  privacy_notice_acknowledged boolean,
  email text,
  phone_number text
)
language plpgsql
security definer
set search_path = ''
as $bmc_admin_directory$
begin
  if auth.uid() is null
     or not (
       public.user_has_permission(auth.uid(), 'admin:view_approvals'::text)
       or public.user_has_permission(auth.uid(), 'admin:manage_bmc_partners'::text)
       or public.user_has_permission(auth.uid(), 'admin:all'::text)
     ) then
    raise exception 'BMC approval permission required';
  end if;

  return query
  select
    d.id, d.user_id, d.division, d.application_status, d.requested_at,
    d.reviewed_at, d.review_note, p.first_name, p.last_name, p.pbo_referral_code,
    acceptance.agreement_version, acceptance.accepted_at,
    acceptance.privacy_notice_acknowledged,
    u.email::text, p.phone_number::text
  from public.bmc_partner_divisions d
  left join public.profiles p on p.id = d.user_id
  left join auth.users u on u.id = d.user_id
  left join lateral (
    select a.agreement_version, a.accepted_at, a.privacy_notice_acknowledged
    from public.bmc_agreement_acceptances a
    where a.user_id = d.user_id
    order by a.accepted_at desc
    limit 1
  ) acceptance on true
  order by d.requested_at desc;
end;
$bmc_admin_directory$;

revoke all on function public.admin_list_bmc_division_applications() from public, anon;
grant execute on function public.admin_list_bmc_division_applications() to authenticated;
