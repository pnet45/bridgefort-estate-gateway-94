-- BMC-approved marketing share submissions and fixed-value bonus point ledger.
-- Existing direct sales commission policy and legacy BH-Realtors MLM are untouched.
create table if not exists public.bmc_marketing_share_submissions (
  id uuid primary key default gen_random_uuid(),
  bmc_user_id uuid not null references auth.users(id) on delete restrict,
  catalogue_product_id uuid not null references public.marketing_catalogue(id) on delete restrict,
  division text not null check(division in ('homes','travels','agrovest')),
  platform text not null check(platform in ('facebook','instagram','tiktok','x','linkedin','whatsapp','youtube')),
  post_url text not null check(post_url ~* '^https://[^[:space:]]+$'),
  status text not null default 'pending_review' check(status in ('pending_review','approved','rejected')),
  review_note text,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bmc_marketing_share_post_url_nonblank check(length(btrim(post_url)) > 12)
);
create unique index if not exists bmc_marketing_share_post_url_uidx
  on public.bmc_marketing_share_submissions(lower(btrim(post_url)));
create index if not exists bmc_marketing_share_owner_idx
  on public.bmc_marketing_share_submissions(bmc_user_id,created_at desc);
create index if not exists bmc_marketing_share_review_idx
  on public.bmc_marketing_share_submissions(status,created_at asc);

create table if not exists public.bmc_bonus_points_ledger (
  id uuid primary key default gen_random_uuid(),
  bmc_user_id uuid not null references auth.users(id) on delete restrict,
  share_submission_id uuid not null unique references public.bmc_marketing_share_submissions(id) on delete restrict,
  points_delta integer not null check(points_delta in (1,-1)),
  naira_value numeric(12,2) not null check(naira_value = points_delta * 0.25),
  entry_type text not null check(entry_type in ('share_approved','share_reversed')),
  created_at timestamptz not null default now()
);
create index if not exists bmc_bonus_points_owner_idx
  on public.bmc_bonus_points_ledger(bmc_user_id,created_at desc);

create table if not exists public.bmc_marketing_share_audit (
  id uuid primary key default gen_random_uuid(),
  share_submission_id uuid not null references public.bmc_marketing_share_submissions(id) on delete restrict,
  actor_user_id uuid references auth.users(id) on delete set null,
  event_type text not null check(event_type in ('submitted','approved','rejected')),
  previous_status text,
  new_status text not null,
  note text,
  created_at timestamptz not null default now()
);
alter table public.bmc_marketing_share_submissions enable row level security;
alter table public.bmc_bonus_points_ledger enable row level security;
alter table public.bmc_marketing_share_audit enable row level security;
revoke all on public.bmc_marketing_share_submissions from anon,authenticated;
revoke all on public.bmc_bonus_points_ledger from anon,authenticated;
revoke all on public.bmc_marketing_share_audit from anon,authenticated;
grant select on public.bmc_marketing_share_submissions to authenticated;
grant select on public.bmc_bonus_points_ledger to authenticated;
create policy bmc_share_owner_or_manager_read on public.bmc_marketing_share_submissions
  for select to authenticated using (
    bmc_user_id = (select auth.uid())
    or public.user_has_permission((select auth.uid()),'admin:manage_bmc_partners'::text)
    or public.user_has_permission((select auth.uid()),'admin:all'::text)
  );
create policy bmc_bonus_owner_or_manager_read on public.bmc_bonus_points_ledger
  for select to authenticated using (
    bmc_user_id = (select auth.uid())
    or public.user_has_permission((select auth.uid()),'admin:manage_bmc_partners'::text)
    or public.user_has_permission((select auth.uid()),'admin:all'::text)
  );

