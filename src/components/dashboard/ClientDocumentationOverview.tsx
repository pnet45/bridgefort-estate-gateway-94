import React, { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { FileCheck2, MapPinned, Files, CircleCheck, Clock3 } from "lucide-react";

type Summary = { estates: number; plots: number; issued: number; verified: number; pending: number };

const cards = [
  { key: "estates", label: "Estates subscribed", icon: MapPinned, tone: "violet" },
  { key: "plots", label: "Plots subscribed", icon: Files, tone: "blue" },
  { key: "issued", label: "Documents issued", icon: FileCheck2, tone: "emerald" },
  { key: "verified", label: "Payments verified", icon: CircleCheck, tone: "green" },
  { key: "pending", label: "Payments pending", icon: Clock3, tone: "amber" },
] as const;

const styles: Record<string, string> = {
  violet: "border-violet-200 bg-violet-50 text-violet-950 dark:border-violet-900/60 dark:bg-violet-950/40 dark:text-violet-100",
  blue: "border-sky-200 bg-sky-50 text-sky-950 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-100",
  emerald: "border-emerald-200 bg-emerald-50 text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-100",
  green: "border-green-200 bg-green-50 text-green-950 dark:border-green-900/60 dark:bg-green-950/40 dark:text-green-100",
  amber: "border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-100",
};

const ClientDocumentationOverview: React.FC = () => {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const { data: properties, error: propertyError } = await supabase
          .from("my_properties")
          .select("order_id, plot_id, item_property_id, quantity");
        if (propertyError) throw propertyError;
        const rows = properties || [];
        const estateIds = [...new Set(rows.map((row: any) => row.item_property_id).filter(Boolean))];
        const orderIds = [...new Set(rows.map((row: any) => row.order_id).filter(Boolean))];
        const plots = new Set(rows.filter((row: any) => row.plot_id).map((row: any) => `${row.item_property_id}:${row.plot_id}`));
        const plotCount = plots.size || rows.reduce((total: number, row: any) => total + Number(row.quantity || 0), 0);
        const [paymentsResult, documentsResult] = await Promise.all([
          estateIds.length
            ? supabase.from("estate_documentation_payments").select("amount,status,order_id").in("estate_id", estateIds)
            : Promise.resolve({ data: [], error: null }),
          orderIds.length
            ? supabase.from("transaction_documents").select("id").in("order_id", orderIds).eq("status", "sent")
            : Promise.resolve({ data: [], error: null }),
        ]);
        if (paymentsResult.error || documentsResult.error) throw new Error("Documentation summary unavailable");
        const payments = (paymentsResult.data || []).filter((payment: any) => !payment.order_id || orderIds.includes(payment.order_id));
        const isPaid = (status: string) => ["approved", "paid", "completed", "success"].includes(String(status || "").toLowerCase());
        const verified = payments.filter((payment: any) => isPaid(payment.status)).length;
        const pending = payments.filter((payment: any) => !isPaid(payment.status) && !["rejected", "cancelled"].includes(String(payment.status || "").toLowerCase())).length;
        if (active) setSummary({ estates: estateIds.length, plots: plotCount, issued: (documentsResult.data || []).length, verified, pending });
      } catch {
        if (active) setSummary(null);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, []);

  return (
    <section aria-label="Documentation standing summary" className="mb-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-5">
      {cards.map(({ key, label, icon: Icon, tone }) => (
        <div key={key} className={`min-w-0 rounded-2xl border px-3 py-3 shadow-[3px_3px_10px_rgba(35,25,55,0.07)] sm:px-3.5 ${styles[tone]}`}>
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold leading-tight opacity-80 sm:text-xs">{label}</p>
            <Icon className="h-4 w-4 shrink-0 opacity-80" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-extrabold tabular-nums leading-none">{loading ? "—" : summary ? summary[key] : "—"}</p>
        </div>
      ))}
    </section>
  );
};

export default ClientDocumentationOverview;
