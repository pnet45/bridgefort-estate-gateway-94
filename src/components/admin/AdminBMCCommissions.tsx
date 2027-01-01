import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { toast } from '@/hooks/use-toast';
import { Coins, Loader2, RefreshCw, CheckCircle2 } from 'lucide-react';

type BmcPackage = { package_code: 'associate' | 'gold' | 'bronze'; package_name: string; price: number };

type Commission = {
  commission_id: string;
  division: 'homes' | 'agrovest' | 'travels';
  referrer_user_id: string;
  referrer_name: string | null;
  source_type: string;
  gross_customer_payment: number;
  commission_rate: number;
  commission_amount: number;
  status: 'held' | 'earned' | 'paid' | 'reversed';
  payment_reference: string | null;
  created_at: string;
  paid_at: string | null;
  payout_reference: string | null;
  withholding_tax_amount: number | null;
  administrative_fee_amount: number | null;
  net_payable_amount: number | null;
  deduction_note: string | null;
  admin_fee_approval_reference: string | null;
  disclosed_at: string | null;
};

const money = (value: number) => Number(value || 0).toLocaleString('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 2 });

export default function AdminBMCCommissions() {
  const [rows, setRows] = useState<Commission[]>([]);
  const [loading, setLoading] = useState(true);
  const [division, setDivision] = useState('all');
  const [selected, setSelected] = useState<Commission | null>(null);
  const [payoutReference, setPayoutReference] = useState('');
  const [withholdingTaxAmount, setWithholdingTaxAmount] = useState('');
  const [administrativeFeeAmount, setAdministrativeFeeAmount] = useState('');
  const [deductionNote, setDeductionNote] = useState('');
  const [adminFeeApprovalReference, setAdminFeeApprovalReference] = useState('');
  const [disclosureConfirmed, setDisclosureConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [packages, setPackages] = useState<BmcPackage[]>([]);
  const [draftPrices, setDraftPrices] = useState<Record<string, string>>({});
  const [savingPackage, setSavingPackage] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.rpc('admin_list_bmc_division_commissions_with_payouts' as never, {
      _division: division === 'all' ? null : division,
    } as never) as unknown as { data: Commission[] | null; error: { message: string } | null };
    const { data: packageData, error: packageError } = await (supabase as any)
      .from('bmc_membership_packages')
      .select('package_code,package_name,price')
      .in('package_code', ['associate','gold','bronze'])
      .order('package_name');
    if (packageError) {
      console.warn('BMC membership pricing is not available:', packageError.message);
    } else {
      const nextPackages = Array.isArray(packageData) ? packageData as BmcPackage[] : [];
      setPackages(nextPackages);
      setDraftPrices(Object.fromEntries(nextPackages.map((pkg) => [pkg.package_code, String(pkg.price)])));
    }
    if (error) {
      toast({ title: 'Unable to load BMC commissions', description: error.message, variant: 'destructive' });
      setRows([]);
    } else {
      setRows(Array.isArray(data) ? data : []);
    }
    setLoading(false);
  }, [division]);

  useEffect(() => { void load(); }, [load]);

  const totals = useMemo(() => ({
    homes: rows.filter((row) => row.division === 'homes' && row.status === 'earned').reduce((sum, row) => sum + Number(row.commission_amount), 0),
    agrovest: rows.filter((row) => row.division === 'agrovest' && row.status === 'earned').reduce((sum, row) => sum + Number(row.commission_amount), 0),
    travels: rows.filter((row) => row.division === 'travels' && row.status === 'earned').reduce((sum, row) => sum + Number(row.commission_amount), 0),
  }), [rows]);

  const savePackagePrice = async (pkg: BmcPackage) => {
    const price = Number(draftPrices[pkg.package_code]);
    if (!Number.isFinite(price) || price <= 0) {
      toast({ title: 'Invalid BMC package price', description: 'Enter a positive price in naira.', variant: 'destructive' });
      return;
    }
    setSavingPackage(pkg.package_code);
    const { error } = await (supabase as any).rpc('admin_update_bmc_membership_price', {
      _package_code: pkg.package_code,
      _price: price,
    });
    setSavingPackage(null);
    if (error) {
      toast({ title: 'Unable to update BMC package price', description: error.message, variant: 'destructive' });
      return;
    }
    toast({ title: 'BMC package price updated', description: `${pkg.package_name} is now ${money(price)}. New purchases will use this price; existing purchase snapshots remain unchanged.` });
    await load();
  };

  const markPaid = async () => {
    if (!selected || payoutReference.trim().length < 3) {
      toast({ title: 'Payout reference required', description: 'Enter the bank or payment transaction reference.', variant: 'destructive' });
      return;
    }
    const withholding = Number(withholdingTaxAmount || 0);
    const adminFee = Number(administrativeFeeAmount || 0);
    if (!Number.isFinite(withholding) || !Number.isFinite(adminFee) || withholding < 0 || adminFee < 0 || withholding + adminFee > Number(selected.commission_amount)) {
      toast({ title: 'Invalid deduction amounts', description: 'Deductions must be non-negative and cannot exceed the gross commission.', variant: 'destructive' });
      return;
    }
    if ((withholding > 0 || adminFee > 0) && deductionNote.trim().length < 5) {
      toast({ title: 'Deduction explanation required', description: 'Explain the WHT treatment and/or approved administrative fee.', variant: 'destructive' });
      return;
    }
    if (adminFee > 0 && adminFeeApprovalReference.trim().length < 3) {
      toast({ title: 'Finance approval reference required', description: 'An administrative fee requires its Finance approval reference.', variant: 'destructive' });
      return;
    }
    if (!disclosureConfirmed) {
      toast({ title: 'Partner disclosure confirmation required', description: 'Confirm the breakdown was disclosed to the BMC partner before payout.', variant: 'destructive' });
      return;
    }
    setSaving(true);
    const { data, error } = await supabase.rpc('admin_record_bmc_commission_payout' as never, {
      _commission_id: selected.commission_id,
      _payout_reference: payoutReference.trim(),
      _withholding_tax_amount: withholding,
      _administrative_fee_amount: adminFee,
      _deduction_note: deductionNote.trim() || null,
      _admin_fee_approval_reference: adminFeeApprovalReference.trim() || null,
      _disclosed_to_partner: disclosureConfirmed,
    } as never);
    setSaving(false);
    if (error) {
      toast({ title: 'Commission payout update failed', description: error.message, variant: 'destructive' });
      return;
    }
    toast({ title: 'Commission marked as paid', description: `Net payable recorded: ${money(Number(data || 0))}.` });
    setSelected(null);
    setPayoutReference('');
    setWithholdingTaxAmount('');
    setAdministrativeFeeAmount('');
    setDeductionNote('');
    setAdminFeeApprovalReference('');
    setDisclosureConfirmed(false);
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="rounded-xl bg-primary/10 p-3 text-primary"><Coins className="h-5 w-5" /></span>
          <div>
            <h2 className="text-2xl font-bold text-foreground">BMC Division Commissions</h2>
            <p className="text-sm text-muted-foreground">Manage direct-only BMC commissions across Homes, Agrovest and Travels. Legacy BH-Realtors referrals remain on their existing commission rules.</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Select value={division} onValueChange={setDivision}>
            <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All divisions</SelectItem>
              <SelectItem value="homes">Homes</SelectItem>
              <SelectItem value="agrovest">Agrovest</SelectItem>
              <SelectItem value="travels">Travels</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="outline" onClick={() => void load()} disabled={loading}><RefreshCw className="mr-2 h-4 w-4" /> Refresh</Button>
        </div>
      </div>

      <section className="rounded-2xl border border-[#d5a62d]/40 bg-card p-4 shadow-sm">
        <div className="mb-3">
          <h3 className="font-semibold text-foreground">BMC membership plan pricing</h3>
          <p className="mt-1 text-xs text-muted-foreground">Manage the separate Free, Associate, Bronze and Gold BMC catalogue. These prices do not change legacy BH-Realtors membership pricing.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {packages.map((pkg) => (
            <div key={pkg.package_code} className="rounded-xl border border-border bg-muted/20 p-3">
              <label className="text-sm font-semibold text-foreground" htmlFor={`bmc-price-${pkg.package_code}`}>{pkg.package_name}</label>
              <div className="mt-2 flex gap-2">
                <Input id={`bmc-price-${pkg.package_code}`} type="number" min="1" step="0.01" value={draftPrices[pkg.package_code] || ''} onChange={(event) => setDraftPrices((prev) => ({ ...prev, [pkg.package_code]: event.target.value }))} />
                <Button size="sm" onClick={() => void savePackagePrice(pkg)} disabled={savingPackage === pkg.package_code}>{savingPackage === pkg.package_code ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save'}</Button>
              </div>
              <p className="mt-2 text-[11px] text-muted-foreground">5% recruitment commission is calculated from the saved purchase-time price.</p>
            </div>
          ))}
          {packages.length === 0 && <p className="text-sm text-muted-foreground">BMC package pricing is not available until the membership migration is installed.</p>}
        </div>
      </section>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-sm text-muted-foreground">Homes earned · awaiting payout</p>
          <p className="mt-1 text-2xl font-bold text-foreground">{money(totals.homes)}</p>
          <p className="mt-1 text-xs text-muted-foreground">15% land and 5% house sales</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-sm text-muted-foreground">Agrovest earned · awaiting payout</p>
          <p className="mt-1 text-2xl font-bold text-foreground">{money(totals.agrovest)}</p>
          <p className="mt-1 text-xs text-muted-foreground">10% of each cleared customer instalment</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-sm text-muted-foreground">Travels earned · awaiting payout</p>
          <p className="mt-1 text-2xl font-bold text-foreground">{money(totals.travels)}</p>
          <p className="mt-1 text-xs text-muted-foreground">10% of each cleared customer instalment</p>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        {loading ? <div className="flex justify-center p-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div> : rows.length === 0 ? <p className="p-8 text-center text-sm text-muted-foreground">No BMC commission records found.</p> : (
          <table className="w-full min-w-[900px] text-sm">
            <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
              <tr><th className="p-3 text-left">BMC</th><th className="p-3 text-left">Division</th><th className="p-3 text-left">Gross customer payment</th><th className="p-3 text-left">Rate</th><th className="p-3 text-left">Gross commission</th><th className="p-3 text-left">Net payout</th><th className="p-3 text-left">Status</th><th className="p-3 text-left">Payment / payout reference</th><th className="p-3 text-right">Action</th></tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.commission_id} className="border-t border-border">
                  <td className="p-3"><p className="font-medium text-foreground">{row.referrer_name || 'BMC partner'}</p><p className="text-xs text-muted-foreground">{row.referrer_user_id.slice(0, 8)}…</p></td>
                  <td className="p-3 capitalize text-foreground">{row.division}</td>
                  <td className="p-3 text-foreground">{money(row.gross_customer_payment)}</td>
                  <td className="p-3 text-foreground">{row.commission_rate}%</td>
                  <td className="p-3 font-semibold text-foreground">{money(row.commission_amount)}</td>
                  <td className="p-3 text-foreground">{row.status === 'paid' && row.net_payable_amount !== null ? money(row.net_payable_amount) : '—'}</td>
                  <td className="p-3"><Badge variant="outline">{row.status}</Badge></td>
                  <td className="p-3 text-xs text-muted-foreground">{row.payout_reference || row.payment_reference || '—'}</td>
                  <td className="p-3 text-right">{row.status === 'earned' ? <Button size="sm" onClick={() => { setSelected(row); setPayoutReference(''); setWithholdingTaxAmount(''); setAdministrativeFeeAmount(''); setDeductionNote(''); setAdminFeeApprovalReference(''); setDisclosureConfirmed(false); }}><CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Record payout</Button> : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <Dialog open={Boolean(selected)} onOpenChange={(open) => { if (!open && !saving) setSelected(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Confirm BMC commission payout</DialogTitle></DialogHeader>
          {selected && <div className="space-y-3">
            <p className="text-sm text-muted-foreground">Gross commission: {money(selected.commission_amount)} for {selected.referrer_name || 'this BMC'} ({selected.division}). Enter only Finance-approved deductions and confirm that the full breakdown has already been disclosed to the partner.</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <Input type="number" min="0" step="0.01" value={withholdingTaxAmount} onChange={(event) => setWithholdingTaxAmount(event.target.value)} placeholder="WHT amount (₦)" />
              <Input type="number" min="0" step="0.01" value={administrativeFeeAmount} onChange={(event) => setAdministrativeFeeAmount(event.target.value)} placeholder="Approved admin fee (₦)" />
              <Input value={adminFeeApprovalReference} onChange={(event) => setAdminFeeApprovalReference(event.target.value)} maxLength={120} placeholder="Admin fee Finance approval reference (if applicable)" />
              <Input value={payoutReference} onChange={(event) => setPayoutReference(event.target.value)} maxLength={120} placeholder="Bank transfer / payout reference" />
            </div>
            <Textarea value={deductionNote} onChange={(event) => setDeductionNote(event.target.value)} maxLength={1000} rows={2} placeholder="Explain the WHT treatment and/or approved administrative fee (required when deductions apply)" />
            <label className="flex items-start gap-2 text-xs text-muted-foreground">
              <input type="checkbox" checked={disclosureConfirmed} onChange={(event) => setDisclosureConfirmed(event.target.checked)} className="mt-0.5 h-4 w-4 rounded border-border" />
              I confirm the gross commission, WHT, approved admin fee and net payable breakdown was disclosed to the BMC partner before payout.
            </label>
            <p className="text-xs text-muted-foreground">No WHT rate or administrative-fee amount is assumed by the system. An administrative fee requires a Finance approval reference.</p>
          </div>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setSelected(null)} disabled={saving}>Cancel</Button>
            <Button onClick={() => void markPaid()} disabled={saving || payoutReference.trim().length < 3 || !disclosureConfirmed}>{saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} Record disclosed payout</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
