import React, { useCallback, useEffect, useMemo, useState } from "react";
import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { bridgefortLegalTemplates } from "@/lib/legalDocumentTemplates";
import TestDocumentMode from "@/components/admin/TestDocumentMode";
import { FileText, RefreshCw, Search, Save, Mail, Printer, ShieldCheck, Download, Eye, EyeOff } from "lucide-react";

type DocumentType = "contract_of_sale" | "survey_plan" | "plot_demarcation" | "deed_of_assignment";
type PurchaseOrder = {
  id: string; user_id: string; customer_email: string | null; customer_name: string | null;
  total_amount: number | null; amount_paid: number | null; balance: number | null;
  payment_status: string | null; items: any; created_at: string;
};
type Template = { id?: string; document_type: DocumentType; name: string; subject_template: string; body_html_template: string; enabled: boolean; };
type SentDocument = { id: string; order_id: string; document_type: DocumentType; file_name: string; status: string; sent_at: string; storage_path: string; };
type FeePayment = { order_id: string | null; user_id: string; status: string; amount: number | null; total_bundle_amount: number | null; created_at: string; };
type ClientProfile = { id: string; first_name: string | null; last_name: string | null; address: string | null; current_residence: string | null; phone_number: string | null; };

const DOCS: { type: DocumentType; label: string; feeGated: boolean; description: string }[] = [
  { type: "contract_of_sale", label: "Contract of Sale", feeGated: false, description: "Available only after full property payment is confirmed." },
  { type: "survey_plan", label: "Survey Plan", feeGated: true, description: "Covered by confirmed Documentation Fees payment." },
  { type: "plot_demarcation", label: "Plot Demarcation", feeGated: true, description: "Covered by confirmed Documentation Fees payment." },
  { type: "deed_of_assignment", label: "Deed of Assignment", feeGated: true, description: "Covered by confirmed Documentation Fees payment." },
];
const money = (value: unknown) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(Number(value || 0));
const titleCase = (value: string) => value.replace(/[_-]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
const smallNumberWords = ["zero","one","two","three","four","five","six","seven","eight","nine","ten","eleven","twelve","thirteen","fourteen","fifteen","sixteen","seventeen","eighteen","nineteen"];
const tensNumberWords = ["","","twenty","thirty","forty","fifty","sixty","seventy","eighty","ninety"];
const numberToWords = (value: number): string => {
  const n = Math.floor(Math.max(0, Number(value) || 0));
  if (n < 20) return smallNumberWords[n];
  if (n < 100) return tensNumberWords[Math.floor(n / 10)] + (n % 10 ? "-" + smallNumberWords[n % 10] : "");
  if (n < 1000) return smallNumberWords[Math.floor(n / 100)] + " hundred" + (n % 100 ? " and " + numberToWords(n % 100) : "");
  for (const [unit, label] of [[1_000_000_000,"billion"],[1_000_000,"million"],[1_000,"thousand"]] as [number,string][]) {
    if (n >= unit) return numberToWords(Math.floor(n / unit)) + " " + label + (n % unit ? " " + numberToWords(n % unit) : "");
  }
  return String(n);
};
const escapeHtml = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const fillTemplate = (value: string, tokens: Record<string, string>) => value.replace(/{{\s*([a-zA-Z0-9_]+)\s*}}/g, (_m, key) => tokens[key] ?? "");
const sanitizeTemplateHtml = (value: string) => value.replace(/<script\b[^>]*>[\s\S]*?\/script>/gi, "").replace(/<\/?(?:iframe|object|embed|form|base|meta)\b[^>]*>/gi, "").replace(/\son\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "").replace(/\s(href|src|xlink:href)\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*'|javascript:[^\s>]+)/gi, ' $1="#"');

const DocumentationWorkflow: React.FC = () => {
  const { user, permissions } = useAuth();
  const canManage = permissions.includes("admin:manage_documentation") || permissions.includes("admin:all") || permissions.includes("super_admin");
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [fees, setFees] = useState<FeePayment[]>([]);
  const [profiles, setProfiles] = useState<ClientProfile[]>([]);
  const [accountEmails, setAccountEmails] = useState<Record<string, string>>({});
  const [templates, setTemplates] = useState<Template[]>([]);
  const [sent, setSent] = useState<SentDocument[]>([]);
  const [deliveryControls, setDeliveryControls] = useState<Partial<Record<DocumentType, boolean>>>({});
  const [deliveryControlsAvailable, setDeliveryControlsAvailable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [sendingKey, setSendingKey] = useState("");
  const [generatingKey, setGeneratingKey] = useState("");
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<"queue" | "templates">("queue");
  const [selectedFiles, setSelectedFiles] = useState<Record<string, File | null>>({});
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [editingTemplate, setEditingTemplate] = useState<DocumentType>("contract_of_sale");
  const [draft, setDraft] = useState<Template | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [orderResult, feeResult, templateResult, sentResult, profileResult, accountResult, deliveryControlResult] = await Promise.all([
        supabase.from("orders").select("id,user_id,customer_email,customer_name,total_amount,amount_paid,balance,payment_status,items,created_at").order("created_at", { ascending: false }).limit(500),
        supabase.from("estate_documentation_payments").select("order_id,user_id,status,amount,total_bundle_amount,created_at").order("created_at", { ascending: false }).limit(1000),
        supabase.from("transaction_document_templates").select("*").order("name"),
        supabase.from("transaction_documents").select("id,order_id,document_type,file_name,status,sent_at,storage_path").order("sent_at", { ascending: false }).limit(1000),
        supabase.from("profiles").select("id,first_name,last_name,address,current_residence,phone_number").limit(1000),
        supabase.from("users").select("id,email").limit(1000),
        supabase.from("transaction_document_automation_controls").select("document_type,enabled").in("document_type", ["contract_of_sale", "deed_of_assignment"]),
      ]);
      if (orderResult.error) throw orderResult.error;
      if (feeResult.error) throw feeResult.error;
      if (templateResult.error) throw templateResult.error;
      if (sentResult.error) throw sentResult.error;
      if (profileResult.error) throw profileResult.error;
      if (accountResult.error) throw accountResult.error;
      setOrders((orderResult.data || []) as PurchaseOrder[]);
      setFees((feeResult.data || []) as FeePayment[]);
      setProfiles((profileResult.data || []) as ClientProfile[]);
      setAccountEmails(Object.fromEntries((accountResult.data || []).map((account: any) => [account.id, account.email || ""])));
      const loadedTemplates = ((templateResult.data || []) as Template[]).map((template) => {
        if (template.document_type === "contract_of_sale" && !String(template.name).startsWith("Bridgefort Contract of Sale")) {
          return { ...template, ...bridgefortLegalTemplates.contract_of_sale, document_type: "contract_of_sale" as const, enabled: template.enabled, id: template.id };
        }
        if (template.document_type === "deed_of_assignment" && !String(template.name).startsWith("Bridgefort Deed of Assignment")) {
          return { ...template, ...bridgefortLegalTemplates.deed_of_assignment, document_type: "deed_of_assignment" as const, enabled: template.enabled, id: template.id };
        }
        return template;
      });
      setTemplates(loadedTemplates);
      setSent((sentResult.data || []) as SentDocument[]);
      const controlRows = deliveryControlResult.error ? [] : (deliveryControlResult.data || []) as { document_type: DocumentType; enabled: boolean }[];
      setDeliveryControls(Object.fromEntries(controlRows.map((control) => [control.document_type, control.enabled])) as Partial<Record<DocumentType, boolean>>);
      setDeliveryControlsAvailable(!deliveryControlResult.error && ["contract_of_sale", "deed_of_assignment"].every((type) => controlRows.some((control) => control.document_type === type)));
    } catch (error: any) {
      toast({ title: "Could not load documentation workflow", description: error?.message || "Check your access and try again.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const templateByType = useMemo(() => Object.fromEntries(templates.map((template) => [template.document_type, template])) as Partial<Record<DocumentType, Template>>, [templates]);
  const templateFor = (type: DocumentType) => templateByType[type];
  useEffect(() => {
    const template = templateByType[editingTemplate];
    if (template) setDraft({ ...template });
  }, [editingTemplate, templateByType]);

  const enriched = useMemo(() => {
    const query = search.trim().toLowerCase();
    return orders.map((order) => {
      const items = Array.isArray(order.items) ? order.items : [];
      const profile = profiles.find((item) => item.id === order.user_id);
      const propertyName = items.map((item: any) => item.property_name || item.estate_name || item.name).filter(Boolean).join(", ") || "Bridgefort Homes Property";
      const propertyAddress = items.map((item: any) => item.location || item.address || item.estate_location).filter(Boolean)[0] || "";
      const plotCount = items.reduce((sum: number, item: any) => sum + Math.max(1, Number(item.quantity || 1)), 0) || 1;
      const plotSize = items.map((item: any) => item.size || item.plot_size || item.size_sqm).filter(Boolean).join(", ") || "See purchase details";
      const total = Number(order.total_amount || 0);
      const paid = Number(order.amount_paid || 0);
      const balance = Number(order.balance ?? Math.max(total - paid, 0));
      const status = String(order.payment_status || "").toLowerCase();
      const propertyPaid = total > 0 && balance <= 0 && paid >= total && ["paid", "completed"].includes(status);
      const feePayment = fees.find((fee) => fee.order_id === order.id && fee.user_id === order.user_id && ["approved", "paid", "completed"].includes(String(fee.status).toLowerCase()) && Number(fee.amount || 0) > 0 && Number(fee.total_bundle_amount || 0) > 0 && Number(fee.amount || 0) >= Number(fee.total_bundle_amount || 0));
      const clientName = order.customer_name || [profile?.first_name, profile?.last_name].filter(Boolean).join(" ") || "Client name unavailable";
      const clientEmail = order.customer_email || accountEmails[order.user_id] || "";
      return { order, profile, propertyName, propertyAddress, plotCount, plotSize, total, paid, balance, propertyPaid, feePayment, clientName, clientEmail, items };
    }).filter((row) => {
      if (!query) return true;
      return [row.clientName, row.clientEmail, row.propertyName, row.propertyAddress, row.order.id].some((value) => String(value || "").toLowerCase().includes(query));
    });
  }, [orders, fees, profiles, accountEmails, search]);

  const tokensFor = (row: (typeof enriched)[number]) => ({
    client_name: escapeHtml(row.clientName),
    client_address: escapeHtml(row.profile?.address || row.profile?.current_residence || ""),
    client_email: escapeHtml(row.clientEmail),
    client_phone: escapeHtml(row.profile?.phone_number || ""),
    property_name: escapeHtml(row.propertyName),
    property_address: escapeHtml(row.propertyAddress),
    plot_count: String(row.plotCount),
    plot_count_words: escapeHtml(numberToWords(row.plotCount)),
    plot_size: escapeHtml(row.plotSize),
    purchase_price: escapeHtml(money(row.total)),
    purchase_price_words: escapeHtml(numberToWords(row.total) + " Naira"),
    amount_paid: escapeHtml(money(row.paid)),
    order_reference: escapeHtml(row.order.id),
    document_date: new Date().toLocaleDateString("en-NG", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos" }),
  });

  const openPreview = (row: (typeof enriched)[number], type: DocumentType) => {
    const template = templateFor(type);
    if (!template) return toast({ title: "Template not found", description: "Save or restore this document template first.", variant: "destructive" });
    const tokens = tokensFor(row);
    const html = sanitizeTemplateHtml(fillTemplate(template.body_html_template, tokens));
    const subject = fillTemplate(template.subject_template, tokens);
    const preview = window.open("", "_blank", "width=900,height=720");
    if (!preview) return toast({ title: "Preview blocked", description: "Allow pop-ups for this site to preview and print the document.", variant: "destructive" });
    const closeScriptTag = ["<", "/script>"].join("");
    preview.document.write(`<!doctype html><html><head><title>${escapeHtml(subject)}</title><meta charset="utf-8"/><style>body{font-family:Arial,sans-serif;color:#1f2937;line-height:1.65;max-width:800px;margin:40px auto;padding:24px}h1{color:#241047}p{margin:12px 0}.notice{border:1px solid #d97706;background:#fffbeb;padding:12px;margin:20px 0;font-size:12px}@media print{body{margin:0;padding:12mm}.notice{display:none}}</style></head><body>${html}<div class="notice">Review all transaction details and use the company-approved legal wording before issuing. Print or save this preview as a PDF, then attach the PDF in the admin console.</div><script>window.onload=()=>setTimeout(()=>window.print(),250);${closeScriptTag}</body></html>`);
    preview.document.close();
  };

  const generatePersonalizedPdf = async (row: (typeof enriched)[number], type: DocumentType) => {
    if (!canManage) return toast({ title: "Permission required", description: "You need document management permission to generate an official PDF.", variant: "destructive" });
    const template = templateFor(type);
    if (!template?.enabled) return toast({ title: "Template not approved", description: "An authorized administrator must approve and enable this template before generating a sendable document.", variant: "destructive" });
    const key = row.order.id + ":" + type;
    try {
      setGeneratingKey(key);
      const tokens = tokensFor(row);
      const html = sanitizeTemplateHtml(fillTemplate(template.body_html_template, tokens));
      const host = document.createElement("div");
      host.style.cssText = "position:fixed;left:-12000px;top:0;width:794px;min-height:1123px;padding:52px;box-sizing:border-box;background:#fff;color:#1f2937;font-family:Arial,sans-serif;font-size:14px;line-height:1.65;";
      host.innerHTML = '<div style="border-bottom:3px solid #b88a2b;padding-bottom:18px;margin-bottom:26px"><div style="font-size:13px;font-weight:700;letter-spacing:1.2px;color:#6b531b">BRIDGEFORT HOMES DEVELOPMENT LTD</div><div style="font-size:11px;color:#64748b;margin-top:4px">TRANSACTION DOCUMENT</div></div><div>' + html + '</div><div style="margin-top:42px;padding-top:14px;border-top:1px solid #d1d5db;font-size:10px;color:#64748b">Reference: ' + escapeHtml(row.order.id) + ' · Generated ' + escapeHtml(new Date().toLocaleDateString("en-NG", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos" })) + '</div>';
      document.body.appendChild(host);
      try {
        const canvas = await html2canvas(host, { scale: 2, backgroundColor: "#ffffff", useCORS: true, logging: false });
        const image = canvas.toDataURL("image/jpeg", 0.94);
        const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
        const pageWidth = 210;
        const pageHeight = 297;
        const margin = 10;
        const renderWidth = pageWidth - margin * 2;
        const renderHeight = canvas.height * renderWidth / canvas.width;
        let remaining = renderHeight;
        let offset = 0;
        while (remaining > 0) {
          if (offset > 0) pdf.addPage();
          pdf.addImage(image, "JPEG", margin, margin - offset, renderWidth, renderHeight, undefined, "FAST");
          remaining -= pageHeight - margin * 2;
          offset += pageHeight - margin * 2;
        }
        const blob = pdf.output("blob");
        const safeName = type + "-" + row.order.id.slice(0, 8) + ".pdf";
        const file = new File([blob], safeName, { type: "application/pdf" });
        setSelectedFiles((previous) => ({ ...previous, [key]: file }));
        toast({ title: "Personalized PDF generated", description: safeName + " is attached to this document action. Review it before sending." });
      } finally {
        host.remove();
      }
    } catch (error: any) {
      toast({ title: "PDF generation failed", description: error?.message || "Please preview and print the document, or upload an approved PDF.", variant: "destructive" });
    } finally {
      setGeneratingKey("");
    }
  };

  const saveTemplate = async () => {
    if (!canManage || !draft || !draft.name.trim() || !draft.subject_template.trim() || !draft.body_html_template.trim()) return;
    setSavingTemplate(true);
    const { error } = await supabase.from("transaction_document_templates").upsert({
      document_type: draft.document_type, name: draft.name, subject_template: draft.subject_template,
      body_html_template: draft.body_html_template, enabled: draft.enabled, updated_by: user?.id || null, updated_at: new Date().toISOString(),
    }, { onConflict: "document_type" });
    setSavingTemplate(false);
    if (error) return toast({ title: "Template not saved", description: error.message, variant: "destructive" });
    toast({ title: "Template saved", description: "The latest template will be used for future document emails." });
    await load();
  };

  const sendDocument = async (row: (typeof enriched)[number], type: DocumentType) => {
    if (!canManage) return;
    const doc = DOCS.find((d) => d.type === type)!;
    const key = `${row.order.id}:${type}`;
    const file = selectedFiles[key];
    if (!row.clientEmail) return toast({ title: "Client email missing", description: "Add a valid email to the transaction record before sending.", variant: "destructive" });
    if (type === "contract_of_sale" && !row.propertyPaid) return toast({ title: "Payment not complete", description: "The Contract of Sale is locked until full property payment is confirmed.", variant: "destructive" });
    if (doc.feeGated && !row.feePayment) return toast({ title: "Documentation fee not confirmed", description: "Survey, demarcation and deed are locked until Documentation Fees payment is confirmed.", variant: "destructive" });
    if ((type === "contract_of_sale" || type === "deed_of_assignment") && (!deliveryControlsAvailable || deliveryControls[type] !== true)) {
      return toast({ title: "Legal document email is switched off", description: "An authorized administrator must enable this document under Admin Email Center > Automations. No email was sent.", variant: "destructive" });
    }
    if (!file || file.type !== "application/pdf" || !file.name.toLowerCase().endsWith(".pdf")) return toast({ title: "PDF required", description: "Upload the personalized PDF generated from the template preview.", variant: "destructive" });
    if (file.size > 10 * 1024 * 1024) return toast({ title: "File too large", description: "PDF files must be 10 MB or smaller.", variant: "destructive" });

    if (!window.confirm(`Send ${doc.label} PDF to ${row.clientEmail} for ${row.propertyName}? Verify the attached PDF belongs to this client and order.`)) return;
    setSendingKey(key);
    try {
      const storagePath = `${row.order.id}/${type}/${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
      const { error: uploadError } = await supabase.storage.from("transaction-documents").upload(storagePath, file, { contentType: "application/pdf", upsert: false });
      if (uploadError) throw uploadError;
      const { data, error } = await supabase.functions.invoke("send-transaction-document", {
        body: { order_id: row.order.id, document_type: type, storage_path: storagePath, file_name: file.name },
      });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || "Email could not be sent.");
      toast({ title: "Document emailed", description: `${doc.label} was sent to ${row.clientEmail} and added to the service journey.` });
      setSelectedFiles((previous) => ({ ...previous, [key]: null }));
      await load();
    } catch (error: any) {
      toast({ title: "Document not sent", description: error?.message || "Please check the PDF and retry.", variant: "destructive" });
    } finally {
      setSendingKey("");
    }
  };

  const viewSentDocument = async (doc: SentDocument) => {
    const { data, error } = await supabase.storage.from("transaction-documents").createSignedUrl(doc.storage_path, 60);
    if (error || !data?.signedUrl) return toast({ title: "Could not open document", description: error?.message || "Please try again.", variant: "destructive" });
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  };

  const docsForOrder = (orderId: string) => sent.filter((d) => d.order_id === orderId);
  const templateApproved = (type: DocumentType) => {
    const template = templateFor(type);
    return !!template?.enabled &&
      !/legal review required/i.test(String(template?.name || "")) &&
      !/\[(?:TO BE CONFIRMED|ESTATE-SPECIFIC|CURRENT APPROVED|VERIFY|INSERT AND VERIFY|SURVEY COORDINATES)/i.test(String(template?.body_html_template || ""));
  };
  const contractAutomationReady = deliveryControlsAvailable &&
    deliveryControls.contract_of_sale === true && templateApproved("contract_of_sale");
  const sentCount = sent.filter((d) => d.status === "sent").length;
  const propertyReady = enriched.filter((row) => row.propertyPaid).length;
  const documentationReady = enriched.filter((row) => !!row.feePayment).length;

  return <div className="documentation-workflow space-y-5 min-w-0">\n    {canManage && <TestDocumentMode mode="admin" />}
    <div className="documentation-workflow-hero rounded-2xl border border-[#4a3a59] bg-[#241b30] p-5 sm:p-6 text-white shadow-[7px_8px_18px_rgba(20,12,32,.22),inset_0_1px_0_rgba(255,255,255,.12)]">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div><div className="flex items-center gap-2 text-sm text-white/75"><ShieldCheck className="h-4 w-4"/> Payment-gated document delivery</div><h2 className="mt-2 text-2xl font-bold">Transaction Documentation</h2><p className="mt-1 max-w-2xl text-sm text-white/80">Prepare, personalize, and email transaction PDFs. Eligibility is checked again by the server before any email is sent.</p></div>
        <Button variant="secondary" onClick={() => void load()} disabled={loading} className="shrink-0 gap-2"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}/>Refresh</Button>
      </div>
      <div className="mt-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[{label:"Purchase fully paid",value:propertyReady},{label:"Documentation fee paid",value:documentationReady},{label:"Documents sent",value:sentCount},{label:"Orders in view",value:enriched.length}].map((m)=><div key={m.label} className="rounded-xl border border-white/15 bg-card/10 p-3"><p className="text-xs text-white/70">{m.label}</p><p className="mt-1 text-2xl font-bold">{m.value}</p></div>)}
      </div>
    </div>

    <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h3 className="font-semibold text-foreground">End-to-end client documentation workflow</h3><p className="mt-1 text-sm text-muted-foreground">The system verifies each stage before a transaction document can leave Bridgefort.</p></div>
        <Badge variant="outline" className={contractAutomationReady ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-amber-300 bg-amber-50 text-amber-800"}>{contractAutomationReady ? "Contract automation configured" : "Contract automation currently off"}</Badge>
      </div>
      <ol className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <li className="rounded-xl bg-muted/50 p-3"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">01 · Transaction</p><p className="mt-1 text-sm text-foreground">Client, contact email, order, estate and plot details are confirmed against the purchase record.</p></li>
        <li className="rounded-xl bg-muted/50 p-3"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">02 · Payment</p><p className="mt-1 text-sm text-foreground">The Contract of Sale requires full property payment. Survey, demarcation and deed documents require confirmed documentation fees.</p></li>
        <li className="rounded-xl bg-muted/50 p-3"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">03 · Allocation</p><p className="mt-1 text-sm text-foreground">Authoritative plot allocation records must exist before a Contract of Sale can be generated or sent.</p></li>
        <li className="rounded-xl bg-muted/50 p-3"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">04 · Document preparation</p><p className="mt-1 text-sm text-foreground">Approved templates are personalized with client and property details. Staff review the PDF before manual document delivery.</p></li>
        <li className="rounded-xl bg-muted/50 p-3"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">05 · Client delivery</p><p className="mt-1 text-sm text-foreground">An approved Contract of Sale can be generated and emailed automatically after final payment approval. Other documents remain staff-reviewed and uploaded before sending.</p></li>
        <li className="rounded-xl bg-muted/50 p-3"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">06 · Tracking</p><p className="mt-1 text-sm text-foreground">The delivery monitor records provider acceptance, delivery, delay, bounce, complaint and retry outcomes.</p></li>
      </ol>
      {!contractAutomationReady ? <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">Automatic Contract of Sale delivery remains blocked until Legal approves and enables the template and an authorized administrator enables the delivery control. Deed of Assignment is not automatically generated yet; its email control is off and delivery remains staff-triggered after review. No legal document will be sent merely because a payment was received.</p> : <p className="mt-3 text-xs leading-5 text-muted-foreground">The server still rechecks payment, plot allocation, template approval and duplicate-send protection at the moment of delivery.</p>}
    </section>

    <div className="flex flex-wrap gap-2 border-b pb-3">
      <Button variant={tab === "queue" ? "default" : "outline"} onClick={() => setTab("queue")} className="gap-2"><FileText className="h-4 w-4"/>Eligible clients & delivery</Button>
      <Button variant={tab === "templates" ? "default" : "outline"} onClick={() => setTab("templates")} className="gap-2"><Save className="h-4 w-4"/>Document templates</Button>
    </div>

    {tab === "queue" ? <div className="space-y-4">
      <div className="relative max-w-xl"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/><Input value={search} onChange={(e)=>setSearch(e.target.value)} placeholder="Search client, email, property or order reference..." className="pl-9"/></div>
      {loading ? <Card><CardContent className="py-12 text-center text-muted-foreground">Loading payment and documentation records…</CardContent></Card> : !enriched.length ? <Card><CardContent className="py-12 text-center"><FileText className="mx-auto h-9 w-9 text-muted-foreground"/><p className="mt-3 font-semibold">No matching purchase records</p><p className="mt-1 text-sm text-muted-foreground">Try another search or refresh the records.</p></CardContent></Card> : enriched.map((row) => {
        const history = docsForOrder(row.order.id);
        return <Card key={row.order.id} className="admin-skeuo-panel overflow-hidden border-border bg-card text-card-foreground shadow-md">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <CardTitle className="truncate text-base text-foreground">{row.clientName || "Unnamed subscriber"}</CardTitle>
                <p className="mt-1 truncate text-sm font-medium text-foreground">{row.propertyName || "Estate not recorded"}</p>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <Badge variant="outline">{row.plotCount} {row.plotCount === 1 ? "plot" : "plots"}</Badge>
                  <span>{row.plotSize}</span>
                </div>
              </div>
              <Button type="button" variant="outline" size="sm" aria-expanded={expandedOrderId === row.order.id} aria-label={expandedOrderId === row.order.id ? "Hide subscriber details and documents" : "View subscriber details and documents"} onClick={() => setExpandedOrderId(current => current === row.order.id ? null : row.order.id)} className="shrink-0 gap-2 rounded-xl border-border bg-card text-foreground shadow-sm">
                {expandedOrderId === row.order.id ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                <span className="hidden sm:inline">{expandedOrderId === row.order.id ? "Hide details" : "View details"}</span>
              </Button>
            </div>
          </CardHeader>
          {expandedOrderId === row.order.id && <CardContent className="space-y-4 border-t border-border bg-muted/20 pt-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3"><div className="rounded-xl border border-border bg-muted/50 p-3 shadow-inner"><p className="text-xs text-muted-foreground">Purchase price</p><p className="mt-1 font-semibold text-foreground">{money(row.total)}</p></div><div className="rounded-xl border border-border bg-muted/50 p-3 shadow-inner"><p className="text-xs text-muted-foreground">Amount paid</p><p className="mt-1 font-semibold text-foreground">{money(row.paid)}</p></div><div className="rounded-xl border border-border bg-muted/50 p-3 shadow-inner"><p className="text-xs text-muted-foreground">Outstanding</p><p className="mt-1 font-semibold text-foreground">{money(row.balance)}</p></div></div>
            <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
              {DOCS.map((doc) => {
                const ready = doc.feeGated ? !!row.feePayment : row.propertyPaid;
                const templateEnabled = !!templateFor(doc.type)?.enabled;
                const requiresAutomationSwitch = doc.type === "contract_of_sale" || doc.type === "deed_of_assignment";
                const deliveryEnabled = !requiresAutomationSwitch || (deliveryControlsAvailable && deliveryControls[doc.type] === true);
                const key = `${row.order.id}:${doc.type}`;
                const file = selectedFiles[key];
                return <div key={doc.type} className="admin-skeuo-panel min-w-0 rounded-xl border border-border bg-card p-4 shadow-sm">
                  <div className="flex items-start justify-between gap-2"><div><h4 className="font-semibold text-foreground">{doc.label}</h4><p className="mt-1 text-xs text-muted-foreground">{doc.description}</p></div><Badge variant={ready ? "default" : "secondary"}>{ready ? "Eligible" : "Payment pending"}</Badge></div>
                  <div className="mt-3 flex flex-col gap-2">
                    <Button variant="outline" onClick={() => openPreview(row,doc.type)} disabled={!templateFor(doc.type)} className="w-full gap-2"><Printer className="h-4 w-4"/>Preview template</Button><Button variant="outline" onClick={() => void generatePersonalizedPdf(row,doc.type)} disabled={!canManage || !templateEnabled || generatingKey===key} className="w-full gap-2"><FileText className="h-4 w-4"/>{generatingKey===key ? "Generating PDF…" : "Generate personalized PDF"}</Button>
                    <div className="space-y-1"><label className="text-xs font-medium text-foreground">Attach personalized PDF</label><Input type="file" accept="application/pdf,.pdf" onChange={(e)=>setSelectedFiles((prev)=>({...prev,[key]:e.target.files?.[0] || null}))} className="h-auto py-2 file:mr-2 file:rounded file:border-0 file:bg-muted file:px-2 file:py-1.5"/><p className="text-[11px] text-muted-foreground">{file ? file.name : "PDF only · maximum 10 MB"}</p></div>
                    <Button onClick={()=>void sendDocument(row,doc.type)} disabled={!canManage || !ready || !templateEnabled || !deliveryEnabled || !file || sendingKey===key || generatingKey===key} className="w-full gap-2">{sendingKey===key ? <RefreshCw className="h-4 w-4 animate-spin"/> : <Mail className="h-4 w-4"/>}{sendingKey===key ? "Sending…" : `Send ${doc.label}`}</Button>
                    {!ready && <p className="text-[11px] text-amber-700 dark:text-amber-300">{doc.feeGated ? "Requires confirmed Documentation Fees payment." : "Requires confirmed full property payment."}</p>}
                    {!templateEnabled && <p className="text-[11px] text-amber-700 dark:text-amber-300">Starter template is disabled. Add the approved company wording and explicitly enable it before sending.</p>}
                    {!deliveryEnabled && requiresAutomationSwitch && <p className="text-[11px] text-amber-700 dark:text-amber-300">Email automation is OFF or unavailable. Enable it under Admin Email Center &gt; Automations. This does not send an email by itself.</p>}
                    {!canManage && <p className="text-[11px] text-amber-700 dark:text-amber-300">View only. Ask an administrator for documentation management permission.</p>}
                  </div>
                </div>;
              })}
            </div>
            {history.length > 0 && <div className="border-t pt-3"><p className="mb-2 text-sm font-semibold text-foreground">Delivery history</p><div className="space-y-2">{history.slice(0,6).map((doc)=><div key={doc.id} className="flex flex-col gap-1 rounded-xl border border-border bg-muted/40 p-3 shadow-inner sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><p className="text-sm font-medium text-foreground">{titleCase(doc.document_type)} · {doc.file_name}</p><p className="text-xs text-muted-foreground">{new Date(doc.sent_at).toLocaleString("en-NG")}</p></div><div className="flex items-center gap-2"><Badge variant={doc.status === "sent" ? "default" : "destructive"}>{doc.status}</Badge><Button variant="outline" size="sm" onClick={()=>void viewSentDocument(doc)} className="gap-1"><Download className="h-3.5 w-3.5"/>PDF</Button></div></div>)}</div></div>}
          </CardContent>}
        </Card>;
      })}
    </div> : <div className="grid grid-cols-1 gap-5 xl:grid-cols-[260px_minmax(0,1fr)]">
      <Card><CardHeader><CardTitle className="text-base">Templates</CardTitle></CardHeader><CardContent className="space-y-2">{DOCS.map((doc)=>{const t=templateFor(doc.type);return <Button key={doc.type} variant={editingTemplate===doc.type?"default":"outline"} className="w-full justify-start" onClick={()=>setEditingTemplate(doc.type)}>{doc.label}{!t&&<Badge variant="destructive" className="ml-auto">Missing</Badge>}</Button>;})}</CardContent></Card>
      <Card><CardHeader><CardTitle className="text-base">Personalization template</CardTitle><p className="text-sm text-muted-foreground">Use placeholders that are replaced with each order's transaction details in the preview and email body. Starter templates are disabled until approved company/legal wording is added and enabled.</p></CardHeader><CardContent className="space-y-4">
        {!canManage&&<p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">You have view-only access to templates.</p>}
        {draft ? <><div className="grid grid-cols-1 gap-3 md:grid-cols-2"><div className="space-y-1"><label className="text-sm font-medium">Template name</label><Input value={draft.name} disabled={!canManage} onChange={(e)=>setDraft({...draft,name:e.target.value})}/></div><div className="space-y-1"><label className="text-sm font-medium">Email subject</label><Input value={draft.subject_template} disabled={!canManage} onChange={(e)=>setDraft({...draft,subject_template:e.target.value})}/></div></div><div className="space-y-1"><label className="text-sm font-medium">HTML body template</label><Textarea value={draft.body_html_template} disabled={!canManage} onChange={(e)=>setDraft({...draft,body_html_template:e.target.value})} rows={14} className="font-mono text-xs"/></div><div className="rounded-lg border border-border p-3"><p className="text-sm font-semibold">Available placeholders</p><p className="mt-1 break-words text-xs text-muted-foreground">{["{{client_name}}","{{client_address}}","{{client_email}}","{{client_phone}}","{{property_name}}","{{property_address}}","{{plot_count}}","{{plot_size}}","{{purchase_price}}","{{amount_paid}}","{{order_reference}}","{{document_date}}"].join(" · ")}</p></div><div className="flex flex-wrap items-center justify-between gap-3"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.enabled} disabled={!canManage} onChange={(e)=>setDraft({...draft,enabled:e.target.checked})}/>Template enabled</label><Button onClick={()=>void saveTemplate()} disabled={!canManage||savingTemplate} className="gap-2"><Save className="h-4 w-4"/>{savingTemplate?"Saving…":"Save template"}</Button></div></> : <div className="py-10 text-center text-sm text-muted-foreground">Loading template…</div>}
      </CardContent></Card>
    </div>}
    <p className="text-xs text-muted-foreground">Privacy & controls: private PDF storage, server-side payment eligibility checks, audited send history, and a linked Customer 360 service journey. Starter legal templates must be replaced with approved company documents before issue.</p>
  </div>;
};

export default DocumentationWorkflow;
