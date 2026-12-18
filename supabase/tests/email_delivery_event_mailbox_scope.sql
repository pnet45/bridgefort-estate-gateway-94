-- Verify delivery-event metadata is visible only within assigned mailbox scope.
\set ON_ERROR_STOP on

begin;
set local role authenticated;

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',true);
do $$
declare visible_count integer;
begin
  select count(*) into visible_count from public.email_delivery_events;
  if visible_count <> 2 then
    raise exception 'Account mailbox user should see only its two delivery events; saw %', visible_count;
  end if;
end $$;

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',true);
do $$
declare visible_count integer;
begin
  select count(*) into visible_count from public.email_delivery_events;
  if visible_count <> 1 then
    raise exception 'Sales mailbox user should see only its one delivery event; saw %', visible_count;
  end if;
end $$;

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);
do $$
declare visible_count integer;
begin
  select count(*) into visible_count from public.email_delivery_events;
  if visible_count <> 0 then
    raise exception 'User with Email Center permission but no mailbox assignment must see zero delivery events; saw %', visible_count;
  end if;
end $$;

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000005',true);
do $$
declare visible_count integer;
begin
  select count(*) into visible_count from public.email_delivery_events;
  if visible_count <> 4 then
    raise exception 'Global administrator should retain cross-mailbox delivery-event visibility; saw %', visible_count;
  end if;
end $$;

reset role;
commit;
