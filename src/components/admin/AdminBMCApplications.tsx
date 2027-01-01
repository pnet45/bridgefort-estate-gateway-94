import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { toast } from '@/hooks/use-toast';
import { RefreshCw, Loader2, CheckCircle2, XCircle, RotateCcw, ShieldAlert, History, Coins, Search, ChevronDown, ChevronRight, UserRound } from 'lucide-react';
import AdminBMCShareApprovals from '@/components/admin/AdminBMCShareApprovals';

type AuditEvent = { audit_id: string; event_type: string; previous_status: string | null; new_status: string; actor_user_id: string | null; review_note: string | null; created_at: string; };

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

type Application = {
  id: string;
  user_id: string;
  division: 'homes' | 'travels' | 'agrovest';
  application_status: 'pending_review' | 'referral_only' | 'legacy_existing' | 'approved' | 'rejected' | 'suspended' | 'withdrawn';
  requested_at: string;
  reviewed_at: string | null;
  review_note: string | null;
  first_name: string | null;
  last_name: string | null;
  referral_code: string | null;
  agreement_version: string | null;
  agreement_accepted_at: string | null;
  privacy_notice_acknowledged: boolean | null;
  email: string | null;
  phone_number: string | null;
};

const divisionNames = {
  homes: 'Bridgefort Homes',
  travels: 'Bridgefort Travels',
  agrovest: 'Bridgefort Agrovest',
};

const statusNames: Record<Application['application_status'], string> = {
  pending_review: 'Pending review',
  referral_only: 'Referral attribution only',
  legacy_existing: 'Legacy BH-Realtors',
  approved: 'Approved',
  rejected: 'Rejected',
  suspended: 'Suspended',
  withdrawn: 'Withdrawn',
};

