-- Configure the Development Fee reminder as a CRM-managed, scheduled campaign.
-- The campaign starts disabled so Finance/management can preview and approve it
-- before any subscriber receives a live notice. No obligations or payments are changed.

insert into public.crm_automation_campaigns (
  campaign_key, name, description, category, enabled, schedule_time, timezone,
  cooldown_days, threshold_value, subject, body, audience_rules, last_run_status
)
values (
  'development_fee_notice',
  'Development Fee & Estate Development Notice',
  'Branded MD/CEO notice for clients with an outstanding Development Fee. Paid obligations and obligations with pending payment evidence are excluded; recipients are deduplicated and rate-limited.',
  'property',
  false,
  '09:00',
  'Africa/Lagos',
  30,
  0,
  'URGENT NOTICE: Development Fee (Development Levy), Documentation Fees & Estate Development Activities',
  '<div style="margin:0 0 22px;padding:20px 22px;border-radius:14px;background:#f5effa;border:1px solid #e8dcf1;border-top:4px solid #d5a52a;box-shadow:0 4px 12px rgba(59,32,87,.08)">
  <p style="margin:0;color:#8a6415;font-size:11px;font-weight:800;letter-spacing:1.4px">FROM: THE OFFICE OF THE MANAGING DIRECTOR / CHIEF EXECUTIVE OFFICER</p>
  <p style="margin:10px 0 0;color:#4a3a55;font-size:13px"><strong>DATE:</strong> {{date}}<br><strong>TO:</strong> ALL CLIENTS AND SUBSCRIBERS<br><strong>SUBJECT:</strong> URGENT NOTICE ON PAYMENT OF DEVELOPMENT LEVY, DOCUMENTATION FEES AND COMMENCEMENT OF DEVELOPMENT ACTIVITIES</p>
</div>
<p style="margin:0 0 16px">Dear <strong>{{name}}</strong>,</p>
<p style="margin:0 0 16px">We sincerely appreciate your confidence in <strong>BRIDGEFORT HOMES DEVELOPMENT LTD</strong> and your decision to invest in our estates. Your investment and satisfaction remain very important to us.</p>
<p style="margin:0 0 18px">This notice relates to your subscription(s) in <strong style="color:#5b2a86">{{estate_name}}</strong>. We wish to urgently remind subscribers with outstanding development levy and documentation fee obligations to attend to them promptly.</p>
<div style="margin:18px 0;padding:18px 20px;border:1px solid #eadcf6;border-radius:12px;background:#fff;box-shadow:0 3px 10px rgba(59,32,87,.05)">
  <h2 style="margin:0 0 10px;color:#5b2a86;font-size:17px">1. DEVELOPMENT LEVY</h2>
  <p style="margin:0">All clients are required to commence payment of their development levies, which may be paid in instalments in accordance with the company''s approved payment arrangements. These levies are necessary to facilitate essential estate infrastructure and development works, including access roads, drainage systems, road grading, security arrangements and other necessary facilities that will enhance the value, accessibility and functionality of the estate.</p>
</div>
<div style="margin:18px 0;padding:18px 20px;border:1px solid #eadcf6;border-radius:12px;background:#faf7fd;box-shadow:0 3px 10px rgba(59,32,87,.05)">
  <h2 style="margin:0 0 10px;color:#5b2a86;font-size:17px">2. DOCUMENTATION FEES AND COLLECTION OF TITLE DOCUMENTS</h2>
  <p style="margin:0">Clients who are yet to pay their documentation fees are strongly advised to do so and visit the company''s office to process and collect their respective property documents. Proper documentation is essential for establishing and maintaining accurate ownership and allocation records.</p>
</div>
<div style="margin:18px 0;padding:18px 20px;border:1px solid #eadcf6;border-radius:12px;background:#fff;box-shadow:0 3px 10px rgba(59,32,87,.05)">
  <h2 style="margin:0 0 10px;color:#5b2a86;font-size:17px">3. URGENT COMMENCEMENT OF ESTATE DEVELOPMENT</h2>
  <p style="margin:0">The company is keen on commencing the necessary development works across our estates. This is particularly important to prevent unauthorized occupation, encroachment, boundary disputes and other activities that could threaten the interests of genuine subscribers.</p>
</div>
<div style="margin:18px 0;padding:18px 20px;border:1px solid #eadcf6;border-radius:12px;background:#faf7fd;box-shadow:0 3px 10px rgba(59,32,87,.05)">
  <h2 style="margin:0 0 10px;color:#5b2a86;font-size:17px">4. FENCING AND COMMENCEMENT OF BUILDING</h2>
  <p style="margin:0">We strongly encourage every client who has fulfilled the required development levy obligations to commence fencing or building on their respective plots, subject to the company''s estate guidelines and applicable building approvals. Physical development and visible identification of plots will help protect individual investments and discourage encroachment.</p>
</div>
<div style="margin:22px 0;padding:19px 21px;border-radius:12px;background:#fff8e8;border:1px solid #efdcae;border-left:5px solid #d5a52a">
  <h2 style="margin:0 0 9px;color:#805d17;font-size:16px">IMPORTANT NOTICE</h2>
  <p style="margin:0 0 10px;color:#4b3b20">In view of the urgency of these matters, all outstanding development levy and documentation fee obligations should be attended to on or before the last day of this month.</p>
  <p style="margin:0;color:#4b3b20"><strong>If you have already made the relevant payment, kindly disregard this notice.</strong> You may also disregard it if you have recently submitted payment evidence that is awaiting verification by our Finance Team.</p>
</div>
<p style="margin:0 0 16px">Please treat this notice with the utmost importance. Your prompt cooperation will enable the company to accelerate development activities, protect subscribers'' investments and build a well-organised, functional and valuable estate.</p>
<p style="margin:0 0 20px">Thank you for your continued trust and cooperation.</p>
<p style="margin:0 0 4px">Yours faithfully,</p>
<p style="margin:0;color:#5b2a86;font-weight:800;font-size:16px">DR. DALVIN SILVA</p>
<p style="margin:0;font-weight:700">MD/CEO</p>
<p style="margin:0 0 14px">BRIDGEFORT HOMES DEVELOPMENT LTD</p>
<p style="margin:0 0 20px;color:#a47a20;font-weight:800;font-style:italic">Bringing your dream home.</p>
<div style="text-align:center;margin:22px 0 4px"><a href="mailto:info@bridgeforthomes.com?subject=Development%20Fee%20and%20Estate%20Development%20Enquiry" style="display:inline-block;padding:13px 22px;border-radius:9px;background:#5b2a86;color:#fff;text-decoration:none;font-size:14px;font-weight:700;box-shadow:0 4px 0 #3b2057">Contact Bridgefort Homes</a></div>',
  jsonb_build_object(
    'exclude_admins', true,
    'exclude_inactive_profiles', true,
    'only_outstanding_development_fee', true,
    'skip_fully_paid_obligations', true,
    'skip_obligations_with_pending_payment_evidence', true,
    'respect_account_updates_preference', true
  ),
  'ready_disabled_pending_admin_test'
)
on conflict (campaign_key) do nothing;
