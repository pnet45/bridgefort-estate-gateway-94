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
