
import React, { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/contexts/auth";
import { estimatePayoffPeriods, frequencyMeta } from "@/data/fiveKDailyPromo";
import BankTransferSubmission from "@/components/dashboard/BankTransferSubmission";

const PLAN_LABELS: Record<string, string> = {
  "outright": "Outright",
  "1-3": "1-3 Months",
  "4-6": "4-6 Months",
  "7-12": "7-12 Months",
};

// Payments are only final once an admin approves them, so surface the
// approval stage clearly instead of a raw database status string.
const STATUS_LABELS: Record<string, string> = {
  pending: "Pending payment",
  awaiting_approval: "Awaiting admin approval",
  approved: "Approved",
  active: "Approved — active",
  completed: "Completed",
  success: "Completed",
  rejected: "Rejected by admin",
};

const StatusBadge: React.FC<{ status?: string | null }> = ({ status }) => {
  const key = String(status || "pending").toLowerCase();
  const cls =
    key === "rejected"
      ? "bg-destructive/15 text-destructive border-destructive/30"
      : key === "awaiting_approval" || key === "pending"
        ? "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30"
        : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30";
  return <Badge variant="outline" className={cls}>{STATUS_LABELS[key] || key}</Badge>;
};

const MyPaymentsSection: React.FC = () => {
  const { user } = useAuth();
  const [payments, setPayments] = useState<any[]>([]);
  const [docPayments, setDocPayments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const formatCountdown = (days: number) => {
    if (days <= 0) return 'Complete';
    if (days < 14) return `${days} day${days === 1 ? '' : 's'}`;
    if (days < 60) return `${Math.round(days / 7)} weeks`;
    return `${Math.round(days / 30)} months`;
  };

  useEffect(() => {
    let cancelled = false;

    async function fetchPayments() {
      if (!user) { setLoading(false); return; }
      setLoadError("");

      const [{ data: normal, error: err1 }, { data: docs, error: err2 }] = await Promise.all([
        supabase
          .from("payments")
          .select("*")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false }),
        supabase
          .from("estate_documentation_payments")
          .select("*, estate:estate_id(name, location)")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false })
      ]);

      if (!cancelled) {
        setPayments(normal || []);
        setDocPayments(docs || []);
        if (err1 || err2) setLoadError("Some payment records could not be loaded. Refresh the page to try again.");
        setLoading(false);
      }
    }

    fetchPayments();

    const channel = supabase.channel(`payments-dashboard-${user?.id ?? 'anon'}`);
    channel
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'payments',
          filter: user ? `user_id=eq.${user.id}` : undefined,
        },
        () => {
          fetchPayments();
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [user]);

  if (loading) {
    return <div>Loading My Payments...</div>;
  }

  if (!payments.length && !docPayments.length) {
    return (
      <div className="space-y-4">
        <Card>
          <CardHeader><CardTitle>My Payments</CardTitle></CardHeader>
          <CardContent>{loadError ? <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100">{loadError}</div> : <p className="text-muted-foreground">No payment records found.</p>}</CardContent>
        </Card>
        <BankTransferSubmission />
      </div>
    );
  }

  const promoPlans = payments.filter((pm) => {
    const planType = String(pm.plan_type || '').toLowerCase();
    return planType === 'daily' || planType === 'weekly' || planType === 'monthly' || String(pm.property_id || '').startsWith('5k-daily-');
  });

  const standardPayments = payments.filter((pm) => !promoPlans.includes(pm));

  return (
    <div className="space-y-4">
    <Card>
      <CardHeader>
        <CardTitle>My Payments</CardTitle>
      </CardHeader>
      <CardContent>
        {loadError && <div role="alert" className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100">{loadError}</div>}
        <div className="space-y-4">
          {promoPlans.length > 0 && (
            <>
              <div className="font-bold pb-2">5K Daily Promo Plans</div>
              {promoPlans.map((pm) => {
                const totalAmount = Number(pm.total_amount || 0);
                const amountPaid = Number(pm.amount_paid || 0);
                const balance = Math.max(0, totalAmount - amountPaid);
                const progressPct = totalAmount > 0 ? Math.min(100, (amountPaid / totalAmount) * 100) : 0;
                const planType = String(pm.plan_type || 'daily').toLowerCase();
                const meta = frequencyMeta[planType as keyof typeof frequencyMeta] || frequencyMeta.daily;
                const installmentAmount = Number(pm.promo_installment_amount || 5000);
                const { installments, totalDays } = estimatePayoffPeriods(balance, planType as any, installmentAmount);
                const isComplete = balance <= 0;

                return (
                  <div key={pm.id} className={`p-4 border rounded-lg ${isComplete ? 'border-green-300 bg-green-50/70' : 'border-purple-200 bg-purple-50/60'} flex flex-col md:flex-row md:items-center justify-between gap-3`}>
                    <div>
                      <div className="font-semibold text-purple-900">
                        {pm.promo_estate_slug ? pm.promo_estate_slug.replace(/-/g, ' ') : pm.property_id}
                      </div>
                      <div className="text-xs text-muted-foreground">Plan: {meta.label}</div>
                      <div className="text-xs text-muted-foreground"><StatusBadge status={pm.status || 'active'} /></div>
                      <div className="mt-2 w-full h-2 rounded bg-white/70">
                        <div className="h-2 rounded bg-purple-700 transition-all" style={{ width: `${progressPct}%` }}></div>
                      </div>
                      <div className="text-xs mt-1 text-muted-foreground">{progressPct.toFixed(0)}% complete</div>
                    </div>
                    <div className="text-sm space-y-1">
                      <div className="font-bold">Total: ₦{totalAmount.toLocaleString()}</div>
                      <div className="text-green-700">Paid: ₦{amountPaid.toLocaleString()}</div>
                      <div className="text-red-700">Balance remaining: ₦{balance.toLocaleString()}</div>
                      <div className="text-muted-foreground">{formatCountdown(totalDays)} remaining</div>
                      <div className="text-muted-foreground">{installments} {meta.unitLabel}{installments === 1 ? '' : 's'} left</div>
                    </div>
                  </div>
                );
              })}
            </>
          )}

          {/* Estate Documentation Payments */}
          {docPayments.length > 0 && (
            <>
              <div className="font-bold pb-2">Documentation Payments</div>
              {docPayments.map((doc) => (
                <div
                  key={doc.id}
                  className="p-4 border rounded-lg bg-estate-purpleLight/20 flex flex-col md:flex-row md:items-center justify-between gap-3"
                >
                  <div>
                    <div className="font-semibold text-estate-blue">
                      Estate: {doc.estate?.name || doc.estate_id}
                    </div>
                    <div className="text-xs text-muted-foreground">{doc.estate?.location}</div>
                  </div>
                  <div>
                    <div className="font-bold">
                      Documentation Fee: ₦{Number(doc.amount).toLocaleString()}
                    </div>
                    <div>
                      <StatusBadge status={doc.status} />
                    </div>
                  </div>
                </div>
              ))}
            </>
          )}

          {/* Regular Estate Payments */}
          {standardPayments.map((pm) => {
            // Calculate progress
            const totalPayments = Math.max(0, Number(pm.months) || 0);
            const totalAmount = Math.max(0, Number(pm.total_amount) || 0);
            const amountPaid = Math.max(0, Number(pm.amount_paid) || 0);
            const monthlyPayment = totalPayments > 0 ? Math.ceil(totalAmount / totalPayments) : 0;
            const paidPayments = monthlyPayment > 0 ? Math.floor(amountPaid / monthlyPayment) : 0;
            const percentPaid = totalAmount > 0 ? Math.min(100, Math.max(0, Math.round((amountPaid / totalAmount) * 100))) : 0;
            return (
              <div
                key={pm.id}
                className="p-4 border rounded-lg glass-card flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div>
                  <div className="font-semibold text-estate-blue">
                    Property: {pm.property_id}
                  </div>
                  <div className="text-xs">Plan: {PLAN_LABELS[pm.plan_type] || pm.plan_type}</div>
                  <div className="text-xs">Tenor: {pm.months} month(s)</div>
                  {pm.plan_type !== "outright" && (
                    <div className="mt-2">
                      <div className="w-full h-2 rounded bg-muted">
                        <div
                          className="h-2 rounded bg-estate-blue transition-all"
                          style={{ width: percentPaid + '%' }}
                        ></div>
                      </div>
                      <div className="text-xs mt-1 text-muted-foreground">
                        {paidPayments} of {totalPayments} payments completed
                      </div>
                    </div>
                  )}
                </div>
                <div>
                  <div className="font-bold">Total: ₦{Number(pm.total_amount).toLocaleString()}</div>
                  <div className="text-sm text-green-700">Paid: ₦{Number(pm.amount_paid).toLocaleString()}</div>
                  <div className="text-sm text-red-700">Balance: ₦{Number(pm.balance).toLocaleString()}</div>
                  <div>
                    <StatusBadge status={pm.status} />
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </CardContent>
    </Card>
    <BankTransferSubmission />
    </div>
  );
};

export default MyPaymentsSection;
