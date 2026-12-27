-- Annual New Year greeting automation. The existing 15-minute CRM runner
-- dispatches this campaign on 1 January from 06:00 Africa/Lagos onward.
-- A database lease prevents concurrent workers from sending the same year's run.

create table if not exists public.new_year_email_runs (
  run_year integer primary key check (run_year between 2020 and 2200),
  status text not null default 'pending'
    check (status in ('pending','running','queued','completed','completed_with_errors')),
  started_at timestamptz,
  completed_at timestamptz,
  lock_until timestamptz,
  sent_count integer not null default 0,
  failed_count integer not null default 0,
  recipient_count integer not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.new_year_email_runs enable row level security;
revoke all on public.new_year_email_runs from anon, authenticated;
grant all on public.new_year_email_runs to service_role;

create or replace function public.claim_new_year_email_run(p_year integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  affected integer := 0;
begin
  if p_year < 2020 or p_year > 2200 then
    raise exception 'Invalid New Year run year';
  end if;

  insert into public.new_year_email_runs(run_year, status, started_at, lock_until, updated_at)
  values (p_year, 'running', now(), now() + interval '90 minutes', now())
  on conflict (run_year) do nothing;

  if found then
    return true;
  end if;

  update public.new_year_email_runs
     set status = 'running',
         started_at = coalesce(started_at, now()),
         lock_until = now() + interval '90 minutes',
         updated_at = now()
   where run_year = p_year
     and status not in ('completed','completed_with_errors','queued')
     and (lock_until is null or lock_until < now());

  get diagnostics affected = row_count;
  return affected > 0;
end;
$$;

revoke all on function public.claim_new_year_email_run(integer) from public, anon, authenticated;
grant execute on function public.claim_new_year_email_run(integer) to service_role;

insert into public.crm_automation_campaigns (
  campaign_key, name, description, category, enabled, schedule_time, timezone,
  cooldown_days, subject, body, audience_rules, last_run_status
)
values (
  'annual_new_year_greeting',
  'Annual New Year Greeting',
  'A yearly appreciation and outlook message for registered users, clients, admins, CRM contacts and active newsletter subscribers.',
  'annual',
  true,
  '06:00',
  'Africa/Lagos',
  365,
  'Happy New Year {{year}} | Thank You for Being Part of the Bridgefort Experience',
  '<div style="margin:0 0 22px;padding:18px 20px;border-left:4px solid #c49a35;background:#faf7fd;border-radius:10px"><p style="margin:0;color:#5b2a86;font-size:22px;line-height:1.3;font-weight:800">HAPPY NEW YEAR {{year}}!</p><p style="margin:8px 0 0;color:#665b70;font-size:14px">A new year. New possibilities. A stronger Bridgefort experience.</p></div>
<p style="margin:0 0 18px">Dear <strong>{{name}}</strong>,</p>
<h2 style="margin:26px 0 9px;color:#5b2a86;font-size:18px">A heartfelt thank you</h2>
<p style="margin:0 0 16px">As we welcome a new year, we at Bridgefort Homes Development Ltd. extend our heartfelt gratitude and sincere appreciation to you for being an important part of our journey. Thank you for your trust, loyalty, confidence, referrals, contributions and continued patronage throughout {{previous_year}}. Whether you invested with us, worked alongside us, recommended our services, supported our vision or contributed to our growth, your relationship with Bridgefort means a great deal to us. We do not take your confidence for granted.</p>
<h2 style="margin:26px 0 9px;color:#5b2a86;font-size:18px">A year that tested our resilience and strengthened our resolve</h2>
<p style="margin:0 0 16px">The year {{previous_year}} was a journey of learning, growth, challenges, milestones and renewed determination. Through it all, resilience, mutual trust, teamwork and the support of people like you remained important to our progress. Your confidence encouraged us to keep improving, strengthening our services and remaining committed to delivering value. We are grateful for every contribution, every partnership and every opportunity to serve you.</p>
<h2 style="margin:26px 0 9px;color:#5b2a86;font-size:18px">The Bridgefort experience</h2>
<p style="margin:0 0 16px">At Bridgefort, we believe that real estate and business go beyond transactions; they are about trust, security, opportunity, relationships and helping people build a future they can be proud of. Our commitment remains to create a dependable and rewarding experience through professionalism, transparency, customer-focused service and continuous improvement.</p>
<h2 style="margin:26px 0 9px;color:#5b2a86;font-size:18px">What to expect in {{year}}: More value, greater opportunities and a bigger vision</h2>
<p style="margin:0 0 12px">The new year marks another important chapter in the Bridgefort journey. We are strengthening our business divisions to deliver greater value, create more opportunities and serve you better.</p>
<div style="margin:14px 0;padding:16px 18px;background:#faf7fd;border:1px solid #eadcf6;border-radius:12px"><p style="margin:0 0 7px;color:#5b2a86;font-weight:800">BRIDGEFORT HOMES</p><p style="margin:0">We remain committed to making home ownership a priority for all. We will continue to pursue accessible property opportunities, improve our real estate offerings and provide a more dependable and rewarding journey towards owning a home. We believe that owning a home should be an achievable aspiration, and we are committed to helping more individuals and families turn that aspiration into reality.</p></div>
<div style="margin:14px 0;padding:16px 18px;background:#faf7fd;border:1px solid #eadcf6;border-radius:12px"><p style="margin:0 0 7px;color:#5b2a86;font-weight:800">BRIDGEFORT TRAVELS</p><p style="margin:0">We look forward to creating more opportunities for memorable journeys, convenient travel experiences and quality travel services.</p></div>
<div style="margin:14px 0;padding:16px 18px;background:#faf7fd;border:1px solid #eadcf6;border-radius:12px"><p style="margin:0 0 7px;color:#5b2a86;font-weight:800">BRIDGEFORT AGROVEST</p><p style="margin:0">We are committed to exploring and delivering valuable agricultural investment and business opportunities that support growth and long-term value.</p></div>
<p style="margin:0 0 16px">These divisions represent our commitment to serving different needs while creating opportunities for individuals, families, investors and business partners. And this is only the beginning: <strong style="color:#5b2a86">more business divisions, innovative services and exciting opportunities are on the way.</strong></p>
<p style="margin:0 0 16px">Above all, our focus in {{year}} is to deliver <strong style="color:#5b2a86">VALUE</strong> in our products, services, relationships and every experience you have with us. We want every interaction with Bridgefort to count, every investment to have purpose and every customer to feel valued. As we expand, our commitment to trust, excellence, transparency and customer satisfaction will remain at the heart of everything we do.</p>
<h2 style="margin:26px 0 9px;color:#5b2a86;font-size:18px">Our wishes and prayers for you</h2>
<p style="margin:0 0 16px">As you step into {{year}}, may the year bring you good health, peace, wisdom, abundant opportunities, fruitful investments and remarkable achievements. May your plans prosper, your efforts yield positive results, and your homes and businesses be filled with joy, stability and lasting success. We pray that this new year opens doors to greater possibilities for you and your loved ones.</p>
<p style="margin:22px 0 16px;font-weight:700;color:#5b2a86">Once again, thank you for being part of the Bridgefort story. We deeply appreciate your trust and look forward to another year of shared progress, stronger relationships and greater accomplishments.</p>
<p style="margin:0 0 18px">As we continue to create opportunities, deliver value and help individuals and families achieve their aspirations, our promise remains clear: <strong style="color:#5b2a86">we are committed to bringing your dreams home.</strong></p>
<p style="margin:0 0 4px">Warm regards,</p>
<p style="margin:0;font-weight:800;color:#5b2a86">Dr Dalvin Silva</p>
<p style="margin:0">GMD/CEO</p>
<p style="margin:0">Bridgefort Homes Development Ltd.</p>
<p style="margin:16px 0 0;color:#a47a20;font-weight:800;font-style:italic">Bringing your dreams home.</p>',
  jsonb_build_object('include_registered_users', true, 'include_clients', true, 'include_admins', true, 'include_crm_leads', true, 'include_active_newsletter_subscribers', true, 'respect_marketing_opt_out', true),
  'ready_disabled_pending_admin_configuration'
)
on conflict (campaign_key) do nothing;

