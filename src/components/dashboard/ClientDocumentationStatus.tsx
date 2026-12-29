import React, { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { FileCheck2, Clock3, RefreshCw } from "lucide-react";

const money = (value: number) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(value || 0);

const ClientDocumentationStatus: React.FC = () => {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [openingDocumentId, setOpeningDocumentId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data: properties, error: propertyError } = await supabase.from("my_properties").select("order_id,property_name,plot_id").order("created_at", { ascending: false });
      if (propertyError) throw propertyError;
      const orderIds = [...new Set((properties || []).map((item: any) => item.order_id).filter(Boolean))];
      if (!orderIds.length) {
        setRows([]);
        setLoading(false);
        return;
      }
      const [{ data: docs, error: docsError }, { data: payments, error: paymentsError }] = await Promise.all([
        supabase.from("transaction_documents").select("id,order_id,document_type,file_name,status,sent_at,storage_path").in("order_id", orderIds).eq("status", "sent").order("sent_at", { ascending: false }),
        supabase.from("estate_documentation_payments").select("id,order_id,amount,status,created_at,is_bundle,plot_count").in("order_id", orderIds).order("created_at", { ascending: false }),
      ]);
      const messages = [docsError ? "Issued documents" : "", paymentsError ? "documentation payments" : ""].filter(Boolean);
      if (messages.length) setError(`${messages.join(" and ")} could not be loaded. Refresh to try again.`);
      const propertyMap = new Map((properties || []).map((item: any) => [item.order_id, item]));
      setRows(orderIds.map((id: string) => ({
        orderId: id,
        property: propertyMap.get(id),
        documents: (docs || []).filter((doc: any) => doc.order_id === id),
        payments: (payments || []).filter((payment: any) => payment.order_id === id),
      })));
    } catch (loadError: any) {
      setRows([]);
      setError(loadError?.message || "Your documentation records could not be loaded. Please try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const channel = supabase.channel("client-document-status").on("postgres_changes", { event: "*", schema: "public", table: "transaction_documents" }, () => { void load(); }).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [load]);

  const openDocument = async (doc: any) => {
    setOpeningDocumentId(doc.id);
    setError("");
    try {
      if (!doc.storage_path) throw new Error("The document file is not available yet. Please contact Client Service.");
      const opened = window.open("about:blank", "_blank");
      if (!opened) throw new Error("Your browser blocked the document window. Allow pop-ups for Bridgefort and try again.");
      opened.opener = null;
      try {
        const { data, error: urlError } = await supabase.storage.from("transaction-documents").createSignedUrl(doc.storage_path, 60);
        if (urlError || !data?.signedUrl) throw new Error(urlError?.message || "The document link could not be created. Please try again.");
        opened.location.href = data.signedUrl;
      } catch (linkError) {
        opened.close();
        throw linkError;
      }
    } catch (openError: any) {
      setError(openError?.message || "The document could not be opened. Please try again.");
    } finally {
      setOpeningDocumentId(null);
    }
  };

  return <Card className="overflow-hidden rounded-3xl border border-white/70 bg-white/80 shadow-[7px_7px_20px_rgba(35,25,55,0.10),-4px_-4px_14px_rgba(255,255,255,0.85)] backdrop-blur-xl dark:border-white/10 dark:bg-slate-900/80">
    <CardHeader><CardTitle className="flex items-center gap-2 text-slate-950 dark:text-white"><FileCheck2 className="h-5 w-5 text-emerald-700 dark:text-emerald-300"/> Your documentation payment & issuance status</CardTitle><p className="text-sm text-muted-foreground">View documentation payments and documents officially issued for your purchased properties.</p></CardHeader>
    <CardContent className="space-y-3">
      {error && <div role="alert" className="flex flex-col gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100 sm:flex-row sm:items-center sm:justify-between"><span>{error}</span><button type="button" onClick={() => void load()} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-current/20 px-3 font-semibold"><RefreshCw size={14}/> Refresh</button></div>}
      {loading ? <p className="py-5 text-sm text-muted-foreground">Loading your documentation records…</p> : rows.length === 0 ? <p className="rounded-xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">Documentation records will appear here when linked to one of your property purchases.</p> : rows.map((row: any) => <details key={row.orderId} className="rounded-2xl border border-border/70 bg-card/70 p-4 shadow-inner">
        <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2"><div><p className="font-bold text-slate-950 dark:text-white">{row.property?.property_name || "Property purchase"}</p><p className="text-xs text-muted-foreground">{row.property?.plot_id || "Property order"}</p></div><Badge variant="outline">{row.documents.length} issued document{row.documents.length === 1 ? "" : "s"}</Badge></summary>
        <div className="mt-3 space-y-3 border-t border-border/70 pt-3">
          <div><p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">Documentation payments</p>{row.payments.length ? row.payments.map((payment: any) => <div key={payment.id} className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/60 p-3 text-sm"><div><p className="font-semibold">{money(Number(payment.amount || 0))}</p><p className="text-xs text-muted-foreground">{payment.is_bundle ? "Complete documentation bundle" : "Documentation service"} · {new Date(payment.created_at).toLocaleDateString("en-NG")}</p></div><Badge variant={["approved","paid","completed","success"].includes(String(payment.status).toLowerCase()) ? "default" : "secondary"}>{String(payment.status || "pending").replace(/_/g, " ")}</Badge></div>) : <p className="text-xs text-muted-foreground">No documentation payment has been recorded yet.</p>}</div>
          <div><p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">Issued documents</p>{row.documents.length ? row.documents.map((doc: any) => <div key={doc.id} className="mb-2 flex flex-col gap-2 rounded-xl border border-emerald-200/70 bg-emerald-50/70 p-3 dark:border-emerald-900/50 dark:bg-emerald-950/20 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><p className="break-words text-sm font-semibold text-slate-950 dark:text-white">{String(doc.document_type || "Property document").replace(/_/g, " ")}</p><p className="break-all text-xs text-muted-foreground">{doc.file_name} · {doc.sent_at ? new Date(doc.sent_at).toLocaleDateString("en-NG") : ""}</p></div><button type="button" onClick={() => void openDocument(doc)} disabled={openingDocumentId === doc.id} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg border border-emerald-300 bg-white px-3 py-2 text-xs font-semibold text-emerald-900 shadow-sm hover:bg-emerald-50 disabled:opacity-60 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-200">{openingDocumentId === doc.id ? <RefreshCw size={14} className="animate-spin"/> : <FileCheck2 size={14}/>} {openingDocumentId === doc.id ? "Preparing…" : "Open document"}</button></div>) : <p className="flex items-center gap-2 text-xs text-muted-foreground"><Clock3 className="h-4 w-4 shrink-0"/> No official documents issued yet. Your documents will appear here once Bridgefort completes and sends them.</p>}</div>
        </div>
      </details>)}
    </CardContent>
  </Card>;
};
export default ClientDocumentationStatus;
