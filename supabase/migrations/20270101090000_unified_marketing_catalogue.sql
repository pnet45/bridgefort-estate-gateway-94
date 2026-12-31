-- Unified Bridgefort marketing catalogue.
-- Source records remain authoritative; this table stores only campaign-ready references and snapshots.
create table if not exists public.marketing_catalogue (
  id uuid primary key default gen_random_uuid(),
  division text not null check (division in ('homes','travels','agrovest','other')),
  source_table text not null,
  source_id uuid not null,
  product_type text not null,
  title text not null,
  description text,
  image_url text,
  destination_url text,
  price_amount numeric,
  price_currency text not null default 'NGN',
  is_active boolean not null default false,
  eligibility_reason text,
  cycle_last_used_at timestamptz,
  cycle_number integer not null default 1 check (cycle_number > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(source_table, source_id)
);
create index if not exists marketing_catalogue_eligible_idx
  on public.marketing_catalogue (division, is_active, cycle_number, cycle_last_used_at);

alter table public.marketing_catalogue enable row level security;
revoke all on public.marketing_catalogue from anon, authenticated;
grant select, insert, update, delete on public.marketing_catalogue to service_role;
drop policy if exists marketing_catalogue_admin_read on public.marketing_catalogue;
create policy marketing_catalogue_admin_read on public.marketing_catalogue
  for select to authenticated using (
    public.admin_has_permission('admin:view_content', auth.uid())
    or public.admin_has_permission('admin:view_properties', auth.uid())
    or public.admin_has_permission('admin:view_travels', auth.uid())
  );

create or replace function public.sync_estate_to_marketing_catalogue()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_active boolean;
  v_title text;
  v_description text;
  v_price numeric;
  v_image text;
begin
  v_active := not coalesce(new.is_sold_out,false)
    and (coalesce(new.is_for_sale,false) or coalesce(new.is_for_rent,false));
  v_title := coalesce(nullif(btrim(new.title),''), nullif(btrim(new.name),''), 'Bridgefort Estate');
  v_description := new.description;
  v_price := coalesce(new.promo_price,new.prelaunch_price,new.actual_price,new.monthly_rent,new.annual_rent);
  v_image := case when coalesce(array_length(new.media,1),0) > 0 then new.media[1] else null end;
  insert into public.marketing_catalogue
    (division,source_table,source_id,product_type,title,description,image_url,destination_url,price_amount,is_active,eligibility_reason,updated_at)
  values
    ('homes','estate',new.id,'estate_land',v_title,v_description,v_image,
      '/properties',v_price,v_active,
      case when v_active then 'Admin-managed estate; not marked sold out' else 'Estate unavailable or sold out' end,now())
  on conflict (source_table,source_id) do update set
    title=excluded.title,description=excluded.description,image_url=excluded.image_url,
    price_amount=excluded.price_amount,is_active=excluded.is_active,
    eligibility_reason=excluded.eligibility_reason,updated_at=now();
  return new;
end;
$$;
drop trigger if exists estate_marketing_catalogue_sync on public.estate;
create trigger estate_marketing_catalogue_sync
  after insert or update of name,title,description,media,promo_price,prelaunch_price,actual_price,monthly_rent,annual_rent,is_sold_out,is_for_sale,is_for_rent
  on public.estate for each row execute function public.sync_estate_to_marketing_catalogue();

create or replace function public.sync_listing_to_marketing_catalogue()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_active boolean;
  v_image text;
begin
  v_active := coalesce(new.is_published,false) and new.moderation_status = 'approved';
  v_image := case when coalesce(array_length(new.photos,1),0) > 0 then new.photos[1] else null end;
  insert into public.marketing_catalogue
    (division,source_table,source_id,product_type,title,description,image_url,destination_url,price_amount,price_currency,is_active,eligibility_reason,updated_at)
  values
    ('homes','listings',new.id,'property_listing',new.title,new.description,v_image,
      '/listings/' || new.id::text,new.price_amount,new.price_currency,v_active,
      case when v_active then 'Published and approved listing' else 'Listing must be approved and published' end,now())
  on conflict (source_table,source_id) do update set
    title=excluded.title,description=excluded.description,image_url=excluded.image_url,
    destination_url=excluded.destination_url,price_amount=excluded.price_amount,
    price_currency=excluded.price_currency,is_active=excluded.is_active,
    eligibility_reason=excluded.eligibility_reason,updated_at=now();
  return new;
end;
$$;
drop trigger if exists listings_marketing_catalogue_sync on public.listings;
create trigger listings_marketing_catalogue_sync
  after insert or update of title,description,photos,price_amount,price_currency,is_published,moderation_status
  on public.listings for each row execute function public.sync_listing_to_marketing_catalogue();

-- Backfill current Homes catalogue without altering source records.
insert into public.marketing_catalogue
  (division,source_table,source_id,product_type,title,description,image_url,destination_url,price_amount,is_active,eligibility_reason)
select 'homes','estate',e.id,'estate_land',coalesce(nullif(btrim(e.title),''),nullif(btrim(e.name),''),'Bridgefort Estate'),
  e.description,case when coalesce(array_length(e.media,1),0)>0 then e.media[1] else null end,
  '/properties',coalesce(e.promo_price,e.prelaunch_price,e.actual_price,e.monthly_rent,e.annual_rent),
  not coalesce(e.is_sold_out,false) and (coalesce(e.is_for_sale,false) or coalesce(e.is_for_rent,false)),
  case when coalesce(e.is_sold_out,false) then 'Estate sold out' when coalesce(e.is_for_sale,false) or coalesce(e.is_for_rent,false) then 'Active estate offer' else 'Estate is not currently offered for sale or rent' end
from public.estate e
on conflict (source_table,source_id) do update set
  title=excluded.title,description=excluded.description,image_url=excluded.image_url,
  price_amount=excluded.price_amount,is_active=excluded.is_active,
  eligibility_reason=excluded.eligibility_reason,updated_at=now();

insert into public.marketing_catalogue
  (division,source_table,source_id,product_type,title,description,image_url,destination_url,price_amount,price_currency,is_active,eligibility_reason)
select 'homes','listings',l.id,'property_listing',l.title,l.description,
  case when coalesce(array_length(l.photos,1),0)>0 then l.photos[1] else null end,
  '/listings/' || l.id::text,l.price_amount,l.price_currency,
  coalesce(l.is_published,false) and l.moderation_status='approved',
  case when coalesce(l.is_published,false) and l.moderation_status='approved' then 'Published and approved listing' else 'Listing must be approved and published' end
from public.listings l
on conflict (source_table,source_id) do update set
  title=excluded.title,description=excluded.description,image_url=excluded.image_url,
  destination_url=excluded.destination_url,price_amount=excluded.price_amount,
  price_currency=excluded.price_currency,is_active=excluded.is_active,
  eligibility_reason=excluded.eligibility_reason,updated_at=now();
