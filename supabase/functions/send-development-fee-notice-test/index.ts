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
  const service=createClient(url,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
  const[{data:adminUser,error:userError},{data:campaign,error:campaignError}]=await Promise.all([
    service.auth.admin.getUserById(userId),
    service.from("crm_automation_campaigns").select("subject,body").eq("campaign_key","development_fee_notice").maybeSingle()
  ]);
  if(userError||!adminUser?.user?.email)return json({error:"Your account does not have a valid email address."},400);
  if(campaignError||!campaign)return json({error:"Development Fee notice automation is not configured. Apply the campaign migration first."},404);
  const name=adminUser.user.user_metadata?.full_name||adminUser.user.user_metadata?.name||"Bridgefort Test Recipient";
  const date=new Intl.DateTimeFormat("en-NG",{day:"numeric",month:"long",year:"numeric",timeZone:"Africa/Lagos"}).format(new Date());
  const vars:Record<string,string>={name,date,estate_name:"Precious Gardens Estate (sample preview)"};
  const replace=(value:string)=>Object.entries(vars).reduce((out,[key,val])=>out.replace(new RegExp("\\{\\{"+key+"\\}\\}","g"),escapeHtml(val)),value||"");
  const subject=replace(campaign.subject);
  const body=replace(campaign.body);
  const html=bridgefortEmail('<div style="font-size:15px;line-height:1.75;color:#30283a">'+body+'</div>',{preheader:"Preview of the Bridgefort Homes Development Fee and estate development notice.",tagline:"IMPORTANT CLIENT NOTICE",footerSlogan:"Bringing your dream home.",showCta:false});
  const resendKey=Deno.env.get("RESEND_API_KEY");
  if(!resendKey)return json({error:"RESEND_API_KEY is not configured"},500);
  const resend=new Resend(resendKey);
  const result=await resend.emails.send({from:"Bridgefort Homes Development Ltd. <info@bridgeforthomes.com>",to:[adminUser.user.email],subject:"[TEST] "+subject,html,text:plainText(body)});
  if(result.error)return json({success:false,error:result.error.message||"Test email failed"},502);
  return json({success:true,recipient:adminUser.user.email,provider_message_id:(result.data as any)?.id||null});
});
