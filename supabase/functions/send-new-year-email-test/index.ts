import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.0";
import { Resend } from "https://esm.sh/resend@2.0.0";
import { bridgefortEmail } from "../_shared/email-template.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...corsHeaders,"Content-Type":"application/json"}});
const escapeHtml=(value:unknown)=>String(value??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#039;");
const plainText=(html:string)=>html.replace(/<style[\s\S]*?<\/style>/gi," ").replace(/<[^>]+>/g," ").replace(/&nbsp;/g," ").replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/\s+/g," ").trim();

Deno.serve(async(req)=>{
  if(req.method==="OPTIONS")return new Response(null,{headers:corsHeaders});
  if(req.method!=="POST")return json({error:"Method not allowed"},405);
  const authHeader=req.headers.get("Authorization");
  if(!authHeader?.startsWith("Bearer "))return json({error:"Unauthorized"},401);
  const url=Deno.env.get("SUPABASE_URL")!;
  const anonKey=Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const authed=createClient(url,anonKey,{global:{headers:{Authorization:authHeader}},auth:{persistSession:false,autoRefreshToken:false}});
  const token=authHeader.slice("Bearer ".length);
  const{data:authData,error:authError}=await authed.auth.getUser(token);
  const userId=authData?.user?.id;
  if(authError||!userId)return json({error:"Unauthorized"},401);
  const{data:allowed,error:permissionError}=await authed.rpc("admin_has_permission",{_permission:"admin:view_email_center",_user_id:userId});
  if(permissionError||allowed!==true)return json({error:"You do not have permission to test this email automation."},403);
  const{data:access,error:accessError}=await authed.from("crm_automation_campaigns").select("id").eq("campaign_key","annual_new_year_greeting").maybeSingle();
  if(accessError||!access)return json({error:"Annual New Year email automation is not configured."},404);
  const service=createClient(url,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
  const{data:adminUser,error:userError}=await service.auth.admin.getUserById(userId);
  if(userError||!adminUser?.user?.email)return json({error:"Your account does not have a valid email address."},400);
  const{data:campaign,error:campaignError}=await service.from("crm_automation_campaigns").select("subject,body").eq("campaign_key","annual_new_year_greeting").single();
  if(campaignError||!campaign)return json({error:"Annual New Year email template is not configured."},404);
  const year=new Date().getFullYear()+1;
  const vars:Record<string,string>={name:adminUser.user.user_metadata?.full_name||adminUser.user.user_metadata?.name||"Bridgefort Test Recipient",year:String(year),previous_year:String(year-1)};
  const replace=(value:string)=>Object.entries(vars).reduce((out,[key,val])=>out.replace(new RegExp("\\{\\{"+key+"\\}\\}","g"),escapeHtml(val)),value||"");
  const subject=replace(campaign.subject);
  const body=replace(campaign.body);
  const html=bridgefortEmail(`<div style="text-align:center"><img src="https://d2ol7oe51mr4n9.cloudfront.net/user_3OG1xyBS3QYVc1kmKotJhSNVVEy/bdcaba34-7514-4334-bdc9-20297acffc1a.jpg" alt="Bridgefort Homes Happy New Year 2027" width="680" style="display:block;width:100%;max-width:680px;height:auto;margin:0 auto 22px;border:0" /><p style="margin:0 0 12px">Dear <strong>${escapeHtml(vars.name)}</strong>,</p><p style="margin:0 0 12px">Happy New Year ${year}! Thank you for your trust and support. May 2027 bring you joy, good health, abundant blessings and greater opportunities.</p><p style="margin:0 0 12px">We look forward to serving you better and growing together.</p><p style="margin:0;color:#5b2a86;font-weight:700">Warm regards,<br/>Dr Dalvin Silva<br/>GMD/CEO, Bridgefort Homes Development Ltd.</p><p style="margin:12px 0 0;color:#a47a20;font-weight:700;font-style:italic">Bringing your dreams home.</p></div>`,{preheader:"Happy New Year 2027 from Bridgefort Homes",tagline:"HAPPY NEW YEAR 2027",footerSlogan:"Bringing your dreams home.",showCta:false});
  const text=plainText(shortMessage);
  const resendKey=Deno.env.get("RESEND_API_KEY");
  if(!resendKey)return json({error:"RESEND_API_KEY is not configured"},500);
  const resend=new Resend(resendKey);
  const result=await resend.emails.send({from:"Bridgefort Homes Development Ltd. <info@bridgeforthomes.com>",to:[adminUser.user.email],subject:"[TEST] "+subject,html,text});
  if(result.error)return json({success:false,error:result.error.message||"Test email failed"},502);
  return json({success:true,recipient:adminUser.user.email,provider_message_id:(result.data as any)?.id||null});
});
