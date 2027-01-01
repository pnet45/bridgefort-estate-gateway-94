import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/auth';
import { initializePayment } from '@/integrations/paystack/client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { toast } from '@/hooks/use-toast';
import { Crown, ShieldCheck, Loader2, RefreshCw, LockKeyhole } from 'lucide-react';

type BmcPlan = { package_code: 'free' | 'associate' | 'gold' | 'bronze'; package_name: string; price: number; sort_order: number };
type MembershipSummary = { package_code: string; package_name: string; locked_commission: number; earned_commission: number; paid_commission: number; recruitment_count: number };

const naira = (value: number) => `₦${Number(value || 0).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function BMCMembershipPlans() {
  const { user } = useAuth();
  const [plans, setPlans] = useState<BmcPlan[]>([]);
  const [summary, setSummary] = useState<MembershipSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [planResult, summaryResult] = await Promise.all([
      (supabase as any).from('bmc_membership_packages').select('package_code,package_name,price,sort_order').eq('is_active', true).order('sort_order'),
      (supabase as any).rpc('get_my_bmc_membership_summary'),
    ]);
    if (planResult.error) {
      console.warn('BMC membership plans are not available:', planResult.error.message);
      setPlans([]);
    } else {
      setPlans(Array.isArray(planResult.data) ? planResult.data : []);
    }
    if (summaryResult.error) {
      console.warn('BMC membership summary is not available:', summaryResult.error.message);
      setSummary(null);
    } else {
      setSummary(Array.isArray(summaryResult.data) ? summaryResult.data[0] || null : null);
    }
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const purchase = async (plan: BmcPlan) => {
    if (!user?.email || plan.package_code === 'free' || plan.price <= 0) return;
    setBusy(plan.package_code);
    try {
      const { data, error } = await (supabase as any).rpc('create_bmc_membership_purchase', {
        _package_code: plan.package_code,
      });
      if (error) throw error;
      const purchaseRow = Array.isArray(data) ? data[0] : data;
      if (!purchaseRow?.paystack_reference || !Number(purchaseRow.amount)) {
        throw new Error('The BMC payment record could not be prepared.');
      }
      const pay = await initializePayment({
        email: user.email,
        amount: Number(purchaseRow.amount),
        reference: purchaseRow.paystack_reference,
        currency: 'NGN',
        callback_url: `${window.location.origin}/payment-success?bmc_membership=1`,
        metadata: {
          customer_name: user.email,
          purchase_type: 'bmc_membership',
          package_code: plan.package_code,
        },
      });
      if (pay?.data?.authorization_url) {
        window.location.href = pay.data.authorization_url;
      } else {
        throw new Error('Paystack did not return a payment link.');
      }
    } catch (error: any) {
      toast({ title: 'Unable to start BMC plan payment', description: error?.message || 'Please try again.', variant: 'destructive' });
      setBusy(null);
    }
  };

  const currentPlan = summary?.package_code || 'free';

  return (
    <section id="bmc-membership" className="scroll-mt-28 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[.18em] text-[#b98719]">BMC membership</p>
          <h2 className="mt-1 text-xl font-semibold text-foreground">Choose your partner plan</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">Every BMC starts on Free. Upgrade to Associate, Bronze or Gold to unlock your eligible direct recruitment commission balance.</p>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={() => void load()} disabled={loading}>
          {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />} Refresh
        </Button>
      </div>

      {summary && (
        <Card className="overflow-hidden rounded-2xl border-[#d5a62d]/40 bg-card shadow-sm">
          <CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
            <div><p className="text-xs text-muted-foreground">Current BMC plan</p><p className="mt-1 font-semibold text-foreground">{summary.package_name}</p></div>
            <div><p className="text-xs text-muted-foreground">Recruitment commission · locked</p><p className="mt-1 font-semibold text-amber-700 dark:text-amber-300">{naira(Number(summary.locked_commission))}</p></div>
            <div><p className="text-xs text-muted-foreground">Recruitment commission · earned</p><p className="mt-1 font-semibold text-emerald-700 dark:text-emerald-300">{naira(Number(summary.earned_commission))}</p></div>
            <div><p className="text-xs text-muted-foreground">Direct recruits</p><p className="mt-1 font-semibold text-foreground">{Number(summary.recruitment_count || 0).toLocaleString()}</p></div>
          </CardContent>
        </Card>
      )}

      {loading ? (
        <div className="flex items-center gap-2 rounded-xl border border-border p-5 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading BMC plans…</div>
      ) : plans.length === 0 ? (
        <div className="rounded-xl border border-border p-5 text-sm text-muted-foreground">BMC membership plans are not available in this environment yet.</div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {plans.map((plan) => {
            const isCurrent = currentPlan === plan.package_code;
            const paid = plan.package_code !== 'free';
            const configured = !paid || Number(plan.price) > 0;
            return (
              <Card key={plan.package_code} className={`relative overflow-hidden rounded-2xl border bg-card shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md ${isCurrent ? 'border-[#d5a62d] ring-1 ring-[#d5a62d]/30' : 'border-border'}`}>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-base text-foreground">{plan.package_name}</CardTitle>
                    {isCurrent ? <Badge className="bg-[#e0b43f] text-[#2b1232]">Current plan</Badge> : paid ? <Crown className="h-4 w-4 text-[#b98719]" /> : <ShieldCheck className="h-4 w-4 text-muted-foreground" />}
                  </div>
                  <p className="text-2xl font-bold text-foreground">{paid ? configured ? naira(Number(plan.price)) : 'Price pending' : 'Free'}</p>
                </CardHeader>
                <CardContent className="space-y-3">
                  <p className="min-h-10 text-xs leading-5 text-muted-foreground">{paid ? '5% direct recruitment commission on each qualifying completed package purchase.' : 'Start here as a new BMC partner. Recruitment commissions remain locked while you are on Free.'}</p>
                  {isCurrent ? (
                    <Button type="button" variant="outline" className="w-full" disabled><ShieldCheck className="mr-2 h-4 w-4" /> Active plan</Button>
                  ) : !paid ? (
                    <Button type="button" variant="outline" className="w-full" disabled>Default plan</Button>
                  ) : configured ? (
                    <Button type="button" className="w-full bg-[#4a245c] text-white hover:bg-[#5b2e70]" onClick={() => void purchase(plan)} disabled={!!busy || !user?.email}>
                      {busy === plan.package_code ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Crown className="mr-2 h-4 w-4" />} Upgrade plan
                    </Button>
                  ) : (
                    <Button type="button" variant="outline" className="w-full" disabled><LockKeyhole className="mr-2 h-4 w-4" /> Awaiting admin price</Button>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
      <p className="text-xs leading-5 text-muted-foreground">Recruitment commission is separate from Homes, Travels and Agrovest sales commission. A Free-plan recruiter’s eligible 5% earnings remain locked until the recruiter upgrades to any paid BMC plan; they then become earned, subject to normal payout approval. Package prices are set by Bridgefort administrators.</p>
    </section>
  );
}