create or replace function public.get_bmc_shareable_marketing_products()
returns table(product_id uuid,division text,product_type text,title text,description text,image_url text,destination_url text)
language plpgsql security definer set search_path = ''
as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null or not exists(
    select 1 from public.bmc_identity_referral_codes c
    where c.user_id=v_user and c.is_active is true
  ) or not exists(
    select 1 from public.bmc_identity_kyc k where k.user_id=v_user and k.status='VERIFIED'
  ) then raise exception 'Verified central BMC KYC and an active BMC identity are required'; end if;
  return query
  select m.id,m.division,m.product_type,m.title,m.description,m.image_url,m.destination_url
  from public.marketing_catalogue m
  join public.bmc_partner_divisions d
    on d.user_id=v_user and d.division=m.division
   and d.application_status in ('approved','legacy_existing')
  where m.is_active is true
  order by m.division,m.updated_at desc,m.title;
end;
$$;
revoke all on function public.get_bmc_shareable_marketing_products() from public,anon;
grant execute on function public.get_bmc_shareable_marketing_products() to authenticated;

create or replace function public.submit_bmc_marketing_share(
  _catalogue_product_id uuid,_platform text,_post_url text
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_product public.marketing_catalogue;
  v_id uuid;
begin
  if v_user is null then raise exception 'Sign in to submit a BMC marketing share'; end if;
  if _platform not in ('facebook','instagram','tiktok','x','linkedin','whatsapp','youtube') then
    raise exception 'Select a supported social platform';
  end if;
  if _post_url !~* '^https://[^[:space:]]+$' or length(btrim(_post_url)) < 13 then
    raise exception 'Enter the public HTTPS URL of your social post';
  end if;
  select * into v_product from public.marketing_catalogue
   where id=_catalogue_product_id and is_active is true;
  if not found then raise exception 'This marketing product is no longer active'; end if;
  if not exists(
    select 1 from public.bmc_identity_referral_codes c
    join public.bmc_partner_divisions d on d.user_id=c.user_id
    join public.bmc_identity_kyc k on k.user_id=c.user_id and k.status='VERIFIED'
    where c.user_id=v_user and c.is_active is true
      and d.division=v_product.division
      and d.application_status in ('approved','legacy_existing')
  ) then raise exception 'Verified central BMC KYC and approval for this division are required before earning share points'; end if;
  insert into public.bmc_marketing_share_submissions(
    bmc_user_id,catalogue_product_id,division,platform,post_url,status
  ) values(v_user,_catalogue_product_id,v_product.division,_platform,btrim(_post_url),'pending_review')
  returning id into v_id;
  insert into public.bmc_marketing_share_audit(
    share_submission_id,actor_user_id,event_type,previous_status,new_status,note
  ) values(v_id,v_user,'submitted',null,'pending_review','BMC submitted a public post URL for manual verification');
  return v_id;
exception when unique_violation then
  raise exception 'This social post URL has already been submitted and cannot earn duplicate points';
end;
$$;
revoke all on function public.submit_bmc_marketing_share(uuid,text,text) from public,anon;
grant execute on function public.submit_bmc_marketing_share(uuid,text,text) to authenticated;

create or replace function public.get_my_bmc_marketing_share_submissions()
returns table(submission_id uuid,division text,product_title text,platform text,post_url text,status text,review_note text,created_at timestamptz,reviewed_at timestamptz)
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  return query
  select s.id,s.division,m.title,s.platform,s.post_url,s.status,s.review_note,s.created_at,s.reviewed_at
  from public.bmc_marketing_share_submissions s
  join public.marketing_catalogue m on m.id=s.catalogue_product_id
  where s.bmc_user_id=auth.uid()
  order by s.created_at desc;
end;
$$;
revoke all on function public.get_my_bmc_marketing_share_submissions() from public,anon;
grant execute on function public.get_my_bmc_marketing_share_submissions() to authenticated;

create or replace function public.get_my_bmc_bonus_points_summary()
returns table(points_balance integer,naira_value numeric(12,2),approved_shares bigint,pending_shares bigint)
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  return query
  select coalesce(sum(l.points_delta),0)::integer,
         coalesce(sum(l.naira_value),0)::numeric(12,2),
         count(*) filter(where l.points_delta=1),
         (select count(*) from public.bmc_marketing_share_submissions s
           where s.bmc_user_id=auth.uid() and s.status='pending_review')
  from public.bmc_bonus_points_ledger l
  where l.bmc_user_id=auth.uid();
end;
$$;
revoke all on function public.get_my_bmc_bonus_points_summary() from public,anon;
grant execute on function public.get_my_bmc_bonus_points_summary() to authenticated;

create or replace function public.admin_list_bmc_marketing_share_submissions()
returns table(submission_id uuid,bmc_user_id uuid,bmc_name text,division text,product_title text,platform text,post_url text,status text,review_note text,created_at timestamptz)
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null or not (
    public.user_has_permission(auth.uid(),'admin:manage_bmc_partners'::text)
    or public.user_has_permission(auth.uid(),'admin:all'::text)
  ) then raise exception 'BMC partner management permission required'; end if;
  return query
  select s.id,s.bmc_user_id,concat_ws(' ',p.first_name,p.last_name),s.division,m.title,s.platform,s.post_url,s.status,s.review_note,s.created_at
  from public.bmc_marketing_share_submissions s
  join public.marketing_catalogue m on m.id=s.catalogue_product_id
  left join public.profiles p on p.id=s.bmc_user_id
  order by case when s.status='pending_review' then 0 else 1 end,s.created_at asc;
end;
$$;
revoke all on function public.admin_list_bmc_marketing_share_submissions() from public,anon;
grant execute on function public.admin_list_bmc_marketing_share_submissions() to authenticated;

create or replace function public.admin_review_bmc_marketing_share_submission(
  _submission_id uuid,_decision text,_review_note text default null
)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_share public.bmc_marketing_share_submissions;
begin
  if v_actor is null or not (
    public.user_has_permission(v_actor,'admin:manage_bmc_partners'::text)
    or public.user_has_permission(v_actor,'admin:all'::text)
  ) then raise exception 'BMC partner management permission required'; end if;
  if _decision not in ('approved','rejected') then raise exception 'Invalid share review decision'; end if;
  if _decision='rejected' and length(btrim(coalesce(_review_note,'')))<5 then
    raise exception 'A reason is required when rejecting a share';
  end if;
  select * into v_share from public.bmc_marketing_share_submissions
   where id=_submission_id for update;
  if not found then raise exception 'BMC marketing share submission not found'; end if;
  if v_share.status<>'pending_review' then raise exception 'This share submission has already been reviewed'; end if;
  update public.bmc_marketing_share_submissions
     set status=_decision,review_note=nullif(btrim(_review_note),''),reviewed_by=v_actor,
         reviewed_at=now(),updated_at=now()
   where id=_submission_id;
  insert into public.bmc_marketing_share_audit(
    share_submission_id,actor_user_id,event_type,previous_status,new_status,note
  ) values(_submission_id,v_actor,_decision,'pending_review',_decision,nullif(btrim(_review_note),'' ));
  if _decision='approved' then
    insert into public.bmc_bonus_points_ledger(
      bmc_user_id,share_submission_id,points_delta,naira_value,entry_type
    ) values(v_share.bmc_user_id,v_share.id,1,0.25,'share_approved');
    return 1;
  end if;
  return 0;
end;
$$;
revoke all on function public.admin_review_bmc_marketing_share_submission(uuid,text,text) from public,anon;
grant execute on function public.admin_review_bmc_marketing_share_submission(uuid,text,text) to authenticated;


create or replace function public.get_my_bmc_recruitment_referral_count()
returns bigint
language sql security definer set search_path = ''
as $$
  select count(distinct a.referred_user_id)
  from public.bmc_division_referral_attributions a
  where a.referrer_user_id=auth.uid()
    and a.source_type in ('signup','profile')
    and exists(select 1 from public.bmc_partner_divisions d where d.user_id=a.referred_user_id)
$$;
revoke all on function public.get_my_bmc_recruitment_referral_count() from public,anon;
grant execute on function public.get_my_bmc_recruitment_referral_count() to authenticated;
