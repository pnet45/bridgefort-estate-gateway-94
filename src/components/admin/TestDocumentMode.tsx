import React,{useCallback,useEffect,useState} from "react";
import {jsPDF} from "jspdf";
import {useAuth} from "@/contexts/auth";
import {supabase} from "@/integrations/supabase/client";
import {Card,CardContent,CardHeader,CardTitle} from "@/components/ui/card";
import {Button} from "@/components/ui/button";
import {Badge} from "@/components/ui/badge";
import {Select,SelectContent,SelectItem,SelectTrigger,SelectValue} from "@/components/ui/select";
import {FileText,Download,Mail,RefreshCw,ShieldAlert} from "lucide-react";
import {toast} from "sonner";

type DocType="contract_of_sale"|"survey_plan"|"plot_demarcation"|"deed_of_assignment";
type TestDoc={id:string;document_type:DocType;file_name:string;storage_path:string;status:string;sent_at:string};
const choices:{value:DocType;label:string}[]=[
 {value:"contract_of_sale",label:"Contract of Sale"},
 {value:"survey_plan",label:"Survey Plan"},
 {value:"plot_demarcation",label:"Plot Demarcation"},
 {value:"deed_of_assignment",label:"Deed of Assignment"},
];
const watermark="TEST DOCUMENT — NOT VALID FOR LEGAL OR TRANSACTION USE";

