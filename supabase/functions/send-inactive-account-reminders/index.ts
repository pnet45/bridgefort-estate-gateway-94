import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.0";
import { Resend } from "https://esm.sh/resend@2.0.0";
import { bridgefortEmail } from "../_shared/email-template.ts";
import { appendMarketingUnsubscribe, buildMarketingUnsubscribeUrl, createMarketingUnsubscribeToken, marketingUnsubscribeHeaders, marketingUnsubscribeText } from "../_shared/marketing-email.ts";

const supabase=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const resend=new Resend(Deno.env.get("RESEND_API_KEY")!);
const FROM="Bridgefort Homes Development Ltd. <info@bridgeforthomes.com>";
const WEBSITE="https://www.bridgeforthomes.com";
const LOGIN="https://www.bridgeforthomes.com/login";
const json=(v:unknown,s=200)=>new Response(JSON.stringify(v),{status:s,headers:{"Content-Type":"application/json"}});
const esc=(v:unknown)=>String(v??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#039;");
const lagos=()=>{const p=new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Lagos",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hour12:false}).formatToParts(new Date());const g=(x:string)=>Number(p.find(a=>a.type===x)?.value||0);return{year:g("year"),month:g("month"),day:g("day"),hour:g("hour"),minute:g("minute")}};
const today=()=>{const x=lagos();return `${x.year}-${String(x.month).padStart(2,"0")}-${String(x.day).padStart(2,"0")}`};
const formatDate=(v:any)=>new Intl.DateTimeFormat("en-NG",{dateStyle:"long",timeZone:"Africa/Lagos"}).format(new Date(v));
function replace(s:string,vars:Record<string,string>){let o=s||"";for(const[k,v]of Object.entries(vars))o=o.replace(new RegExp(`\\{\\{${k}\\}\\}`,"g"),esc(v));return o.replace(/\\n/g,"<br/>")}
function branded(body:string,pre:string){return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>@media(max-width:680px){.shell{width:100%!important}.content{padding:25px 18px!important}}</style></head><body style="margin:0;background:#F4F0FA;font-family:Arial,Helvetica,sans-serif;color:#25212B"><div style="display:none">${esc(pre)}</div><table width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:28px 12px"><table class="shell" width="100%" style="max-width:680px;background:#fff;border-radius:18px;overflow:hidden"><tr><td style="background:#5B2A86;padding:30px;text-align:center;color:#fff"><div style="font-size:27px;font-weight:800">Bridgefort Homes</div><div style="font-size:13px;color:#EADCF6;margin-top:7px">Development Ltd.</div><div style="display:inline-block;margin-top:18px;padding:7px 14px;border:1px solid #CAA8E8;border-radius:30px;font-size:12px;font-weight:700">BRINGING YOUR DREAM HOME</div></td></tr><tr><td class="content" style="padding:34px 30px;font-size:16px;line-height:1.75">${body}</td></tr><tr><td style="background:#3B2057;padding:26px;text-align:center;color:#fff;font-size:12px;line-height:1.8"><strong style="font-size:16px">Bridgefort Homes Development Ltd.</strong><br><span style="color:#E9DDF3">Bringing your dream home!</span><br><a style="color:#fff" href="${WEBSITE}">www.bridgeforthomes.com</a><br>info@bridgeforthomes.com | sales@bridgeforthomes.com<br>+234 803 062 4059 | +234 807 071 0688</td></tr></table></td></tr></table></body></html>`}
async function authorized(req:Request){const t=req.headers.get("x-bridgefort-cron-token")?.trim();if(!t)return false;const{data,error}=await supabase.from("automation_secrets").select("secret_hash").eq("secret_name","inactive_account_reminders").eq("is_active",true).maybeSingle();if(error||!data)return false;const h=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(t));const hex=Array.from(new Uint8Array(h)).map(b=>b.toString(16).padStart(2,"0")).join("");return hex===data.secret_hash}
function scheduled(c:any,n:any){const[h,m]=String(c.schedule_time||"08:00").slice(0,5).split(":").map(Number);return n.hour===h&&Math.abs(n.minute-m)<=7}
function ranToday(c:any){return !!c.last_run_at&&new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Lagos"}).format(new Date(c.last_run_at))===today()}
async function excludedIds(){const{data,error}=await supabase.from("user_roles").select("user_id").in("role",["admin","super_admin","team_leader"]);if(error)throw error;return new Set((data||[]).map((x:any)=>x.user_id))}
async function emails(){const{data,error}=await supabase.auth.admin.listUsers({page:1,perPage:1000});if(error)throw error;return new Map((data?.users||[]).map((u:any)=>[u.id,u]))}
async function record(c:any,count:number,status:string){await supabase.from("crm_automation_campaigns").update({last_run_at:new Date().toISOString(),last_run_status:status,last_run_count:count,updated_at:new Date().toISOString()}).eq("id",c.id)}
async function send(c:any,u:any,name:string,vars:Record<string,string>){
  const preferenceCategory = c.campaign_key === "birthday"
    ? "marketing"
    : ["allocation_update", "payment_reminder", "development_fee_notice", "subscription_renewal"].includes(c.campaign_key)
      ? null
      : "account_updates";
  if (preferenceCategory) {
    const { data: allowed, error: preferenceError } = await supabase.rpc("email_preference_enabled", {
      p_user_id: u.id,
      p_category: preferenceCategory,
    });
    if (preferenceError) throw preferenceError;
    if (allowed === false) return { ok: true, skipped: true, preferenceCategory };
  }
  const subject=replace(c.subject,vars);
  const body=replace(c.body,vars);
  let html=c.campaign_key==="birthday"
    ? bridgefortEmail(`<div style="text-align:center"><img src="https://d2ol7oe51mr4n9.cloudfront.net/user_3OG1xyBS3QYVc1kmKotJhSNVVEy/e55a464a-942f-4faf-b7e0-d0555df5572e.jpg" alt="Bridgefort Homes birthday greeting" width="600" style="display:block;width:100%;max-width:600px;height:auto;margin:0 auto 22px;border:0" /><h1 style="margin:0 0 12px;color:#3b2057;font-size:26px">Happy Birthday, ${esc(name)}!</h1><p style="margin:0;color:#30283a">Wishing you a beautiful year filled with joy, good health, abundant blessings and greater achievements. Thank you for being part of the Bridgefort Homes family.</p><p style="margin:18px 0 0;color:#5b2a86;font-weight:700">With warm wishes,<br/>Bridgefort Homes Development Ltd.</p></div>`,{preheader:`Happy Birthday, ${name}! Warm wishes from Bridgefort Homes.`,tagline:"CELEBRATING YOU",footerSlogan:"Bringing your dreams home.",showCta:false})
    : c.campaign_key==="development_fee_notice"
      ? bridgefortEmail(`<div style="font-size:15px;line-height:1.75;color:#30283a">${body}</div>`,{preheader:"Important update regarding Development Fee and estate development activities.",tagline:"IMPORTANT CLIENT NOTICE",footerSlogan:"Bringing your dream home.",showCta:false})
      : branded(`<p>Dear <strong>${esc(name)}</strong>,</p><p>${body}</p><p>Warm regards,<br><strong>Bridgefort Homes Family</strong></p>`,subject);
  let text=c.campaign_key==="development_fee_notice" ? plainText(body) : c.campaign_key==="birthday" ? `Happy Birthday, ${name}! Wishing you a beautiful year filled with joy, good health, abundant blessings and greater achievements. Thank you for being part of the Bridgefort Homes family. With warm wishes, Bridgefort Homes Development Ltd.` : (c.body||"").replace(/\\\\n/g,"\\n").replace(/\\{\\{name\\}\\}/g,name);
  let deliveryHeaders: Record<string,string> = {};
  if (preferenceCategory === "marketing") {
    const recipientEmail = String(u.email || "").trim().toLowerCase();
    const [{ data: suppression, error: suppressionError }, { data: inactiveSubscriber, error: subscriberError }, { data: inactiveSubscription, error: subscriptionError }] = await Promise.all([
      supabase.from("marketing_email_suppressions").select("email").eq("email", recipientEmail).maybeSingle(),
      supabase.from("newsletter_subscribers").select("id").ilike("email", recipientEmail).eq("is_active", false).limit(1),
      supabase.from("newsletter_subscriptions").select("id").ilike("email", recipientEmail).eq("is_active", false).limit(1),
    ]);
    if (suppressionError || subscriberError || subscriptionError) throw suppressionError || subscriberError || subscriptionError;
    if (suppression || inactiveSubscriber?.length || inactiveSubscription?.length) return { ok: true, skipped: true, preferenceCategory };
    const { token, tokenHash } = await createMarketingUnsubscribeToken();
    const { error: tokenError } = await supabase.from("marketing_email_unsubscribe_tokens").insert({
      token_hash: tokenHash, email: recipientEmail, created_at: new Date().toISOString(),
    });
    if (tokenError) throw tokenError;
    const unsubscribeUrl = buildMarketingUnsubscribeUrl(Deno.env.get("SUPABASE_URL")!, token);
    html = appendMarketingUnsubscribe(html, unsubscribeUrl);
    text = text + "\n\n" + marketingUnsubscribeText(unsubscribeUrl);
    deliveryHeaders = marketingUnsubscribeHeaders(unsubscribeUrl);
  }
  const eventKey=[c.campaign_key,u.id,today(),vars.status||vars.property_name||""].join(":");
  const now=new Date().toISOString();
  const {data:existing,error:existingError}=await supabase.from("email_delivery_events").select("id,status,attempt_count,retryable").eq("event_key",eventKey).maybeSingle();
  if(existingError) throw existingError;
  if(existing && (existing.status !== "failed" || existing.retryable !== true)) return {ok:true,duplicate:true,id:null};
  const attempt=(existing?.attempt_count||0)+1;
  const {error:queueError}=await supabase.from("email_delivery_events").upsert({
    event_key:eventKey,recipient_email:u.email,recipient_user_id:u.id,recipient_name:name,subject,
    provider:"resend",sender_email:"info@bridgeforthomes.com",sender_name:"Bridgefort Homes Development Ltd.",
    template_key:c.campaign_key,source_function:"send-inactive-account-reminders",source_reference:eventKey,
    status:"queued",attempt_count:attempt,metadata:vars,retryable:true,payload:{from:FROM,to:[u.email],subject,html,text,...(Object.keys(deliveryHeaders).length?{headers:deliveryHeaders}:{})},queued_at:now,updated_at:now
  },{onConflict:"event_key"});
  if(queueError) throw queueError;
  const r=await resend.emails.send({from:FROM,to:[u.email],subject,html,text,...(Object.keys(deliveryHeaders).length?{headers:deliveryHeaders}:{})});
  const ok=!r.error;
  const providerId=(r.data as any)?.id||null;
  await supabase.from("email_delivery_events").update({
    status:ok?"sent":"failed",provider_message_id:providerId,error_message:r.error?.message||null,
    sent_at:ok?now:null,updated_at:new Date().toISOString()
  }).eq("event_key",eventKey);
  await supabase.from("email_logs").insert({recipient_email:u.email,recipient_name:name,subject,body:text,status:ok?"sent":"failed",sent_at:ok?now:null,created_at:now});
  return{ok,error:r.error?.message,id:providerId};
}
async function birthday(c:any){const n=lagos(),excluded=await excludedIds(),users=new Map((await allAuthUsers()).map((u:any)=>[u.id,u]));const{data:p,error}=await supabase.from("profiles").select("id,first_name,date_of_birth,is_active,birthday_reminder_sent_year").not("date_of_birth","is",null);if(error)throw error;let sent=0,failed=0,skipped=0;for(const x of p||[]){if(!x.id||excluded.has(x.id)||x.is_active===false||Number(x.birthday_reminder_sent_year)===n.year)continue;const d=String(x.date_of_birth).slice(5,10);if(d!==`${String(n.month).padStart(2,"0")}-${String(n.day).padStart(2,"0")}`)continue;const u=users.get(x.id);if(!u?.email||!u.email_confirmed_at||u.deleted_at||(u.banned_until&&new Date(u.banned_until)>new Date()))continue;const name=x.first_name||u.user_metadata?.first_name||"Valued Client";const r=await send(c,u,name,{name,email:u.email,date:today(),login_url:LOGIN,website:WEBSITE});if(r.ok&&!r.skipped){sent++;const{error:markError}=await supabase.from("profiles").update({birthday_reminder_sent_year:n.year,updated_at:new Date().toISOString()}).eq("id",x.id);if(markError)throw markError}else if(r.skipped){skipped++}else failed++}await record(c,sent,failed?"completed_with_errors":"completed");return{campaign:c.campaign_key,sent,failed,skipped}}
async function profileCompletion(c:any){const excluded=await excludedIds(),users=await emails();const threshold=Number(c.threshold_value)||80;const{data:p,error}=await supabase.from("profiles").select("id,first_name,profile_completion_percentage,is_active").lt("profile_completion_percentage",threshold).eq("is_active",true);if(error)throw error;let sent=0,failed=0;for(const x of p||[]){if(excluded.has(x.id))continue;const u=users.get(x.id);if(!u?.email||!u.email_confirmed_at||u.deleted_at)continue;const r=await send(c,u,x.first_name||"Valued Client",{name:x.first_name||"Valued Client",email:u.email,date:today(),login_url:LOGIN,website:WEBSITE,completion_percentage:String(x.profile_completion_percentage??0)});if(r.ok)sent++;else failed++}await record(c,sent,failed?"completed_with_errors":"completed");return{campaign:c.campaign_key,sent,failed,threshold}}
async function paymentReminder(c:any){const excluded=await excludedIds(),users=await emails();const cooldown=Number(c.cooldown_days)||7;const since=new Date(Date.now()-cooldown*86400000).toISOString();const{data:logs,error:le}=await supabase.from("email_logs").select("recipient_email,created_at,subject").gte("created_at",since).ilike("subject","%payment%");if(le)throw le;const recent=new Set((logs||[]).map((x:any)=>x.recipient_email));const{data:p,error}=await supabase.from("payments").select("user_id,property_id,total_amount,amount_paid,balance,status,reference").gt("balance",0);if(error)throw error;const{data:mp,error:me}=await supabase.from("my_properties").select("user_id,property_name,plot_id,balance").gt("balance",0);if(me)throw me;const prop=new Map((mp||[]).map((x:any)=>[x.user_id,x]));let sent=0,failed=0;for(const x of p||[]){if(!x.user_id||excluded.has(x.user_id)||Number(x.balance)<=0)continue;const u=users.get(x.user_id);if(!u?.email||!u.email_confirmed_at||u.deleted_at||recent.has(u.email))continue;const q=prop.get(x.user_id);const r=await send(c,u,u.user_metadata?.first_name||"Valued Client",{name:u.user_metadata?.first_name||"Valued Client",email:u.email,date:today(),login_url:LOGIN,website:WEBSITE,balance:`₦${Number(x.balance).toLocaleString("en-NG")}`,amount_due:`₦${Number(x.balance).toLocaleString("en-NG")}`,property_name:q?.property_name||"Your Bridgefort property",plot_id:q?.plot_id||x.property_id||""});if(r.ok)sent++;else failed++}await record(c,sent,failed?"completed_with_errors":"completed");return{campaign:c.campaign_key,sent,failed}}
async function developmentFeeNotice(c:any){
  const rules=c.audience_rules||{};
  const audienceMode=rules.audience_mode==="development_fee_customers"?"development_fee_customers":"all_customer_accounts";
  const feeStatus=["fully_paid","outstanding","pending_evidence"].includes(rules.fee_status)?rules.fee_status:"all";
  const selectedEstates=new Set((Array.isArray(rules.estate_names)?rules.estate_names:[]).map((x:any)=>String(x).trim().toLowerCase()).filter(Boolean));
  const {data:adminRoles,error:adminRoleError}=await supabase.from("user_roles").select("user_id").in("role",["admin","super_admin","team_leader","global_admin","it_admin","manager","admin_dir"]);
  if(adminRoleError)throw adminRoleError;
  const excluded=new Set((adminRoles||[]).map((x:any)=>x.user_id));
  const [authUsers,profiles,obligations,payments,estates,allocations]=await Promise.all([
    allAuthUsers(),
    allRows("profiles","id,first_name,last_name,is_active"),
    allRows("estate_fee_obligations","id,user_id,estate_id,fee_name,amount_due,status"),
    allRows("estate_fee_payments","obligation_id,amount,status"),
    allRows("estate","id,name"),
    allRows("client_allocations","user_id,estate_name_snapshot")
  ]);
  const users=new Map(authUsers.map((u:any)=>[u.id,u]));
  const profileById=new Map(profiles.map((p:any)=>[p.id,p]));
  const estateById=new Map(estates.map((e:any)=>[e.id,e.name]));
  const paidByObligation=new Map<string,number>();
  const pendingByObligation=new Set<string>();
  for(const p of payments){
    if(String(p.status||"").toLowerCase()==="approved")paidByObligation.set(p.obligation_id,(paidByObligation.get(p.obligation_id)||0)+Number(p.amount||0));
    if(["pending","submitted","under_review"].includes(String(p.status||"").toLowerCase()))pendingByObligation.add(p.obligation_id);
  }
  const feeByUser=new Map<string,{estateNames:Set<string>;outstanding:number;hasFee:boolean;hasPending:boolean;allPaid:boolean}>();
  for(const o of obligations){
    if(String(o.fee_name||"").trim().toLowerCase()!=="development fee"||["cancelled","void","rejected"].includes(String(o.status||"").toLowerCase()))continue;
    if(!o.user_id)continue;
    const due=Math.max(0,Number(o.amount_due||0));
    const approved=paidByObligation.get(o.id)||0;
    const balance=Math.max(0,due-approved);
    const row=feeByUser.get(o.user_id)||{estateNames:new Set<string>(),outstanding:0,hasFee:false,hasPending:false,allPaid:true};
    row.hasFee=true;
    row.outstanding+=balance;
    row.hasPending=row.hasPending||pendingByObligation.has(o.id);
    row.allPaid=row.allPaid&&balance<=0.005;
    const estateName=estateById.get(o.estate_id);
    if(estateName)row.estateNames.add(String(estateName));
    feeByUser.set(o.user_id,row);
  }
  const allocationEstates=new Map<string,Set<string>>();
  for(const a of allocations){
    if(!a.user_id||!a.estate_name_snapshot)continue;
    const set=allocationEstates.get(a.user_id)||new Set<string>();
    set.add(String(a.estate_name_snapshot));
    allocationEstates.set(a.user_id,set);
  }
  const cooldown=Math.max(1,Number(c.cooldown_days)||30);
  const since=new Date(Date.now()-cooldown*86400000).toISOString();
  const {data:recent,error:recentError}=await supabase.from("email_delivery_events").select("recipient_email,created_at").eq("template_key","development_fee_notice").in("status",["queued","sending","sent","delayed","delivered","bounced","complained","opened","clicked","suppressed"]).gte("created_at",since);
  if(recentError)throw recentError;
  const recentlySent=new Set((recent||[]).map((x:any)=>String(x.recipient_email||"").toLowerCase()));
  let sent=0,failed=0,skipped=0,eligible=0;
  for(const profile of profiles){
    const userId=profile.id;
    if(!userId||excluded.has(userId))continue;
    const u=users.get(userId);
    if(!u?.email||u.deleted_at)continue;
    const email=String(u.email).trim().toLowerCase();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))continue;
    const fee=feeByUser.get(userId)||{estateNames:new Set<string>(),outstanding:0,hasFee:false,hasPending:false,allPaid:false};
    if(audienceMode==="development_fee_customers"&&!fee.hasFee)continue;
    if(feeStatus==="fully_paid"&&(!fee.hasFee||!fee.allPaid))continue;
    if(feeStatus==="outstanding"&&(!fee.hasFee||fee.outstanding<=0.005))continue;
    if(feeStatus==="pending_evidence"&&(!fee.hasFee||!fee.hasPending))continue;
    const estateNames=new Set<string>([...fee.estateNames,...(allocationEstates.get(userId)||[])]);
    if(selectedEstates.size&&!Array.from(estateNames).some((name)=>selectedEstates.has(String(name).trim().toLowerCase())))continue;
    eligible++;
    if(recentlySent.has(email)){skipped++;continue;}
    const name=[profile.first_name,profile.last_name].filter(Boolean).join(" ").trim()||u.user_metadata?.full_name||u.user_metadata?.name||"Valued Client";
    const estateName=Array.from(estateNames).sort().join(", ")||"your Bridgefort properties";
    const r=await send(c,u,name,{name,email:u.email,date:new Intl.DateTimeFormat("en-NG",{day:"numeric",month:"long",year:"numeric",timeZone:"Africa/Lagos"}).format(new Date()),estate_name:estateName});
    if(r.ok&&!r.skipped)sent++;
    else if(r.skipped)skipped++;
    else failed++;
  }
  await record(c,sent,failed?"completed_with_errors":"completed");
  return{campaign:c.campaign_key,sent,failed,skipped,eligible,audience_mode:audienceMode,fee_status:feeStatus,estate_filter:Array.from(selectedEstates),cooldown_days:cooldown};
}
async function renewal(c:any){const excluded=await excludedIds(),users=await emails(),days=Number(c.threshold_value)||30;const limit=new Date(Date.now()+days*86400000).toISOString();const{data:p,error}=await supabase.from("profiles").select("id,first_name,registration_expires_at,renewal_reminder_sent_at,is_active").not("registration_expires_at","is",null).eq("is_active",true).lte("registration_expires_at",limit).gte("registration_expires_at",new Date().toISOString());if(error)throw error;let sent=0,failed=0;for(const x of p||[]){if(excluded.has(x.id))continue;const u=users.get(x.id);if(!u?.email||!u.email_confirmed_at||u.deleted_at)continue;if(x.renewal_reminder_sent_at&&new Date(x.renewal_reminder_sent_at)>new Date(Date.now()-Math.max(1,Number(c.cooldown_days)||7)*86400000))continue;const r=await send(c,u,x.first_name||"Valued Client",{name:x.first_name||"Valued Client",email:u.email,date:today(),login_url:LOGIN,website:WEBSITE,expiry_date:formatDate(x.registration_expires_at)});if(r.ok){sent++;await supabase.from("profiles").update({renewal_reminder_sent_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",x.id)}else failed++}await record(c,sent,failed?"completed_with_errors":"completed");return{campaign:c.campaign_key,sent,failed,days}}
async function allocationUpdate(c:any){
  const excluded=await excludedIds(),users=await emails();
  const{data:p,error:pe}=await supabase.from("profiles").select("id,first_name,is_active");
  if(pe)throw pe;
  const{data:a,error:ae}=await supabase.from("client_allocations").select("id,user_id,estate_name_snapshot,location_snapshot,plot_id,plot_label,allocation_status,allocation_date,possession_date,allocation_letter_url,notes,last_notified_status,last_notified_at").in("allocation_status",["allocated","possession_ready","possessed","cancelled"]).order("updated_at",{ascending:true});
  if(ae)throw ae;
  let sent=0,failed=0,skipped=0;
  for(const x of a||[]){
    if(!x.user_id||excluded.has(x.user_id)||x.last_notified_status===x.allocation_status){skipped++;continue}
    const u=users.get(x.user_id);
    if(!u?.email||!u.email_confirmed_at||u.deleted_at){skipped++;continue}
    const profile=p?.find((z:any)=>z.id===x.user_id);
    if(!profile){skipped++;continue}
    const name=profile.first_name||u.user_metadata?.first_name||"Valued Client";
    const statusLabel=String(x.allocation_status||"").replace(/_/g," ").replace(/\b\w/g,(m:string)=>m.toUpperCase());
    const r=await send(c,u,name,{name,email:u.email,date:today(),login_url:LOGIN,website:WEBSITE,estate_name:x.estate_name_snapshot||"Your Bridgefort property",plot_id:x.plot_id||x.plot_label||"Not specified",status:statusLabel,allocation_date:x.allocation_date?formatDate(x.allocation_date):"Not recorded",possession_date:x.possession_date?formatDate(x.possession_date):"Not yet scheduled",notes:x.notes||"Please contact our Client Service Team.",allocation_letter_url:x.allocation_letter_url||""});
    if(r.ok){sent++;await supabase.from("client_allocations").update({last_notified_status:x.allocation_status,last_notified_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",x.id)}else failed++;
  }
  await record(c,sent,failed?"completed_with_errors":"completed");
  return{campaign:c.campaign_key,sent,failed,skipped};
}
async function inactive(c:any){const cutoff=new Date();cutoff.setMonth(cutoff.getMonth()-(Number(c.threshold_value)||12));const excluded=await excludedIds(),users=await emails();const{data:p,error}=await supabase.from("profiles").select("id,first_name,is_active").eq("is_active",true);if(error)throw error;const sentRows=(await supabase.from("inactive_account_reminders").select("user_id,last_sent_at")).data||[];const sm=new Map(sentRows.map((x:any)=>[x.user_id,x]));let sent=0,failed=0;for(const u of users.values()){if(!u.id||!u.email||!u.email_confirmed_at||u.deleted_at||excluded.has(u.id)||!u.last_sign_in_at||new Date(u.last_sign_in_at)>cutoff||u.banned_until&&new Date(u.banned_until)>new Date())continue;const profile=p?.find((x:any)=>x.id===u.id);if(!profile||profile.is_active===false)continue;const old=sm.get(u.id);if(old?.last_sent_at&&new Date(old.last_sent_at)>new Date(Date.now()-(Number(c.cooldown_days)||365)*86400000))continue;const name=profile.first_name||u.user_metadata?.first_name||"Valued Client";const r=await send(c,u,name,{name,email:u.email,date:today(),last_login_date:formatDate(u.last_sign_in_at),login_url:LOGIN,website:WEBSITE});if(r.ok){sent++;await supabase.from("inactive_account_reminders").upsert({user_id:u.id,email:u.email,last_login_at:u.last_sign_in_at,last_sent_at:new Date().toISOString(),status:"sent",resend_id:r.id,error_message:null,updated_at:new Date().toISOString()},{onConflict:"user_id"})}else failed++}await record(c,sent,failed?"completed_with_errors":"completed");return{campaign:c.campaign_key,sent,failed}}

async function allAuthUsers(){
  const users:any[]=[];
  for(let page=1;page<=100;page++){
    const{data,error}=await supabase.auth.admin.listUsers({page,perPage:1000});
    if(error)throw error;
    const batch=data?.users||[];
    users.push(...batch);
    if(batch.length<1000)break;
  }
  return users;
}
async function allRows(table:string,columns:string){
  const rows:any[]=[];
  for(let from=0;from<100000;from+=1000){
    const{data,error}=await supabase.from(table).select(columns).range(from,from+999);
    if(error)throw error;
    rows.push(...(data||[]));
    if(!data||data.length<1000)break;
  }
  return rows;
}
function plainText(html:string){return html.replace(/<[^>]*>/g," ").replace(/&nbsp;/g," ").replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/  +/g," ").trim()}
async function annualNewYear(c:any,n:any){
  if(n.month!==1||n.day!==1||(n.hour*60+n.minute)<360)return{campaign:c.campaign_key,status:"not_due"};
  const year=n.year;
  const{data:claimed,error:claimError}=await supabase.rpc("claim_new_year_email_run",{p_year:year});
  if(claimError)throw claimError;
  if(!claimed)return{campaign:c.campaign_key,status:"already_claimed_queued_or_completed"};
  try{
    const recipients=await marketingRecipients(true);

    const prefix="annual_new_year_greeting:"+year+":";
    const existingEvents:any[]=[];
    for(let offset=0;offset<100000;offset+=1000){
      const{data,error}=await supabase.from("email_delivery_events").select("event_key,status,attempt_count,retryable").like("event_key",prefix+"%").range(offset,offset+999);
      if(error)throw error;
      existingEvents.push(...(data||[]));
      if(!data||data.length<1000)break;
    }
    const existingByKey=new Map(existingEvents.map((event:any)=>[event.event_key,event]));
    const subject=replace(c.subject,{year:String(year)});
    const queueRows:any[]=[];
    const tokenRows:any[]=[];
    let skipped=0,alreadyQueued=0;
    for(const recipient of recipients){
      const eventKey=prefix+recipient.email;
      const existing:any=existingByKey.get(eventKey);
      if(existing?.status==="sent"||(existing?.status==="failed"&&existing.retryable===false)){skipped++;continue}
      if(existing?.status==="queued"||existing?.status==="sending"){alreadyQueued++;continue}
      const vars={name:recipient.name,year:String(year),previous_year:String(year-1)};
      const personalized=replace(c.body,vars);
      const shortMessage=`<div style="text-align:center"><img src="https://d2ol7oe51mr4n9.cloudfront.net/user_3OG1xyBS3QYVc1kmKotJhSNVVEy/bdcaba34-7514-4334-bdc9-20297acffc1a.jpg" alt="Bridgefort Homes Happy New Year 2027" width="680" style="display:block;width:100%;max-width:680px;height:auto;margin:0 auto 22px;border:0" /><p style="margin:0 0 12px">Dear <strong>${esc(recipient.name)}</strong>,</p><p style="margin:0 0 12px">Happy New Year ${year!}! Thank you for your trust and support. May 2027 bring you joy, good health, abundant blessings and greater opportunities.</p><p style="margin:0 0 12px">We look forward to serving you better and growing together.</p><p style="margin:0;color:#5b2a86;font-weight:700">Warm regards,<br/>Dr Dalvin Silva<br/>GMD/CEO, Bridgefort Homes Development Ltd.</p><p style="margin:12px 0 0;color:#a47a20;font-weight:700;font-style:italic">Bringing your dreams home.</p></div>`;
      const {token,tokenHash}=await createMarketingUnsubscribeToken();
      const unsubscribeUrl=buildMarketingUnsubscribeUrl(Deno.env.get("SUPABASE_URL")!,token);
      tokenRows.push({token_hash:tokenHash,email:recipient.email,created_at:new Date().toISOString()});
      const html=appendMarketingUnsubscribe(
        bridgefortEmail(shortMessage,{preheader:"Happy New Year 2027 from Bridgefort Homes",tagline:"HAPPY NEW YEAR 2027",footerSlogan:"Bringing your dreams home.",showCta:false}),
        unsubscribeUrl
      );
      const textBody=plainText(shortMessage)+"\n\n"+marketingUnsubscribeText(unsubscribeUrl);
      const deliveryHeaders=marketingUnsubscribeHeaders(unsubscribeUrl);
      const now=new Date().toISOString();
      queueRows.push({
        event_key:eventKey,recipient_email:recipient.email,recipient_user_id:recipient.userId,recipient_name:recipient.name,
        subject,provider:"resend",sender_email:"info@bridgeforthomes.com",sender_name:"Bridgefort Homes Development Ltd.",
        template_key:"annual_new_year_greeting",source_function:"send-inactive-account-reminders",source_reference:eventKey,
        status:"queued",attempt_count:Number(existing?.attempt_count||0),metadata:{year,timezone:"Africa/Lagos"},retryable:true,
        payload:{from:FROM,to:[recipient.email],subject,html,text:textBody,headers:deliveryHeaders},queued_at:now,updated_at:now
      });
    }
    for(let offset=0;offset<tokenRows.length;offset+=500){
      const{error}=await supabase.from("marketing_email_unsubscribe_tokens").insert(tokenRows.slice(offset,offset+500));
      if(error)throw error;
    }
    for(let offset=0;offset<queueRows.length;offset+=500){
      const{error}=await supabase.from("email_delivery_events").upsert(queueRows.slice(offset,offset+500),{onConflict:"event_key"});
      if(error)throw error;
    }
    const queued=alreadyQueued+queueRows.length;
    const noDeliveries=queued===0;
    await supabase.from("new_year_email_runs").update({status:noDeliveries?"completed":"queued",completed_at:noDeliveries?new Date().toISOString():null,lock_until:null,sent_count:0,failed_count:0,recipient_count:recipients.length,updated_at:new Date().toISOString()}).eq("run_year",year);
    await record(c,queued,noDeliveries?"completed_no_eligible_recipients":"queued_for_delivery");
    return{campaign:c.campaign_key,year,queued,skipped,recipients:recipients.length,status:noDeliveries?"completed_no_eligible_recipients":"queued_for_delivery"};
  }catch(error){
    await supabase.from("new_year_email_runs").update({status:"pending",lock_until:null,updated_at:new Date().toISOString()}).eq("run_year",year);
    throw error;
  }
}

async function marketingRecipients(includeAllLeadStatuses=false){
  const [authUsers,profiles,leads,subscribers,subscriptions,suppressions]=await Promise.all([
    allAuthUsers(),
    allRows("profiles","id,first_name,last_name,is_active"),
    allRows("crm_leads","id,name,email,status"),
    allRows("newsletter_subscribers","id,email,is_active"),
    allRows("newsletter_subscriptions","id,email,is_active"),
    allRows("marketing_email_suppressions","email")
  ]);
  const profileById=new Map(profiles.map((p:any)=>[p.id,p]));
  const recipients=new Map<string,{email:string,name:string,userId:string|null}>();
  for(const user of authUsers){
    if(!user.email||!user.email_confirmed_at||user.deleted_at||(user.banned_until&&new Date(user.banned_until)>new Date()))continue;
    const profile=profileById.get(user.id);
    if(profile?.is_active===false)continue;
    const email=String(user.email).trim().toLowerCase();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))continue;
    const name=[profile?.first_name,profile?.last_name].filter(Boolean).join(" ").trim()||user.user_metadata?.full_name||user.user_metadata?.name||"Valued Bridgefort Member";
    recipients.set(email,{email,name,userId:user.id});
  }
  for(const lead of leads){
    const email=String(lead.email||"").trim().toLowerCase();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||recipients.has(email)||(!includeAllLeadStatuses&&["won","lost","invalid","duplicate"].includes(String(lead.status||"").toLowerCase())))continue;
    recipients.set(email,{email,name:lead.name||"Valued Client",userId:null});
  }
  for(const subscriber of subscribers){
    if(subscriber.is_active===false)continue;
    const email=String(subscriber.email||"").trim().toLowerCase();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||recipients.has(email))continue;
    recipients.set(email,{email,name:"Valued Bridgefort Subscriber",userId:null});
  }
  for(const subscription of subscriptions){
    if(subscription.is_active===false)continue;
    const email=String(subscription.email||"").trim().toLowerCase();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||recipients.has(email))continue;
    recipients.set(email,{email,name:"Valued Bridgefort Subscriber",userId:null});
  }
  const suppressed=new Set(suppressions.map((x:any)=>String(x.email).toLowerCase()));
  for(const sub of [...subscribers,...subscriptions])if(sub.is_active===false&&sub.email)suppressed.add(String(sub.email).trim().toLowerCase());
  const accountRecipients=[...recipients.values()].filter((r)=>r.userId&&!suppressed.has(r.email));
  const preferenceAllowed=new Map<string,boolean>();
  for(let offset=0;offset<accountRecipients.length;offset+=50){
    const batch=accountRecipients.slice(offset,offset+50);
    const preferences=await Promise.all(batch.map(async(recipient)=>{
      const {data,error}=await supabase.rpc("email_preference_enabled",{p_user_id:recipient.userId,p_category:"marketing"});
      if(error)throw error;
      return [recipient.email,data!==false] as const;
    }));
    preferences.forEach(([email,allowed])=>preferenceAllowed.set(email,allowed));
  }
  return [...recipients.values()].filter((r)=>!suppressed.has(r.email)&&(!r.userId||preferenceAllowed.get(r.email)!==false));
}
async function queueMarketingRun(c:any,runKey:string,subject:string,buildHtml:(recipient:any,unsubscribeUrl:string)=>string,metadata:any,productIds:string[]=[],runAlreadyClaimed=false){
  if(!runAlreadyClaimed){
    const {data:claimed,error:claimError}=await supabase.rpc("claim_marketing_campaign_run",{p_run_key:runKey,p_campaign_key:c.campaign_key});
    if(claimError)throw claimError;
    if(!claimed)return {campaign:c.campaign_key,status:"already_claimed",run_key:runKey};
  }
  try{
    const recipients=await marketingRecipients();
    const queueRows:any[]=[];
    const tokenRows:any[]=[];
    const now=new Date().toISOString();
    for(const recipient of recipients){
      const {token,tokenHash}=await createMarketingUnsubscribeToken();
      const unsubscribeUrl=buildMarketingUnsubscribeUrl(Deno.env.get("SUPABASE_URL")!,token);
      tokenRows.push({token_hash:tokenHash,email:recipient.email,created_at:now});
      const personalizedSubject=replace(subject,{name:recipient.name,month_name:metadata.month_name||"",date:metadata.date||""});
      const html=appendMarketingUnsubscribe(buildHtml(recipient,unsubscribeUrl),unsubscribeUrl);
      const text=plainText(html)+"\n\n"+marketingUnsubscribeText(unsubscribeUrl);
      const deliveryHeaders=marketingUnsubscribeHeaders(unsubscribeUrl);
      const eventKey=runKey+":"+recipient.email;
      queueRows.push({
        event_key:eventKey,recipient_email:recipient.email,recipient_user_id:recipient.userId,recipient_name:recipient.name,
        subject:personalizedSubject,provider:"resend",sender_email:"info@bridgeforthomes.com",
        sender_name:"Bridgefort Homes Development Ltd.",template_key:c.campaign_key,
        source_function:"send-inactive-account-reminders",source_reference:runKey,
        status:"queued",attempt_count:0,retryable:true,metadata:{...metadata,unsubscribe:true,product_ids:productIds},
        payload:{from:FROM,to:[recipient.email],subject:personalizedSubject,html,text,headers:deliveryHeaders},queued_at:now,updated_at:now
      });
    }
    for(let offset=0;offset<tokenRows.length;offset+=500){
      const {error}=await supabase.from("marketing_email_unsubscribe_tokens").insert(tokenRows.slice(offset,offset+500));
      if(error)throw error;
    }
    for(let offset=0;offset<queueRows.length;offset+=250){
      const {error}=await supabase.from("email_delivery_events").upsert(queueRows.slice(offset,offset+250),{onConflict:"event_key",ignoreDuplicates:true});
      if(error)throw error;
    }
    const {error:finishError}=await supabase.rpc("finish_marketing_campaign_run",{
      p_run_key:runKey,p_status:queueRows.length?"queued":"completed",p_recipient_count:queueRows.length,
      p_product_ids:productIds,p_error:null
    });
    if(finishError)throw finishError;
    await record(c,queueRows.length,queueRows.length?"queued_for_delivery":"completed_no_eligible_recipients");
    return {campaign:c.campaign_key,status:queueRows.length?"queued_for_delivery":"completed_no_eligible_recipients",run_key:runKey,queued:queueRows.length,products:productIds.length};
  }catch(error){
    await supabase.rpc("finish_marketing_campaign_run",{p_run_key:runKey,p_status:"failed",p_recipient_count:0,p_product_ids:productIds,p_error:String(error)});
    throw error;
  }
}
async function newMonthGreeting(c:any,n:any){
  if(n.day!==1||n.month<2||n.month>12||(n.hour*60+n.minute)<360)return {campaign:c.campaign_key,status:"not_due"};
  const monthName=new Intl.DateTimeFormat("en-NG",{month:"long",timeZone:"Africa/Lagos"}).format(new Date(Date.UTC(n.year,n.month-1,1)));
  const runKey="new_month_greeting:"+n.year+"-"+String(n.month).padStart(2,"0");
  const subject=replace(c.subject,{month_name:monthName,year:String(n.year)});
  return await queueMarketingRun(c,runKey,subject,(recipient,unsubscribeUrl)=>{
    const body='<p>Dear <strong>'+esc(recipient.name)+'</strong>,</p>'+
      '<h2 style="color:#5b2a86;margin:12px 0">Happy New Month of '+esc(monthName)+'!</h2>'+
      '<p>May this new month bring fresh opportunities, progress, good health and positive results. Thank you for being part of the Bridgefort family. We look forward to serving you across Homes, Travels and Agrovest.</p>'+
      '<p style="font-weight:700;color:#5b2a86">Bringing your dreams home.</p>'+
      '';
    return branded(body,"A new month of opportunities from Bridgefort Homes.");
  },{year:n.year,month:n.month,month_name:monthName,timezone:"Africa/Lagos"});
}
async function fortnightlyMarketingProducts(c:any,n:any){
  const rules=c.audience_rules||{};
  const [year,month,day]=String(rules.anchor_date||"2027-01-01").split("-").map(Number);
  const anchor=Date.UTC(year,month-1,day);
  const todayUtc=Date.UTC(n.year,n.month-1,n.day);
  const daysSince=Math.floor((todayUtc-anchor)/86400000);
  const lastRunDay=c.last_run_at?new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Lagos"}).format(new Date(c.last_run_at)):null;
  const lastParts=lastRunDay?lastRunDay.split("-").map(Number):null;
  const lastBase=lastParts?Date.UTC(lastParts[0],lastParts[1]-1,lastParts[2]):anchor;
  const daysSinceLast=Math.floor((todayUtc-lastBase)/86400000);
  if(daysSince<14||daysSinceLast<14||(n.hour*60+n.minute)<540)return {campaign:c.campaign_key,status:"not_due",days_since_anchor:daysSince,days_since_last_run:daysSinceLast};
  const runKey="fortnightly_marketing_products:"+n.year+"-"+String(n.month).padStart(2,"0")+"-"+String(n.day).padStart(2,"0");
  const {data:claimed,error:claimError}=await supabase.rpc("claim_marketing_campaign_run",{p_run_key:runKey,p_campaign_key:c.campaign_key});
  if(claimError)throw claimError;
  if(!claimed)return {campaign:c.campaign_key,status:"already_claimed",run_key:runKey};
  let productIds:string[]=[];
  try{
    const {data:ids,error:productsError}=await supabase.rpc("claim_marketing_catalogue_items",{p_campaign_key:c.campaign_key,p_limit:3});
    if(productsError)throw productsError;
    productIds=Array.isArray(ids)?ids:[];
    if(productIds.length!==3){
      await supabase.rpc("finish_marketing_campaign_run",{p_run_key:runKey,p_status:"failed",p_recipient_count:0,p_product_ids:productIds,p_error:"Fewer than three eligible catalogue products"});
      return {campaign:c.campaign_key,status:"waiting_for_three_eligible_products",eligible_selected:productIds.length};
    }
    const {data:products,error:productReadError}=await supabase.from("marketing_catalogue")
      .select("id,division,product_type,title,description,image_url,destination_url,price_amount,price_currency")
      .in("id",productIds).eq("is_active",true);
    if(productReadError)throw productReadError;
    if(!products||products.length!==3)throw new Error("Catalogue changed while preparing the three-product campaign");
    const dateLabel=new Intl.DateTimeFormat("en-NG",{day:"numeric",month:"long",year:"numeric",timeZone:"Africa/Lagos"}).format(new Date());
    const subject=replace(c.subject,{date:dateLabel});
    const htmlFor=(recipient:any,unsubscribeUrl:string)=>{
      const cards=products.map((product:any)=>{
        const image=String(product.image_url||"");
        const imageHtml=/^https:\/\/[^\s"'<>]+$/i.test(image)?'<img src="'+esc(image)+'" alt="'+esc(product.title)+'" style="display:block;width:100%;max-width:560px;height:auto;border-radius:10px;margin:0 0 12px"/>':"";
        const rawUrl=String(product.destination_url||"");
        const href=/^https:\/\/[^\s"'<>]+$/i.test(rawUrl)?rawUrl:(rawUrl.startsWith("/")?WEBSITE+rawUrl:WEBSITE+"/contact");
        const price=product.price_amount===null||product.price_amount===undefined?"":'<p style="margin:8px 0;color:#5b2a86;font-weight:700">'+esc(new Intl.NumberFormat("en-NG",{style:"currency",currency:product.price_currency||"NGN",maximumFractionDigits:2}).format(Number(product.price_amount)))+'</p>';
        return '<div style="padding:16px;margin:0 0 16px;border:1px solid #eadcf6;border-radius:12px;background:#fbf9fd">'+imageHtml+
          '<p style="margin:0 0 6px;color:#a47a20;font-size:11px;font-weight:700;text-transform:uppercase">'+esc(product.division)+' · '+esc(product.product_type)+'</p>'+
          '<h2 style="margin:0;color:#5b2a86;font-size:19px">'+esc(product.title)+'</h2>'+
          '<p style="margin:8px 0;line-height:1.6">'+esc(product.description||"Discover this Bridgefort opportunity and learn more from our team.")+'</p>'+price+
          '<p style="margin:12px 0 0"><a href="'+esc(href)+'" style="display:inline-block;padding:10px 16px;border-radius:7px;background:#5b2a86;color:#fff;text-decoration:none;font-weight:700">Explore this opportunity</a></p></div>';
      }).join("");
      const body='<p>Dear <strong>'+esc(recipient.name)+'</strong>,</p><p>Here are three selected opportunities from Bridgefort Homes, Travels and Agrovest for you to explore.</p>'+cards+
        '<p>Contact our team if you would like more information about any of these opportunities.</p>'+
        '';
      return branded(body,"Three selected Bridgefort opportunities.");
    };
    const result=await queueMarketingRun(c,runKey,subject,htmlFor,{date:dateLabel,timezone:"Africa/Lagos",product_count:3},productIds,true);
    return result;
  }catch(error){
    await supabase.rpc("finish_marketing_campaign_run",{p_run_key:runKey,p_status:"failed",p_recipient_count:0,p_product_ids:productIds,p_error:String(error)});
    throw error;
  }
}

Deno.serve(async req=>{if(req.method!=="POST")return json({error:"Method not allowed"},405);try{if(!(await authorized(req)))return json({error:"Unauthorized"},401);const n=lagos();const{data:cs,error}=await supabase.from("crm_automation_campaigns").select("*").eq("enabled",true);if(error)throw error;const results:any[]=[];for(const c of cs||[]){if(c.campaign_key==="annual_new_year_greeting"){if(n.month===1&&n.day===1&&(n.hour*60+n.minute)>=360)results.push(await annualNewYear(c,n));continue;}if(c.campaign_key==="new_month_greeting"){results.push(await newMonthGreeting(c,n));continue;}if(c.campaign_key==="fortnightly_marketing_products"){results.push(await fortnightlyMarketingProducts(c,n));continue;}const isAllocation=c.campaign_key==="allocation_update";if(!isAllocation&&(!scheduled(c,n)||ranToday(c)))continue;if(c.campaign_key==="birthday")results.push(await birthday(c));else if(c.campaign_key==="profile_completion")results.push(await profileCompletion(c));else if(c.campaign_key==="payment_reminder")results.push(await paymentReminder(c));else if(c.campaign_key==="development_fee_notice")results.push(await developmentFeeNotice(c));else if(c.campaign_key==="subscription_renewal")results.push(await renewal(c));else if(c.campaign_key==="inactive_account_12m")results.push(await inactive(c));else if(c.campaign_key==="allocation_update")results.push(await allocationUpdate(c));else results.push({campaign:c.campaign_key,status:"blocked_not_connected_to_verified_business_data"});}return json({success:true,results,checked_at:new Date().toISOString(),lagos_time:n})}catch(e:any){console.error(e);return json({success:false,error:e?.message||"Unexpected error"},500)}});