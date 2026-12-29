import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.0";
import { Resend } from "https://esm.sh/resend@2.0.0";
import { bridgefortEmail } from "../_shared/email-template.ts";
import { sendTrackedEmail } from "../_shared/email-delivery.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const TEST_USER_ID = "573e7c83-3b43-4fde-bb66-3081d92eb03f";
const TEST_EMAIL = "testmail11@bridgeforthomes.com";
const DOCS: Record<string,string> = {
  contract_of_sale: "Contract of Sale",
  survey_plan: "Survey Plan",
  plot_demarcation: "Plot Demarcation",
  deed_of_assignment: "Deed of Assignment",
};

serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null,{headers:corsHeaders});
  try {
    const authHeader=req.headers.get("Authorization");
    if(!authHeader?.startsWith("Bearer ")) throw Object.assign(new Error("Unauthorized"),{status:401});
    const url=Deno.env.get("SUPABASE_URL")!;
    const anon=Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const token=authHeader.slice(7);
    const userClient=createClient(url,anon,{global:{headers:{Authorization:authHeader}}});
    const {data:authData,error:authError}=await userClient.auth.getUser(token);
    if(authError||!authData.user) throw Object.assign(new Error("Unauthorized"),{status:401});
    const userId=authData.user.id;
    const admin=createClient(url,serviceKey);
    const {data:allowed,error:permissionError}=await userClient.rpc("admin_has_permission",{_permission:"admin:manage_documentation",_user_id:userId});
    if(permissionError||!allowed) throw Object.assign(new Error("You do not have permission to issue test documents."),{status:403});

    const input=await req.json();
    const documentType=String(input.document_type||"");
    const storagePath=String(input.storage_path||"");
    const fileName=String(input.file_name||"test-document.pdf");
    if(!DOCS[documentType]||!storagePath.startsWith("admin-test/")||!fileName.toLowerCase().endsWith(".pdf"))
      throw Object.assign(new Error("A supported test document and uploaded PDF are required."),{status:400});

    const {data:target,error:targetError}=await admin.from("users").select("id,email").eq("id",TEST_USER_ID).maybeSingle();
    if(targetError) throw targetError;
    if(!target||String(target.email||"").toLowerCase()!==TEST_EMAIL)
      throw Object.assign(new Error("The designated test account could not be verified. No email was sent."),{status:409});

    const {data:file,error:fileError}=await admin.storage.from("test-transaction-documents").download(storagePath);
    if(fileError||!file) throw Object.assign(new Error("The uploaded test PDF could not be retrieved."),{status:400});
    if(file.size>10*1024*1024) throw Object.assign(new Error("PDF exceeds the 10 MB limit."),{status:413});
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(new TextDecoder().decode(bytes.slice(0,5))!=="%PDF-") throw Object.assign(new Error("The attachment is not a valid PDF."),{status:400});
    const base64=btoa(Array.from(bytes,b=>String.fromCharCode(b)).join(""));
    const resendKey=Deno.env.get("RESEND_API_KEY");
    if(!resendKey) throw Object.assign(new Error("Email delivery is not configured."),{status:503});
    const resend=new Resend(resendKey);
    const label=DOCS[documentType];
    const subject="TEST DOCUMENT: "+label+" — Bridgefort Homes";
    const html=bridgefortEmail(`<div style="border:3px solid #b91c1c;padding:16px;text-align:center;color:#991b1b;font-weight:800;letter-spacing:1px">TEST DOCUMENT — NOT VALID FOR LEGAL OR TRANSACTION USE</div><h2>Document delivery test</h2><p>Hello Test Account,</p><p>This is a controlled Bridgefort document delivery and customer-portal access test for: <strong>${label}</strong>.</p><p>The attached PDF is watermarked as a test document. It does not represent a purchase, payment, plot allocation, title, or legal obligation.</p><p>For more information visit <a href="https://www.bridgeforthomes.com">www.bridgeforthomes.com</a>.</p>`);
    const sendResult=await sendTrackedEmail({
      supabase:admin,resend,
      eventKey:`test_transaction_document:${TEST_USER_ID}:${crypto.randomUUID()}`,
      recipientEmail:TEST_EMAIL,recipientUserId:TEST_USER_ID,recipientName:"Bridgefort Test Account",
      templateKey:`test_transaction_document_${documentType}`,sourceFunction:"send-test-transaction-document",
      sourceReference:storagePath,
      metadata:{is_test:true,document_type:documentType,storage_path:storagePath,file_name:fileName,sent_by:userId},
      payload:{from:"Bridgefort Homes Development Ltd <info@bridgeforthomes.com>",to:[TEST_EMAIL],subject,html,
        text:"TEST DOCUMENT — NOT VALID FOR LEGAL OR TRANSACTION USE. This is a controlled document delivery test.",
        attachments:[{filename:fileName,content:base64,contentType:"application/pdf"}]},
    });
    if(sendResult.error) throw new Error(sendResult.error.message||"Email provider rejected the message.");
    const sentAt=new Date().toISOString();
    const {error:recordError}=await admin.from("test_transaction_documents").insert({
      user_id:TEST_USER_ID,document_type:documentType,storage_path:storagePath,file_name:fileName,
      status:"sent",sent_by:userId,sent_at:sentAt,provider_message_id:sendResult.data?.id||null,
    });
    if(recordError) throw Object.assign(new Error("The email provider accepted the test email, but the test issuance record was not saved. Portal access remains blocked; reconcile before retrying."),{status:500});
    return new Response(JSON.stringify({success:true,recipient:TEST_EMAIL,document_type:documentType,message_id:sendResult.data?.id||null}),{status:200,headers:{...corsHeaders,"Content-Type":"application/json"}});
  } catch(error:any) {
    console.error("send-test-transaction-document failed:",error);
    return new Response(JSON.stringify({success:false,error:error?.message||"Unable to send test document."}),{status:error?.status||500,headers:{...corsHeaders,"Content-Type":"application/json"}});
  }
});
