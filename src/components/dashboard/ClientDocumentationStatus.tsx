import React, { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { FileCheck2, Clock3, RefreshCw, ChevronDown, MapPin, Files } from "lucide-react";

const money = (n: number) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(n || 0);
const paidStatus = (s: string) => ["approved", "paid", "completed", "success"].includes(String(s || "").toLowerCase());
const priceField: Record<string, string> = { "Deed of Assignment": "deed_of_assignment", "Survey & Estate Layout": "survey_plan", "Survey Plan": "survey_plan", "Plot Demarcation": "plot_demarcation" };

const ClientDocumentationStatus: React.FC = () => {
  const [properties, setProperties] = useState<any[]>([]);
  const [estates, setEstates] = useState<any[]>([]);
  const [types, setTypes] = useState<any[]>([]);
  const [pricing, setPricing] = useState<Record<string, any>>({});
  const [payments, setPayments] = useState<any[]>([]);
  const [docs, setDocs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [opening, setOpening] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const [pr, er, tr] = await Promise.all([
        supabase.from("my_properties").select("order_id,property_name,plot_id,item_property_id,quantity").order("created_at", { ascending: false }),
        supabase.from("estate").select("id,name,location"),
        supabase.from("documentation_types").select("id,name,description,price").order("name")
      ]);
      if (pr.error) throw pr.error; if (er.error) throw er.error; if (tr.error) throw tr.error;
      const rows = pr.data || [];
      const orderIds = [...new Set(rows.map((x: any) => x.order_id).filter(Boolean))];
      const estateIds = [...new Set(rows.map((x: any) => x.item_property_id).filter(Boolean))];
      const [fee, pay, issued] = await Promise.all([
        estateIds.length ? supabase.from("estate_doc_pricing").select("estate_id,survey_plan,deed_of_assignment,plot_demarcation").in("estate_id", estateIds) : Promise.resolve({ data: [], error: null }),
        estateIds.length ? supabase.from("estate_documentation_payments").select("id,estate_id,order_id,documentation_type_id,amount,status,created_at,is_bundle,plot_count,total_bundle_amount").in("estate_id", estateIds).order("created_at", { ascending: false }) : Promise.resolve({ data: [], error: null }),
        orderIds.length ? supabase.from("transaction_documents").select("id,order_id,document_type,file_name,status,sent_at,storage_path").in("order_id", orderIds).eq("status", "sent").order("sent_at", { ascending: false }) : Promise.resolve({ data: [], error: null })
      ]);
      if (fee.error || pay.error || issued.error) throw new Error("Some documentation pricing, payment or issued-document records could not be loaded. Refresh and try again.");
      setProperties(rows); setEstates(er.data || []); setTypes(tr.data || []);
      setPricing(Object.fromEntries((fee.data || []).map((x: any) => [x.estate_id, x])));
      setPayments(pay.data || []); setDocs(issued.data || []);
    } catch (e: any) { setError(e?.message || "Documentation records could not be loaded."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    void load();
    const channel = supabase.channel("client-documentation-estate-status")
      .on("postgres_changes", { event: "*", schema: "public", table: "transaction_documents" }, () => void load())
      .on("postgres_changes", { event: "*", schema: "public", table: "estate_documentation_payments" }, () => void load()).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [load]);

  const groups = useMemo(() => {
    return estates.map((estate: any) => {
      const rows = properties.filter((p: any) => p.item_property_id === estate.id);
      if (!rows.length) return null;
      const plots = new Set(rows.map((p: any) => p.plot_id).filter(Boolean));
      const count = plots.size || rows.reduce((n: number, p: any) => n + Number(p.quantity || 0), 0) || rows.length;
      const orders = [...new Set(rows.map((p: any) => p.order_id).filter(Boolean))];
      return { estate, rows, count, orders };
    }).filter(Boolean);
  }, [estates, properties]);

  const openDoc = async (doc: any) => {
    const tab = window.open("about:blank", "_blank");
    if (!tab) { setError("Your browser blocked the document window. Allow pop-ups for Bridgefort and try again."); return; }
    tab.opener = null; setOpening(doc.id); setError("");
    try {
      if (!doc.storage_path) throw new Error("The document file is not available yet. Please contact Client Service.");
      const { data, error: e } = await supabase.storage.from("transaction-documents").createSignedUrl(doc.storage_path, 60);
      if (e || !data?.signedUrl) throw new Error(e?.message || "Could not create a secure document link.");
      tab.location.href = data.signedUrl;
    } catch (e: any) { tab.close(); setError(e?.message || "Could not open document."); }
    finally { setOpening(null); }
  };

  return <Card className="overflow-hidden rounded-3xl border border-white/70 bg-white/85 shadow-[7px_7px_20px_rgba(35,25,55,0.10),-4px_-4px_14px_rgba(255,255,255,0.85)] backdrop-blur-xl dark:border-white/10 dark:bg-slate-900/85">
    <CardHeader className="border-b border-violet-200/60 bg-violet-50/70 dark:border-violet-900/50 dark:bg-violet-950/25">
      <CardTitle className="flex items-center gap-2 text-slate-950 dark:text-white"><Files className="h-5 w-5 text-violet-700 dark:text-violet-300"/> Estate Subscribed — Documentation</CardTitle>
      <p className="text-sm text-muted-foreground">Select an estate to see the documents, per-plot fees, total cost and your payment progress.</p>
    </CardHeader>
    <CardContent className="space-y-4 p-4 sm:p-5">
      {error && <div role="alert" className="flex flex-col gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100 sm:flex-row sm:items-center sm:justify-between"><span>{error}</span><button onClick={() => void load()} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-current/20 px-3 font-semibold"><RefreshCw size={14}/> Refresh</button></div>}
      {loading ? <p className="py-6 text-sm text-muted-foreground">Loading subscribed estates…</p> : groups.length === 0 ? <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">Your subscribed estates will appear here when your property purchase is linked to your account.</p> : groups.map((g: any) => {
        const estatePayments = payments.filter(p => p.estate_id === g.estate.id && (!p.order_id || g.orders.includes(p.order_id)));
        const estateDocs = docs.filter(d => g.orders.includes(d.order_id));
        const unit = (type: any) => { const field = priceField[type.name]; const value = field ? pricing[g.estate.id]?.[field] : null; return value === null || value === undefined ? Number(type.price || 0) : Number(value); };
        const total = types.reduce((n: number, t: any) => n + unit(t) * g.count, 0);
        const verified = estatePayments.filter(p => paidStatus(p.status)).reduce((n, p) => n + Number(p.amount || 0), 0);
        const pending = estatePayments.filter(p => !paidStatus(p.status) && !["rejected","cancelled"].includes(String(p.status).toLowerCase())).reduce((n, p) => n + Number(p.amount || 0), 0);
        const percent = total > 0 ? Math.min(100, Math.round(verified / total * 100)) : 0;
        return <details key={g.estate.id} className="group overflow-hidden rounded-2xl border border-violet-200/80 bg-white shadow-sm dark:border-violet-900/60 dark:bg-slate-950/50">
          <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 p-4 hover:bg-violet-50/60 dark:hover:bg-violet-950/20">
            <div className="flex min-w-0 items-start gap-3"><span className="rounded-xl bg-violet-100 p-2 text-violet-800 dark:bg-violet-900/50 dark:text-violet-200"><MapPin size={20}/></span><div><p className="font-bold text-slate-950 dark:text-white">{g.estate.name}</p><p className="mt-1 text-xs text-muted-foreground">{g.estate.location || "Bridgefort Estate"} · {g.count} plot{g.count === 1 ? "" : "s"} subscribed</p></div></div>
            <div className="flex items-center gap-2"><Badge variant="outline">{estateDocs.length} issued</Badge><ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180"/></div>
          </summary>
          <div className="space-y-4 border-t border-violet-200/60 p-4 dark:border-violet-900/50">
            <section className="rounded-xl border bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-900/70">
              <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Documentation payment progress</p><p className="mt-1 text-lg font-extrabold text-foreground">{money(verified)} <span className="text-xs font-medium text-muted-foreground">verified of {money(total)}</span></p></div><Badge variant={percent === 100 ? "default" : "secondary"}>{percent}% paid</Badge></div>
              <div className="mt-2 h-3 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"><div className="h-full rounded-full bg-gradient-to-r from-violet-600 to-emerald-500" style={{ width: percent + "%" }}/></div>
              <div className="mt-2 flex flex-wrap justify-between gap-2 text-xs"><span className="text-emerald-700 dark:text-emerald-300">Verified: {money(verified)}</span><span className="text-amber-700 dark:text-amber-300">Pending: {money(pending)}</span><span className="text-foreground">Balance: {money(Math.max(0,total-verified))}</span></div>
              <p className="mt-2 text-[11px] text-muted-foreground">Calculated from current admin-set fee per document × {g.count} subscribed plots. Pending transfers are not counted as paid.</p>
            </section>
            <h4 className="font-bold text-foreground">Document-by-document breakdown</h4>
            <div className="space-y-3">{types.map((type: any) => {
              const fee = unit(type), subtotal = fee * g.count;
              const typePayments = estatePayments.filter(p => p.documentation_type_id === type.id);
              const typePaid = typePayments.filter(paidStatus).reduce((n,p) => n + Number(p.amount || 0),0);
              const typePending = typePayments.filter(p => !paidStatus(p.status) && !["rejected","cancelled"].includes(String(p.status).toLowerCase())).reduce((n,p) => n + Number(p.amount || 0),0);
              const issued = estateDocs.filter(d => { const s = String(d.document_type || "").toLowerCase().replace(/[_-]/g," "); const n = type.name.toLowerCase(); return s.includes(n) || (n.includes("survey") && s.includes("survey")) || (n.includes("deed") && s.includes("deed")) || (n.includes("demarcation") && s.includes("demarcation")); });
              return <details key={type.id} className="group/doc rounded-xl border border-border/70 bg-card/70 shadow-sm">
                <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 p-3"><div><p className="font-semibold text-foreground">{type.name}</p><p className="mt-1 text-xs text-muted-foreground">{money(fee)} per plot × {g.count} plots</p></div><div className="text-right"><p className="font-extrabold text-violet-800 dark:text-violet-200">{money(subtotal)}</p><p className="text-[11px] text-muted-foreground">Expand details +</p></div></summary>
                <div className="border-t border-border/70 p-3">
                  <div className="overflow-x-auto rounded-lg border border-border/70"><table className="w-full min-w-[440px] text-left text-xs"><thead className="bg-muted/70 text-muted-foreground"><tr><th className="p-2">Document</th><th className="p-2">Fee / plot</th><th className="p-2">Plots</th><th className="p-2">Total</th></tr></thead><tbody><tr className="font-semibold"><td className="p-2">{type.name}</td><td className="p-2">{money(fee)}</td><td className="p-2">{g.count}</td><td className="p-2">{money(subtotal)}</td></tr></tbody></table></div>
                  {type.description && <p className="mt-2 text-xs text-muted-foreground">{type.description}</p>}
                  <div className="mt-3 grid gap-2 sm:grid-cols-3"><div className="rounded-lg bg-emerald-50 p-2 dark:bg-emerald-950/25"><p className="text-[11px] text-emerald-800 dark:text-emerald-300">Verified paid</p><p className="font-bold text-emerald-900 dark:text-emerald-200">{money(typePaid)}</p></div><div className="rounded-lg bg-amber-50 p-2 dark:bg-amber-950/25"><p className="text-[11px] text-amber-800 dark:text-amber-300">Pending review</p><p className="font-bold text-amber-900 dark:text-amber-200">{money(typePending)}</p></div><div className="rounded-lg bg-violet-50 p-2 dark:bg-violet-950/25"><p className="text-[11px] text-violet-800 dark:text-violet-300">Balance</p><p className="font-bold text-violet-900 dark:text-violet-200">{money(Math.max(0,subtotal-typePaid))}</p></div></div>
                  <div className="mt-3"><p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">Official documents issued</p>{issued.length ? issued.map(d => <div key={d.id} className="mb-2 flex flex-col gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 dark:border-emerald-900/60 dark:bg-emerald-950/20 sm:flex-row sm:items-center sm:justify-between"><div><p className="break-words text-sm font-semibold text-foreground">{d.file_name || type.name}</p><p className="text-xs text-muted-foreground">{d.sent_at ? new Date(d.sent_at).toLocaleDateString("en-NG") : "Issued"}</p></div><button onClick={() => void openDoc(d)} disabled={opening === d.id} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-emerald-300 bg-white px-3 text-xs font-semibold text-emerald-900 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-200">{opening === d.id ? <RefreshCw size={14} className="animate-spin"/> : <FileCheck2 size={14}/>} {opening === d.id ? "Preparing…" : "Open document"}</button></div>) : <p className="flex items-center gap-2 text-xs text-muted-foreground"><Clock3 size={15}/> Not issued yet. It will appear after Bridgefort completes and sends it.</p>}</div>
                </div>
              </details>;
            })}</div>
            <div className="rounded-xl border border-border/70 bg-muted/30 p-3"><p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">Documentation payment records</p>{estatePayments.length ? estatePayments.map(p => <div key={p.id} className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-card p-3 text-xs"><div><p className="font-semibold">{money(Number(p.amount || 0))}</p><p className="mt-1 text-muted-foreground">{p.is_bundle ? "Complete documentation bundle" : types.find(t => t.id === p.documentation_type_id)?.name || "Documentation payment"} · {new Date(p.created_at).toLocaleDateString("en-NG")}</p></div><Badge variant={paidStatus(p.status) ? "default" : "secondary"}>{paidStatus(p.status) ? "Verified" : String(p.status).replace(/_/g," ")}</Badge></div>) : <p className="text-xs text-muted-foreground">No documentation payment recorded for this estate yet.</p>}</div>
          </div>
        </details>;
      })}
    </CardContent>
  </Card>;
};
export default ClientDocumentationStatus;
