-- Admin-managed Travels and Agrovest product sources for the unified marketing catalogue.
-- Existing bookings and static frontend content are deliberately not imported.
create table if not exists public.division_marketing_products (
  id uuid primary key default gen_random_uuid(),
  division text not null check (division in ('travels','agrovest')),
  product_type text not null,
  title text not null check (length(btrim(title)) between 2 and 180),
  description text,
  image_url text,
  destination_url text,
  price_amount numeric(14,2) check (price_amount is null or price_amount >= 0),
  price_currency text not null default 'NGN' check (price_currency ~ '^[A-Z]{3}$'),
  is_published boolean not null default false,
  is_available boolean not null default true,
  display_order integer not null default 0,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint division_marketing_products_type_check check (
    length(btrim(product_type)) between 2 and 60
  )
);
create index if not exists division_marketing_products_live_idx
  on public.division_marketing_products (division,is_published,is_available,display_order);

alter table public.division_marketing_products enable row level security;
revoke all on public.division_marketing_products from anon, authenticated;
grant select, insert, update, delete on public.division_marketing_products to authenticated;
drop policy if exists division_marketing_products_admin_read on public.division_marketing_products;
create policy division_marketing_products_admin_read on public.division_marketing_products
  for select to authenticated using (
    (division = 'travels' and public.admin_has_permission('admin:view_travels',auth.uid()))
    or (division = 'agrovest' and public.admin_has_permission('admin:view_content',auth.uid()))
  );
drop policy if exists division_marketing_products_admin_insert on public.division_marketing_products;
create policy division_marketing_products_admin_insert on public.division_marketing_products
  for insert to authenticated with check (
    created_by = auth.uid() and (
      (division = 'travels' and public.admin_has_permission('admin:view_travels',auth.uid()))
      or (division = 'agrovest' and public.admin_has_permission('admin:view_content',auth.uid()))
    )
  );
drop policy if exists division_marketing_products_admin_update on public.division_marketing_products;
create policy division_marketing_products_admin_update on public.division_marketing_products
  for update to authenticated using (
    (division = 'travels' and public.admin_has_permission('admin:view_travels',auth.uid()))
    or (division = 'agrovest' and public.admin_has_permission('admin:view_content',auth.uid()))
  ) with check (
    updated_by = auth.uid() and (
      (division = 'travels' and public.admin_has_permission('admin:view_travels',auth.uid()))
      or (division = 'agrovest' and public.admin_has_permission('admin:view_content',auth.uid()))
    )
  );
drop policy if exists division_marketing_products_admin_delete on public.division_marketing_products;
create policy division_marketing_products_admin_delete on public.division_marketing_products
  for delete to authenticated using (
    (division = 'travels' and public.admin_has_permission('admin:view_travels',auth.uid()))
    or (division = 'agrovest' and public.admin_has_permission('admin:view_content',auth.uid()))
  );

create or replace function public.sync_division_product_to_marketing_catalogue()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_active boolean;
begin
  if tg_op = 'DELETE' then
    delete from public.marketing_catalogue
      where source_table = 'division_marketing_products' and source_id = old.id;
    return old;
  end if;
  v_active := new.is_published and new.is_available;
  insert into public.marketing_catalogue
    (division,source_table,source_id,product_type,title,description,image_url,destination_url,
     price_amount,price_currency,is_active,eligibility_reason,updated_at)
  values
    (new.division,'division_marketing_products',new.id,new.product_type,new.title,new.description,
     new.image_url,new.destination_url,new.price_amount,new.price_currency,v_active,
     case when v_active then 'Admin published and available' else 'Not published or unavailable' end,now())
  on conflict (source_table,source_id) do update set
    division=excluded.division,product_type=excluded.product_type,title=excluded.title,
    description=excluded.description,image_url=excluded.image_url,
    destination_url=excluded.destination_url,price_amount=excluded.price_amount,
    price_currency=excluded.price_currency,is_active=excluded.is_active,
    eligibility_reason=excluded.eligibility_reason,updated_at=now();
  return new;
end;
$$;
drop trigger if exists division_products_marketing_catalogue_sync on public.division_marketing_products;
create trigger division_products_marketing_catalogue_sync
  after insert or update or delete on public.division_marketing_products
  for each row execute function public.sync_division_product_to_marketing_catalogue();

-- Touch timestamps and audit the authenticated editor.
create or replace function public.prepare_division_marketing_product()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  if auth.uid() is not null then new.updated_by := auth.uid(); end if;
  if tg_op = 'INSERT' and auth.uid() is not null then new.created_by := auth.uid(); end if;
  return new;
end;
$$;
drop trigger if exists division_marketing_products_prepare on public.division_marketing_products;
create trigger division_marketing_products_prepare
  before insert or update on public.division_marketing_products
  for each row execute function public.prepare_division_marketing_product();

-- No historical booking or static-content backfill: administrators explicitly curate products.
