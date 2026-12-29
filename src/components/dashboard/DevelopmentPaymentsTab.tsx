import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { WalletCards, Landmark, Clock3, CheckCircle2 } from "lucide-react";
import MyPaymentsSection from "./MyPaymentsSection";

const money = (value: number) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(value || 0);
const amount = (value: unknown) => Number(value || 0);

const DevelopmentPaymentsTab: React.FC = () => {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    const load = async () => {
      setLoading(true);
      setError("");
      const { data: properties, error: propertyError } = await supabase.from("my_properties").select("order_id,property_name,plot_id").order("created_at", { ascending: false });
      if (propertyError) {
        if (alive) { setError(propertyError.message); setLoading(false); }
        return;
      }
      const orderIds = [...new Set((properties || []).map((item: any) => item.order_id).filter(Boolean))];
      if (!orderIds.length) {
        if (alive) { setRows([]); setLoading(false); }
        return;
      }
      const { data: obligations, error: obligationError } = await supabase.from("estate_fee_obligations")
        .select("id,order_id,fee_name,amount_due,unit_amount,plot_count,is_per_plot,currency,due_date,status,created_at")
        .in("order_id", orderIds).eq("status", "active").order("created_at", { ascending: false });
      if (obligationError) {
        if (alive) { setError(obligationError.message); setLoading(false); }
        return;
      }
      const ids = (obligations || []).map((item: any) => item.id);
      const { data: payments, error: paymentError } = ids.length
        ? await supabase.from("estate_fee_payments").select("id,obligation_id,amount,status,payment_method,transfer_reference,transfer_date,submitted_at,admin_note").in("obligation_id", ids).order("created_at", { ascending: false })
        : { data: [], error: null };
      if (alive) {
        if (paymentError) setError(paymentError.message);
        const propertyMap = new Map((properties || []).map((item: any) => [item.order_id, item]));
        setRows((obligations || []).map((item: any) => ({
          ...item,
          property: propertyMap.get(item.order_id),
          payments: (payments || []).filter((payment: any) => payment.obligation_id === item.id),
        })));
        setLoading(false);
      }
    };
    void load();
    const channel = supabase.channel("client-development-fees").on("postgres_changes", { event: "*", schema: "public", table: "estate_fee_payments" }, () => { void load(); }).subscribe();
    return () => { alive = false; void supabase.removeChannel(channel); };
  }, []);

  const totals = useMemo(() => rows.reduce((acc, row) => {
    const payments = row.payments || [];
    acc.due += amount(row.amount_due);
    acc.paid += payments.filter((item: any) => item.status === "approved").reduce((sum: number, item: any) => sum + amount(item.amount), 0);
    acc.pending += payments.filter((item: any) => item.status === "pending").reduce((sum: number, item: any) => sum + amount(item.amount), 0);
    return acc;
  }, { due: 0, paid: 0, pending: 0 }), [rows]);

  return <div className="space-y-6">
    <div className="rounded-3xl border border-orange-200/70 bg-gradient-to-br from-orange-100 via-white to-amber-50 p-5 shadow-[8px_8px_22px_rgba(35,25,55,0.10),-5px_-5px_16px_rgba(255,255,255,0.8)] backdrop-blur-xl dark:border-orange-900/50 dark:from-orange-950/45 dark:via-slate-900 dark:to-amber-950/20">
      <p className="text-xs font-bold uppercase tracking-[0.18em] text-orange-800 dark:text-orange-300">Estate development account</p>
      <h2 className="mt-1 text-2xl font-extrabold text-slate-950 dark:text-white">Development & Payments</h2>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-700 dark:text-slate-300">A clear record of development levies, infrastructure contributions and other charges assigned to your purchased properties. Only payments verified by Bridgefort are counted as paid; submitted transfer evidence remains pending until reviewed.</p>
    </div>
    <div className="grid gap-3 sm:grid-cols-3">
      <Card className="rounded-2xl border-violet-200/70 bg-violet-50/80 dark:border-violet-900/50 dark:bg-violet-950/25"><CardContent className="p-4"><p className="text-xs text-violet-900 dark:text-violet-200">Total assigned</p><p className="mt-1 text-xl font-extrabold text-violet-950 dark:text-white">{money(totals.due)}</p></CardContent></Card>
      <Card className="rounded-2xl border-emerald-200/70 bg-emerald-50/80 dark:border-emerald-900/50 dark:bg-emerald-950/25"><CardContent className="p-4"><p className="text-xs text-emerald-900 dark:text-emerald-200">Verified paid</p><p className="mt-1 text-xl font-extrabold text-emerald-950 dark:text-white">{money(totals.paid)}</p></CardContent></Card>
      <Card className="rounded-2xl border-amber-200/70 bg-amber-50/80 dark:border-amber-900/50 dark:bg-amber-950/25"><CardContent className="p-4"><p className="text-xs text-amber-900 dark:text-amber-200">Awaiting verification</p><p className="mt-1 text-xl font-extrabold text-amber-950 dark:text-white">{money(totals.pending)}</p></CardContent></Card>
    </div>
    <Card className="overflow-hidden rounded-3xl border border-white/70 bg-white/80 shadow-[7px_7px_20px_rgba(35,25,55,0.10),-4px_-4px_14px_rgba(255,255,255,0.85)] backdrop-blur-xl dark:border-white/10 dark:bg-slate-900/80">
      <CardHeader><CardTitle className="flex items-center gap-2 text-slate-950 dark:text-white"><Landmark className="h-5 w-5 text-orange-700 dark:text-orange-300"/> Development levies & infrastructure payments</CardTitle><p className="text-sm text-muted-foreground">Charges are listed by property. Expand a row to see payment references and review status.</p></CardHeader>
      <CardContent className="space-y-3">
        {loading ? <p className="py-6 text-sm text-muted-foreground">Loading your development account…</p> : error ? <p className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-900 dark:bg-red-950/30 dark:text-red-200">{error}</p> : rows.length === 0 ? <div className="rounded-2xl border border-dashed border-border p-8 text-center"><WalletCards className="mx-auto mb-2 h-8 w-8 text-muted-foreground"/><p className="font-semibold">No development levy has been assigned</p><p className="mt-1 text-sm text-muted-foreground">When a development or infrastructure contribution is assigned to one of your properties, it will appear here with its payment status.</p></div> : rows.map((row: any) => {
          const approved = row.payments.filter((item: any) => item.status === "approved").reduce((sum: number, item: any) => sum + amount(item.amount), 0);
          const pending = row.payments.filter((item: any) => item.status === "pending").reduce((sum: number, item: any) => sum + amount(item.amount), 0);
          const balance = Math.max(0, amount(row.amount_due) - approved);
          return <details key={row.id} className="rounded-2xl border border-orange-200/70 bg-gradient-to-br from-orange-50/80 via-white to-amber-50/50 p-4 shadow-inner dark:border-orange-900/50 dark:from-orange-950/25 dark:via-slate-900 dark:to-amber-950/20">
            <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3">
              <div><p className="font-bold text-slate-950 dark:text-white">{row.fee_name}</p><p className="mt-1 text-xs text-muted-foreground">{row.property?.property_name || "Your property"}{row.property?.plot_id ? " · " + row.property.plot_id : ""}</p></div>
              <div className="text-right"><p className="font-extrabold text-orange-900 dark:text-orange-200">{money(row.amount_due)}</p><Badge variant={balance <= 0 ? "default" : "secondary"}>{balance <= 0 ? "Fully paid" : pending > 0 ? "Part payment pending review" : "Payment due"}</Badge></div>
            </summary>
            <div className="mt-3 grid grid-cols-2 gap-2 border-t border-orange-200/70 pt-3 sm:grid-cols-3 dark:border-orange-900/50">
              <div><p className="text-[11px] text-muted-foreground">Verified paid</p><p className="font-semibold text-emerald-800 dark:text-emerald-300">{money(approved)}</p></div>
              <div><p className="text-[11px] text-muted-foreground">Pending review</p><p className="font-semibold text-amber-800 dark:text-amber-300">{money(pending)}</p></div>
              <div><p className="text-[11px] text-muted-foreground">Balance</p><p className="font-semibold text-slate-950 dark:text-white">{money(balance)}</p></div>
            </div>
            {row.due_date && <p className="mt-2 text-xs text-muted-foreground">Due date: {new Date(row.due_date).toLocaleDateString("en-NG")}</p>}
            <div className="mt-3 space-y-2">
              {row.payments.length ? row.payments.map((payment: any) => <div key={payment.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-card/80 p-3 text-xs"><div><p className="font-semibold">{money(amount(payment.amount))}</p><p className="mt-1 text-muted-foreground">{payment.transfer_reference || "Payment record"} · {payment.transfer_date || (payment.submitted_at ? new Date(payment.submitted_at).toLocaleDateString("en-NG") : "")}</p>{payment.admin_note && <p className="mt-1 text-muted-foreground">Bridgefort note: {payment.admin_note}</p>}</div><Badge variant={payment.status === "approved" ? "default" : payment.status === "rejected" ? "destructive" : "secondary"}>{payment.status === "approved" ? "Verified" : payment.status === "rejected" ? "Rejected" : "Awaiting review"}</Badge></div>) : <p className="text-xs text-muted-foreground">No payment has been submitted for this charge.</p>}
            </div>
          </details>;
        })}
      </CardContent>
    </Card>
    <div><h3 className="mb-3 flex items-center gap-2 text-lg font-bold text-slate-950 dark:text-white"><Clock3 className="h-5 w-5 text-violet-700 dark:text-violet-300"/> Other payments</h3><MyPaymentsSection/></div>
  </div>;
};
export default DevelopmentPaymentsTab;