const TestDocumentMode:React.FC<{mode:"admin"|"customer"}>=({mode})=>{
 const {user,permissions}=useAuth();
 const canManage=permissions.includes("admin:manage_documentation")||permissions.includes("admin:all")||permissions.includes("super_admin");
 const [type,setType]=useState<DocType>("contract_of_sale");
 const [rows,setRows]=useState<TestDoc[]>([]);
 const [loading,setLoading]=useState(false);
 const [sending,setSending]=useState(false);
 const load=useCallback(async()=>{
  if(mode!=="customer"||!user)return;
  setLoading(true);
  const {data,error}=await (supabase as any).from("test_transaction_documents").select("id,document_type,file_name,storage_path,status,sent_at").eq("user_id",user.id).eq("status","sent").order("sent_at",{ascending:false});
  if(error)toast.error("Could not load test documents: "+error.message);
  setRows((data||[]) as TestDoc[]);setLoading(false);
 },[mode,user]);
 useEffect(()=>{void load();},[load]);
 const download=async(row:TestDoc)=>{
  const {data,error}=await supabase.storage.from("test-transaction-documents").createSignedUrl(row.storage_path,60);
  if(error||!data?.signedUrl)return toast.error("The test document is not available for download.");
  window.open(data.signedUrl,"_blank","noopener,noreferrer");
 };
 const send=async()=>{
  if(!canManage)return toast.error("Document management permission is required.");
  setSending(true);
  try{
   const pdf=new jsPDF({unit:"mm",format:"a4"});
   pdf.setTextColor(36,16,71);pdf.setFont("helvetica","bold");pdf.setFontSize(17);
   pdf.text("BRIDGEFORT HOMES DEVELOPMENT LTD",105,28,{align:"center"});
   pdf.setFontSize(12);pdf.setTextColor(185,28,28);
   pdf.text(watermark,105,48,{align:"center",maxWidth:180});
   pdf.setDrawColor(185,28,28);pdf.setLineWidth(1.2);pdf.rect(12,56,186,174);
   pdf.setTextColor(55,65,81);pdf.setFont("helvetica","bold");pdf.setFontSize(20);
   pdf.text(choices.find(x=>x.value===type)!.label,105,88,{align:"center"});
   pdf.setFont("helvetica","normal");pdf.setFontSize(12);
   pdf.text(["This sample is generated solely to test Bridgefort's", "admin document dispatch, email attachment, private storage,", "and customer-portal download controls.", "", "No purchase order, payment, property, plot allocation,", "ownership right, or legal obligation is represented."],105,108,{align:"center",lineHeightFactor:1.8});
   pdf.setTextColor(185,28,28);pdf.setFont("helvetica","bold");pdf.setFontSize(16);
   pdf.text("TEST ONLY",105,188,{align:"center"});
   pdf.setFontSize(9);pdf.text(watermark,105,244,{align:"center",maxWidth:180});
   pdf.setTextColor(100,116,139);pdf.setFont("helvetica","normal");pdf.setFontSize(9);
   pdf.text("Generated: "+new Date().toLocaleString("en-NG",{timeZone:"Africa/Lagos"}),105,258,{align:"center"});
   const blob=pdf.output("blob");
   const file=new File([blob],`TEST-${type}-${Date.now()}.pdf`,{type:"application/pdf"});
   const path=`admin-test/${Date.now()}-${crypto.randomUUID()}.pdf`;
   const {error:uploadError}=await supabase.storage.from("test-transaction-documents").upload(path,file,{contentType:"application/pdf",upsert:false});
   if(uploadError)throw uploadError;
   const {data,error}=await supabase.functions.invoke("send-test-transaction-document",{body:{document_type:type,storage_path:path,file_name:file.name}});
   if(error||!data?.success)throw new Error(data?.error||error?.message||"Test document send failed.");
   toast.success("Test document accepted for "+data.recipient+". Customer portal access is enabled after the test issuance record was saved.");
  }catch(error:any){toast.error(error?.message||"Unable to send test document.");}
  finally{setSending(false);}
 };
 if(mode==="admin")return <Card className="admin-skeuo-panel border-amber-300/70 shadow-md">
  <CardHeader><div className="flex items-center gap-2"><ShieldAlert className="h-5 w-5 text-amber-600"/><CardTitle className="text-base">Admin Test Document Mode</CardTitle><Badge variant="outline">Isolated test</Badge></div>
   <p className="text-sm text-muted-foreground">Fixed recipient: testmail11@bridgeforthomes.com. This mode creates no order, payment, allocation, or official service-journey entry.</p></CardHeader>
  <CardContent className="space-y-3">
   <div className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm font-semibold text-red-900 dark:bg-red-950/30 dark:text-red-200">{watermark}</div>
   <Select value={type} onValueChange={(v)=>setType(v as DocType)}><SelectTrigger><SelectValue placeholder="Select test document"/></SelectTrigger><SelectContent>{choices.map(x=><SelectItem key={x.value} value={x.value}>{x.label}</SelectItem>)}</SelectContent></Select>
   <Button onClick={()=>void send()} disabled={!canManage||sending} className="w-full gap-2">{sending?<RefreshCw className="h-4 w-4 animate-spin"/>:<Mail className="h-4 w-4"/>}{sending?"Sending test document…":"Generate & send test PDF"}</Button>
   {!canManage&&<p className="text-xs text-amber-700">Document management permission is required.</p>}
  </CardContent></Card>;
 return <Card className="border-border shadow-sm"><CardHeader><CardTitle className="flex items-center gap-2 text-base"><FileText className="h-5 w-5"/>Test documents</CardTitle><p className="text-sm text-muted-foreground">Documents here are test samples only and are not official transaction records.</p></CardHeader>
  <CardContent className="space-y-3">{loading?<p className="text-sm text-muted-foreground">Loading test documents…</p>:rows.length===0?<p className="text-sm text-muted-foreground">No test documents have been issued to this account.</p>:rows.map(row=><div key={row.id} className="flex flex-col gap-2 rounded-xl border border-border p-3 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><p className="font-medium">{choices.find(x=>x.value===row.document_type)?.label||row.document_type}</p><p className="break-all text-xs text-muted-foreground">{row.file_name} · {new Date(row.sent_at).toLocaleString("en-NG")}</p><Badge variant="outline" className="mt-1">TEST ONLY</Badge></div><Button variant="outline" size="sm" onClick={()=>void download(row)} className="gap-2"><Download className="h-4 w-4"/>Download PDF</Button></div>)}</CardContent></Card>;
};
export default TestDocumentMode;