export default function AdminBMCApplications({ canManage }: { canManage: boolean }) {
  const [rows, setRows] = useState<Application[]>([]);
  const [profilePictures, setProfilePictures] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [auditByApplication, setAuditByApplication] = useState<Record<string, AuditEvent[]>>({});
  const [expandedAuditId, setExpandedAuditId] = useState<string | null>(null);
  const [auditLoadingId, setAuditLoadingId] = useState<string | null>(null);
  const [commissions, setCommissions] = useState<Commission[]>([]);
  const [commissionLoading, setCommissionLoading] = useState(false);
  const [payoutReferences, setPayoutReferences] = useState<Record<string, string>>({});
  const [withholdingTaxAmounts, setWithholdingTaxAmounts] = useState<Record<string, string>>({});
  const [administrativeFeeAmounts, setAdministrativeFeeAmounts] = useState<Record<string, string>>({});
  const [deductionNotes, setDeductionNotes] = useState<Record<string, string>>({});
  const [adminFeeApprovalReferences, setAdminFeeApprovalReferences] = useState<Record<string, string>>({});
  const [payoutDisclosureConfirmations, setPayoutDisclosureConfirmations] = useState<Record<string, boolean>>({});
  const [reversalReasons, setReversalReasons] = useState<Record<string, string>>({});
  const [expandedPartnerId, setExpandedPartnerId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.rpc('admin_list_bmc_division_applications' as never, {} as never) as unknown as {
      data: Array<Omit<Application, 'id'> & { application_id: string }> | null;
      error: { message: string } | null;
    };
    if (error) {
      console.error('BMC application queue failed:', error);
      toast({ title: 'Unable to load BMC applications', description: 'Confirm the BMC database migration has been applied and that you have approval permissions.', variant: 'destructive' });
      setRows([]);
    } else {
      const nextRows = Array.isArray(data) ? data.map((row) => ({ ...row, id: row.application_id })) as Application[] : [];
      setRows(nextRows);
      const userIds = [...new Set(nextRows.map(row => row.user_id))];
      if (userIds.length) {
        const { data: pictures, error: pictureError } = await supabase.from('profiles')
          .select('id,profile_picture_url')
          .in('id', userIds);
        if (pictureError) console.warn('BMC profile pictures could not be loaded:', pictureError.message);
        else setProfilePictures(Object.fromEntries((pictures || []).map(profile => [profile.id, profile.profile_picture_url || ''])));
      } else setProfilePictures({});
    }
    if (canManage) {
      setCommissionLoading(true);
      const { data: commissionData, error: commissionError } = await supabase.rpc('admin_list_bmc_division_commissions_with_payouts' as never, { _division: null } as never) as unknown as {
        data: Commission[] | null;
        error: { message: string } | null;
      };
      if (commissionError) {
        console.error('BMC commission ledger failed:', commissionError);
        toast({ title: 'Unable to load BMC commissions', description: 'Check BMC commission management permission and migration status.', variant: 'destructive' });
        setCommissions([]);
      } else {
        setCommissions(Array.isArray(commissionData) ? commissionData : []);
      }
      setCommissionLoading(false);
    }
    setLoading(false);
  }, [canManage]);

  useEffect(() => { void load(); }, [load]);

  const toggleAudit = async (applicationId: string) => {
    if (expandedAuditId === applicationId) { setExpandedAuditId(null); return; }
    setExpandedAuditId(applicationId);
    if (auditByApplication[applicationId]) return;
    setAuditLoadingId(applicationId);
    const { data, error } = await supabase.rpc('admin_list_bmc_division_audit' as never, { _application_id: applicationId } as never) as unknown as { data: AuditEvent[] | null; error: { message: string } | null };
    if (error) {
      console.error('BMC audit history failed:', error);
      toast({ title: 'Unable to load review history', description: 'Check your approval permission and try again.', variant: 'destructive' });
      setExpandedAuditId(null);
    } else {
      setAuditByApplication((current) => ({ ...current, [applicationId]: Array.isArray(data) ? data : [] }));
    }
    setAuditLoadingId(null);
  };

  const changeStatus = async (application: Application, nextStatus: Application['application_status']) => {
    const reviewNote = (reviewNotes[application.id] || '').trim();
    if ((nextStatus === 'rejected' || nextStatus === 'suspended') && !reviewNote) {
      toast({ title: 'Review reason required', description: 'Record a reason before rejecting or suspending a BMC application.', variant: 'destructive' });
      return;
    }
    setSavingId(application.id);
    const { error } = await supabase.rpc('admin_review_bmc_division_application' as never, {
      _application_id: application.id,
      _decision: nextStatus,
      _review_note: reviewNote || null,
    } as never);
    if (error) {
      console.error('BMC application status update failed:', error);
      toast({ title: 'Status update failed', description: 'The server rejected this change. Check your approval permission and try again.', variant: 'destructive' });
    } else {
      toast({ title: 'BMC application updated', description: `${divisionNames[application.division]} status changed to ${statusNames[nextStatus]}.` });
      setAuditByApplication((current) => { const next = { ...current }; delete next[application.id]; return next; });
      setReviewNotes((current) => ({ ...current, [application.id]: '' }));
      await load();
    }
    setSavingId(null);
  };

  const markCommissionPaid = async (commission: Commission) => {
    const id = commission.commission_id;
    const payoutReference = (payoutReferences[id] || '').trim();
    const withholdingTaxAmount = Number(withholdingTaxAmounts[id] || 0);
    const administrativeFeeAmount = Number(administrativeFeeAmounts[id] || 0);
    const deductionNote = (deductionNotes[id] || '').trim();
    const adminFeeApprovalReference = (adminFeeApprovalReferences[id] || '').trim();
    if (payoutReference.length < 3) {
      toast({ title: 'Payout reference required', description: 'Enter the verified bank transfer or payout reference.', variant: 'destructive' });
      return;
    }
    if (!Number.isFinite(withholdingTaxAmount) || !Number.isFinite(administrativeFeeAmount) || withholdingTaxAmount < 0 || administrativeFeeAmount < 0) {
      toast({ title: 'Invalid deduction amount', description: 'WHT and administrative fee must be zero or positive amounts.', variant: 'destructive' });
      return;
    }
    if (withholdingTaxAmount + administrativeFeeAmount > Number(commission.commission_amount)) {
      toast({ title: 'Deductions exceed commission', description: 'The net payable amount cannot be negative.', variant: 'destructive' });
      return;
    }
    if ((withholdingTaxAmount > 0 || administrativeFeeAmount > 0) && deductionNote.length < 5) {
      toast({ title: 'Deduction explanation required', description: 'Explain the approved tax treatment and/or administrative fee.', variant: 'destructive' });
      return;
    }
    if (administrativeFeeAmount > 0 && adminFeeApprovalReference.length < 3) {
      toast({ title: 'Admin fee approval required', description: 'Enter the Finance approval reference for this administrative fee.', variant: 'destructive' });
      return;
    }
    if (!payoutDisclosureConfirmations[id]) {
      toast({ title: 'Partner disclosure confirmation required', description: 'Confirm that the gross commission and deduction breakdown has been disclosed to the BMC before payout.', variant: 'destructive' });
      return;
    }
    const { data, error } = await supabase.rpc('admin_record_bmc_commission_payout' as never, {
      _commission_id: id,
      _payout_reference: payoutReference,
      _withholding_tax_amount: withholdingTaxAmount,
      _administrative_fee_amount: administrativeFeeAmount,
      _deduction_note: deductionNote || null,
      _admin_fee_approval_reference: adminFeeApprovalReference || null,
      _disclosed_to_partner: true,
    } as never);
    if (error) {
      toast({ title: 'Commission payout update failed', description: error.message, variant: 'destructive' });
      return;
    }
    toast({ title: 'Commission marked as paid', description: `Net payable recorded: ${Number(data || 0).toLocaleString('en-NG', { style: 'currency', currency: 'NGN' })}.` });
    setPayoutReferences((current) => ({ ...current, [id]: '' }));
    setWithholdingTaxAmounts((current) => ({ ...current, [id]: '' }));
    setAdministrativeFeeAmounts((current) => ({ ...current, [id]: '' }));
    setDeductionNotes((current) => ({ ...current, [id]: '' }));
    setAdminFeeApprovalReferences((current) => ({ ...current, [id]: '' }));
    setPayoutDisclosureConfirmations((current) => ({ ...current, [id]: false }));
    await load();
  };

  const reverseCommission = async (commission: Commission) => {
    const reason = (reversalReasons[commission.commission_id] || '').trim();
    if (reason.length < 5) {
      toast({ title: 'Reversal reason required', description: 'Record the verified refund or cancellation reason.', variant: 'destructive' });
      return;
    }
    const { error } = await supabase.rpc('admin_reverse_bmc_division_commission' as never, {
      _commission_id: commission.commission_id,
      _reason: reason,
    } as never);
    if (error) {
      toast({ title: 'Commission reversal failed', description: error.message, variant: 'destructive' });
      return;
    }
    toast({ title: 'Commission reversed', description: 'The reversal reason is recorded in the commission ledger.' });
    setReversalReasons((current) => ({ ...current, [commission.commission_id]: '' }));
    await load();
  };

  const groupedPartners = rows.reduce<Record<string, Application[]>>((groups, row) => {
    (groups[row.user_id] ||= []).push(row);
    return groups;
  }, {});
  const partnerEntries = Object.entries(groupedPartners).filter(([userId, apps]) => {
    const query = searchTerm.trim().toLowerCase();
    const name = apps.map(item => [item.first_name, item.last_name].filter(Boolean).join(' ')).join(' ').toLowerCase();
    const code = apps.map(item => item.referral_code || '').join(' ').toLowerCase();
    return !query || userId.toLowerCase().includes(query) || name.includes(query) || code.includes(query);
  });
  const pending = rows.filter((row) => row.application_status === 'pending_review').length;
  const approved = rows.filter((row) => row.application_status === 'approved').length;

  return (
    <div className="space-y-6">
      <AdminBMCShareApprovals canManage={canManage} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-foreground">BMC Division Applications</h2>
          <p className="mt-1 text-sm text-muted-foreground">Review each division independently. Decisions are recorded in a restricted audit trail.</p>
        </div>
        <Button variant="outline" onClick={() => void load()} disabled={loading}>
          {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />} Refresh
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">BMC partner accounts</CardTitle></CardHeader><CardContent><p className="text-3xl font-bold text-foreground">{Object.keys(groupedPartners).length}</p></CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">Awaiting review</CardTitle></CardHeader><CardContent><p className="text-3xl font-bold text-amber-600">{pending}</p></CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">Approved divisions</CardTitle></CardHeader><CardContent><p className="text-3xl font-bold text-emerald-600">{approved}</p></CardContent></Card>
      </div>

      {canManage && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Coins className="h-5 w-5" /> BMC Division Commissions</CardTitle>
            <p className="text-sm text-muted-foreground">Homes, Agrovest and Travels use the unified BMC referral identity and commission ledger. Referrals are attributed immediately; commissions remain held until central KYC and the relevant division approval are complete. Legacy BH-Realtors referral codes and historical commission records remain preserved.</p>
          </CardHeader>
          <CardContent>
            {commissionLoading ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading commission ledger…</div>
            ) : commissions.length === 0 ? (
              <p className="rounded-lg bg-muted/40 p-3 text-sm text-muted-foreground">No Agrovest or Travels commissions have been earned yet.</p>
            ) : (
              <div className="space-y-3">
                {commissions.map((commission) => (
                  <div key={commission.commission_id} className="rounded-xl border border-border p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold text-foreground">{commission.referrer_name || ('BMC ' + commission.referrer_user_id.slice(0, 8))} · <span className="capitalize">{commission.division}</span></p>
                        <p className="mt-1 text-xs text-muted-foreground">Customer payment: {Number(commission.gross_customer_payment).toLocaleString('en-NG', { style: 'currency', currency: 'NGN' })} · {commission.commission_rate}% direct commission</p>
                        <p className="mt-1 text-xs text-muted-foreground">Payment reference: {commission.payment_reference || 'Not supplied'} · {new Date(commission.created_at).toLocaleString()}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-lg font-bold text-foreground">{Number(commission.commission_amount).toLocaleString('en-NG', { style: 'currency', currency: 'NGN' })}</p>
                        <Badge variant="outline">{commission.status}</Badge>
                      </div>
                    </div>
                    {commission.status === 'earned' && (
                      <div className="mt-4 space-y-3">
                        <div className="grid gap-2 sm:grid-cols-2">
                          <Input type="number" min="0" step="0.01" value={withholdingTaxAmounts[commission.commission_id] || ''} onChange={(event) => setWithholdingTaxAmounts((current) => ({ ...current, [commission.commission_id]: event.target.value }))} placeholder="WHT amount (₦)" />
                          <Input type="number" min="0" step="0.01" value={administrativeFeeAmounts[commission.commission_id] || ''} onChange={(event) => setAdministrativeFeeAmounts((current) => ({ ...current, [commission.commission_id]: event.target.value }))} placeholder="Approved admin fee (₦)" />
                          <Input value={adminFeeApprovalReferences[commission.commission_id] || ''} onChange={(event) => setAdminFeeApprovalReferences((current) => ({ ...current, [commission.commission_id]: event.target.value }))} placeholder="Admin fee Finance approval reference (if applicable)" maxLength={120} />
                          <Input value={payoutReferences[commission.commission_id] || ''} onChange={(event) => setPayoutReferences((current) => ({ ...current, [commission.commission_id]: event.target.value }))} placeholder="Verified payout reference" maxLength={120} />
                        </div>
                        <Textarea value={deductionNotes[commission.commission_id] || ''} onChange={(event) => setDeductionNotes((current) => ({ ...current, [commission.commission_id]: event.target.value }))} placeholder="Explain WHT treatment and/or approved administrative fee (required when deductions apply)" rows={2} maxLength={1000} />
                        <label className="flex items-start gap-2 text-xs text-muted-foreground">
                          <input type="checkbox" checked={Boolean(payoutDisclosureConfirmations[commission.commission_id])} onChange={(event) => setPayoutDisclosureConfirmations((current) => ({ ...current, [commission.commission_id]: event.target.checked }))} className="mt-0.5 h-4 w-4 rounded border-border" />
                          I confirm the gross commission, WHT, approved admin fee and net payable breakdown has been disclosed to the BMC partner before payout.
                        </label>
                        <p className="text-xs text-muted-foreground">The published commission rate is gross. Enter only Finance-approved deductions; no WHT rate or admin fee is assumed by the system.</p>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Button size="sm" onClick={() => void markCommissionPaid(commission)}>Record disclosed payout</Button>
                          <div className="space-y-2">
                            <Textarea value={reversalReasons[commission.commission_id] || ''} onChange={(event) => setReversalReasons((current) => ({ ...current, [commission.commission_id]: event.target.value }))} placeholder="Verified full refund / cancellation reason" rows={2} maxLength={1000} />
                            <Button size="sm" variant="destructive" onClick={() => void reverseCommission(commission)}>Reverse unpaid commission</Button>
                          </div>
                        </div>
                      </div>
                    )}
                    {commission.status === 'paid' && (
                      <div className="mt-2 space-y-1 text-xs text-muted-foreground">
                        <p>Paid {commission.paid_at ? new Date(commission.paid_at).toLocaleString() : ''} · Payout reference: {commission.payout_reference || 'Not recorded'}</p>
                        {commission.net_payable_amount !== null ? <p>Gross {Number(commission.commission_amount).toLocaleString('en-NG', { style: 'currency', currency: 'NGN' })} · WHT {Number(commission.withholding_tax_amount || 0).toLocaleString('en-NG', { style: 'currency', currency: 'NGN' })} · Admin fee {Number(commission.administrative_fee_amount || 0).toLocaleString('en-NG', { style: 'currency', currency: 'NGN' })} · Net payable {Number(commission.net_payable_amount).toLocaleString('en-NG', { style: 'currency', currency: 'NGN' })}</p> : <p>Historical payout; deduction breakdown was not captured.</p>}
                        {commission.deduction_note && <p>Disclosure: {commission.deduction_note}</p>}
                        {commission.admin_fee_approval_reference && <p>Admin fee approval: {commission.admin_fee_approval_reference}</p>}
                      </div>
                    )}
                    {commission.status === 'reversed' && <p className="mt-2 text-xs text-muted-foreground">Reversed. The reason is retained in the database audit record.</p>}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {loading ? (
        <div className="flex items-center gap-3 rounded-xl border border-border p-6 text-sm text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /> Loading applications…</div>
      ) : rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-8 text-center">
          <ShieldAlert className="mx-auto h-8 w-8 text-muted-foreground" />
          <p className="mt-3 font-medium text-foreground">No BMC division applications found</p>
          <p className="mt-1 text-sm text-muted-foreground">New applications will appear here after the BMC migration is enabled.</p>
        </div>
      ) : (
        <>
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div><h3 className="text-lg font-semibold text-foreground">BMC partner directory</h3><p className="text-sm text-muted-foreground">One row per BMC. Select a partner to expand their division applications and review controls.</p></div>
            <div className="relative w-full sm:max-w-xs"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={searchTerm} onChange={event => setSearchTerm(event.target.value)} placeholder="Search BMC partners" className="pl-9" aria-label="Search BMC partners" /></div>
          </div>
          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full min-w-[680px] text-sm">
              <thead className="bg-muted/50 text-left text-xs uppercase text-muted-foreground"><tr><th className="p-3">BMC partner</th><th className="p-3">Account ID</th><th className="p-3">Divisions</th><th className="p-3">Status</th><th className="p-3">Submitted</th><th className="p-3 text-right">Details</th></tr></thead>
              <tbody>
                {partnerEntries.map(([userId, apps]) => {
                  const first = apps[0];
                  const name = [first.first_name, first.last_name].filter(Boolean).join(' ') || 'Name not available';
                  const statuses = Array.from(new Set(apps.map(item => item.application_status)));
                  const isOpen = expandedPartnerId === userId;
                  return <React.Fragment key={userId}><tr className="border-t border-border hover:bg-muted/30">
                    <td className="p-3"><div className="flex items-center gap-2"><Avatar className="h-9 w-9 shrink-0"><AvatarImage src={profilePictures[userId] || undefined} alt={`${name} profile picture`} /><AvatarFallback className="bg-[#b98719]/15 text-[#8a6410]"><UserRound className="h-4 w-4" /></AvatarFallback></Avatar><div className="min-w-0"><p className="font-semibold text-foreground">{name}</p><p className="max-w-56 truncate text-xs text-muted-foreground">{first.email || "Email not supplied"}</p></div></div></td>
                    <td className="p-3 font-mono text-xs text-muted-foreground">{userId.slice(0, 8).toUpperCase()}</td>
                    <td className="p-3"><div className="flex flex-wrap gap-1">{Array.from(new Set(apps.map(item => item.division))).map(division => <Badge key={division} variant="outline" className="capitalize">{division}</Badge>)}</div></td>
                    <td className="p-3"><div className="flex flex-wrap gap-1">{statuses.map(status => <Badge key={status} variant="outline">{statusNames[status]}</Badge>)}</div></td>
                    <td className="p-3 text-xs text-muted-foreground">{new Date(apps.map(item => item.requested_at).sort()[0]).toLocaleDateString()}</td>
                    <td className="p-3 text-right"><Button size="sm" variant="outline" onClick={() => setExpandedPartnerId(isOpen ? null : userId)}>{isOpen ? 'Hide' : 'View'} {isOpen ? <ChevronDown className="ml-1 h-4 w-4" /> : <ChevronRight className="ml-1 h-4 w-4" />}</Button></td>
                  </tr>
                  {isOpen && <tr className="border-t-2 border-primary/20 bg-muted/10"><td colSpan={6} className="p-0"><div className="space-y-3 p-4">
                    <div className="flex items-center justify-between gap-3"><h3 className="font-semibold text-foreground">Expanded BMC application details</h3><Button size="sm" variant="ghost" onClick={() => setExpandedPartnerId(null)}>Close details</Button></div>
                    <div className="grid gap-3 xl:grid-cols-2">{rows.filter(application => application.user_id === userId).map((application) => (
            <Card key={application.id}>
              <CardContent className="flex flex-col gap-4 p-4 md:flex-row md:items-center md:justify-between">
                <div className="min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold text-foreground">{divisionNames[application.division]}</h3>
                    <Badge variant="outline">{statusNames[application.application_status]}</Badge>
                  </div>
                  <p className="text-sm text-foreground">{[application.first_name, application.last_name].filter(Boolean).join(' ') || 'Name not available'}</p>
                  {application.email && <p className="text-sm text-muted-foreground">Email: {application.email}</p>}
                  {application.phone_number && <p className="text-sm text-muted-foreground">Phone: {application.phone_number}</p>}
                  <p className="text-xs text-muted-foreground">Partner account: {application.user_id.slice(0, 8)}…{application.referral_code ? ` · Legacy BH-Realtors code: ${application.referral_code}` : ''} · Submitted {new Date(application.requested_at).toLocaleDateString()}</p>
                  <p className="text-xs text-muted-foreground">
                    {application.agreement_version && application.agreement_accepted_at
                      ? `BMC Agreement v${application.agreement_version} accepted ${new Date(application.agreement_accepted_at).toLocaleDateString()}`
                      : 'BMC Agreement acceptance missing'}
                    {' · '}
                    {application.privacy_notice_acknowledged ? 'BMC Privacy Notice acknowledged' : 'BMC Privacy acknowledgement missing'}
                  </p>
                  {application.reviewed_at && <p className="text-xs text-muted-foreground">Last reviewed {new Date(application.reviewed_at).toLocaleString()}</p>}
                  {application.review_note && <p className="rounded-md bg-muted/50 p-2 text-xs text-muted-foreground">Previous review note: {application.review_note}</p>}
                </div>
                {canManage && <div className="w-full space-y-2 md:w-72">
                  <Textarea
                    value={reviewNotes[application.id] || ''}
                    onChange={(event) => setReviewNotes((current) => ({ ...current, [application.id]: event.target.value }))}
                    placeholder="Review note (required for rejection or suspension)"
                    rows={2}
                    maxLength={1000}
                    aria-label={`Review note for ${divisionNames[application.division]}`}
                  />
                </div>}
                <div className="flex w-full flex-wrap gap-2 md:w-auto">
                  <Button size="sm" variant="ghost" onClick={() => void toggleAudit(application.id)} disabled={auditLoadingId === application.id}>
                    {auditLoadingId === application.id ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <History className="mr-1 h-4 w-4" />}
                    {expandedAuditId === application.id ? 'Hide history' : 'Review history'}
                  </Button>
                </div>
                {expandedAuditId === application.id && (
                  <div className="w-full rounded-lg border border-border bg-muted/30 p-3">
                    <p className="mb-2 text-sm font-semibold text-foreground">Application audit history</p>
                    {(auditByApplication[application.id] || []).length === 0 ? <p className="text-xs text-muted-foreground">No audit events recorded.</p> : (
                      <ol className="space-y-3">
                        {(auditByApplication[application.id] || []).map((event) => (
                          <li key={event.audit_id} className="border-l-2 border-border pl-3">
                            <p className="text-xs font-medium text-foreground">{event.event_type.replace(/_/g, ' ')} · {new Date(event.created_at).toLocaleString()}</p>
                            <p className="text-xs text-muted-foreground">{event.previous_status ? `${statusNames[event.previous_status as Application['application_status']] || event.previous_status} → ` : ''}{statusNames[event.new_status as Application['application_status']] || event.new_status}</p>
                            {event.actor_user_id && <p className="text-xs text-muted-foreground">Reviewer ID: {event.actor_user_id.slice(0, 8)}…</p>}
                            {event.review_note && <p className="mt-1 text-xs text-muted-foreground">{event.review_note}</p>}
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                )}
                {canManage && <div className="flex flex-wrap gap-2">
                  {application.application_status === 'pending_review' && (
                    <>
                      <Button size="sm" onClick={() => void changeStatus(application, 'approved')} disabled={savingId === application.id}>
                        {savingId === application.id ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-1 h-4 w-4" />} Approve
                      </Button>
                      <Button size="sm" variant="destructive" onClick={() => void changeStatus(application, 'rejected')} disabled={savingId === application.id}>
                        <XCircle className="mr-1 h-4 w-4" /> Reject
                      </Button>
                    </>
                  )}
                  {application.application_status === 'approved' && (
                    <Button size="sm" variant="outline" onClick={() => void changeStatus(application, 'suspended')} disabled={savingId === application.id}>Suspend</Button>
                  )}
                  {application.application_status === 'suspended' && (
                    <Button size="sm" onClick={() => void changeStatus(application, 'approved')} disabled={savingId === application.id}>Reinstate</Button>
                  )}
                  {application.application_status === 'rejected' && (
                    <Button size="sm" variant="outline" onClick={() => void changeStatus(application, 'pending_review')} disabled={savingId === application.id}>
                      <RotateCcw className="mr-1 h-4 w-4" /> Reopen review
                    </Button>
                  )}
                  {application.application_status === 'legacy_existing' && (
                    <span className="text-xs text-muted-foreground">Legacy account retained; review before granting new division access.</span>
                  )}
                </div>}
                {!canManage && <p className="text-xs text-muted-foreground">Read-only access. A designated BMC manager must make approval decisions.</p>}
              </CardContent>
            </Card>
          ))}</div>
                  </div></td></tr>}
                </React.Fragment>;
                })}
              </tbody>
            </table>
            {partnerEntries.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">No BMC partners match your search.</p>}
          </div>
        </div>
        </>
      )}
    </div>
  );
}
