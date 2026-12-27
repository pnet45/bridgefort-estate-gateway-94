import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, FileCheck2, FileText, Loader2, Plus, ReceiptText, WalletCards, XCircle } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/auth';
import { useIsGlobalAdmin } from '@/hooks/useIsGlobalAdmin';
import { toast } from '@/hooks/use-toast';

type FeeOrder = {
  order_id: string;
  user_id: string;
  customer_name: string;
  customer_email: string;
  estate_id: string;
  estate_name: string;
  order_created_at: string;
  total_amount: number;
  amount_paid: number;
  payment_status: string;
  property_summary: string;
  plot_count: number | null;
};

type FeeConfig = { id: string; estate_id: string; payment_name: string; amount: number; is_active: boolean | null };
type FeePayment = {
  id: string;
  user_id: string;
  amount: number;
  payment_method: string;
  status: string;
  transfer_reference: string;
  transfer_date: string;
  receipt_path: string | null;
  submitted_at: string;
  admin_note: string | null;
};
type FeeObligation = {
  id: string;
  user_id: string;
  order_id: string;
  estate_id: string;
  fee_name: string;
  amount_due: number;
  unit_amount: number | null;
  plot_count: number | null;
  is_per_plot: boolean | null;
  due_date: string | null;
  status: string;
  created_at: string;
  estate_fee_payments: FeePayment[];
};

const money = (value: number) => new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 }).format(value || 0);
const isPerPlotFee = (name: string) => lowerFeeName(name) === 'development fee' || /registered survey|deed of assignment/i.test(name);
const lowerFeeName = (name: string) => name.trim().toLowerCase();
const canVerify = (permissions: string[], globalAdmin: boolean) => globalAdmin || permissions.includes('admin:approve_payments') || permissions.includes('payment.approve') || permissions.includes('admin:all');

export default function AdminEstateFeeLedger() {
  const { user, hasPermission } = useAuth();
  const { isGlobalAdmin } = useIsGlobalAdmin();
  const [orders, setOrders] = useState<FeeOrder[]>([]);
  const [fees, setFees] = useState<FeeConfig[]>([]);
  const [obligations, setObligations] = useState<FeeObligation[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [decisionId, setDecisionId] = useState<string | null>(null);
  const [receiptId, setReceiptId] = useState<string | null>(null);
  const [orderId, setOrderId] = useState('');
  const [feeId, setFeeId] = useState('');
  const [amount, setAmount] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');
  const [decisionNotes, setDecisionNotes] = useState('');
  const [recordingObligationId, setRecordingObligationId] = useState<string | null>(null);
  const [recordAmount, setRecordAmount] = useState('');
  const [recordMethod, setRecordMethod] = useState('bank_transfer');
  const [recordReference, setRecordReference] = useState('');
  const [recordDate, setRecordDate] = useState(new Date().toISOString().slice(0, 10));
  const [recordNote, setRecordNote] = useState('');

  const permissions = useMemo(() => [
    ...(hasPermission('admin:approve_payments') ? ['admin:approve_payments'] : []),
    ...(hasPermission('payment.approve') ? ['payment.approve'] : []),
    ...(hasPermission('admin:all') ? ['admin:all'] : []),
  ], [hasPermission]);
  const mayManage = canVerify(permissions, isGlobalAdmin);
  const mayView = mayManage || hasPermission('admin:view_other_payments');

  const load = useCallback(async () => {
    setLoading(true);
    const [orderResult, feeResult, obligationResult] = await Promise.all([
      supabase.rpc('admin_list_estate_fee_orders'),
      supabase.from('estate_other_payments').select('id,estate_id,payment_name,amount,is_active').order('payment_name'),
      supabase.from('estate_fee_obligations').select('id,user_id,order_id,estate_id,fee_name,amount_due,unit_amount,plot_count,is_per_plot,due_date,status,created_at').order('created_at', { ascending: false }).limit(200),
    ]);
    if (orderResult.error) console.warn('Estate fee customer orders could not be loaded:', orderResult.error.message);
    if (feeResult.error) console.warn('Estate fee definitions could not be loaded:', feeResult.error.message);
    if (obligationResult.error) console.warn('Estate fee ledger could not be loaded:', obligationResult.error.message);
    const obligationRows = obligationResult.data || [];
    const obligationIds = obligationRows.map((row) => row.id);
    const { data: paymentRows, error: paymentError } = obligationIds.length
      ? await supabase.from('estate_fee_payments').select('id,obligation_id,user_id,amount,payment_method,status,transfer_reference,transfer_date,receipt_path,submitted_at,admin_note').in('obligation_id', obligationIds).order('created_at', { ascending: false })
      : { data: [], error: null };
    if (paymentError) console.warn('Estate fee payment history could not be loaded:', paymentError.message);
    setOrders((orderResult.data || []) as FeeOrder[]);
    setFees((feeResult.data || []) as FeeConfig[]);
    setObligations(obligationRows.map((row) => ({
      ...row,
      estate_fee_payments: (paymentRows || []).filter((payment) => payment.obligation_id === row.id),
    })) as FeeObligation[]);
    setLoading(false);
  }, []);

  useEffect(() => { if (user && mayView) void load(); else setLoading(false); }, [user, mayView, load]);

  const selectedOrder = orders.find((order) => order.order_id === orderId);
  const selectedFee = fees.find((fee) => fee.id === feeId);
  const availableFees = fees.filter((fee) => fee.is_active !== false && (!selectedOrder || fee.estate_id === selectedOrder.estate_id));
  const selectedFeeIsPerPlot = Boolean(selectedFee && isPerPlotFee(selectedFee.payment_name));
  const calculatedAmount = Number(amount || 0) * (selectedFeeIsPerPlot ? Number(selectedOrder?.plot_count || 0) : 1);

  useEffect(() => {
    if (selectedFee) setAmount(String(selectedFee.amount || ''));
  }, [selectedFee?.id]);

  const assignFee = async () => {
    if (!orderId || !feeId || Number(amount) <= 0) {
      toast({ title: 'Complete the required fields', description: 'Select a customer order and an active fee, then confirm the amount.', variant: 'destructive' });
      return;
    }
    setSaving(true);
    const { error } = await supabase.rpc('admin_create_estate_fee_obligation', {
      _order_id: orderId,
      _fee_id: feeId,
      _amount: Number(amount),
      _due_date: dueDate || null,
      _notes: notes.trim() || null,
    });
    setSaving(false);
    if (error) {
      toast({ title: 'Fee assignment failed', description: error.message, variant: 'destructive' });
      return;
    }
    toast({ title: 'Fee assigned', description: 'The customer can now see the fee and submit transfer evidence.' });
    setOrderId(''); setFeeId(''); setAmount(''); setDueDate(''); setNotes('');
    await load();
  };

  const decidePayment = async (payment: FeePayment, decision: 'approved' | 'rejected') => {
    setDecisionId(payment.id);
    const { error } = await supabase.rpc('admin_decide_estate_fee_payment', {
      _payment_id: payment.id,
      _decision: decision,
      _notes: decisionNotes.trim() || null,
    });
    setDecisionId(null);
    if (error) {
      toast({ title: 'Verification failed', description: error.message, variant: 'destructive' });
      return;
    }
    setDecisionNotes('');
    toast({ title: decision === 'approved' ? 'Payment verified' : 'Payment rejected', description: decision === 'approved' ? 'The approved amount now counts toward the customer’s fee balance.' : 'The customer can review the rejection note and submit corrected evidence.' });
    await load();
  };

  const recordPayment = async (obligation: FeeObligation) => {
    if (Number(recordAmount) <= 0 || recordReference.trim().length < 3 || !recordDate) {
      toast({ title: 'Complete payment details', description: 'Enter an amount, payment reference and date.', variant: 'destructive' });
      return;
    }
    setDecisionId(obligation.id);
    const { error } = await supabase.rpc('admin_record_estate_fee_payment', {
      _obligation_id: obligation.id,
      _amount: Number(recordAmount),
      _method: recordMethod,
      _reference: recordReference.trim(),
      _payment_date: recordDate,
      _notes: recordNote.trim() || null,
    });
    setDecisionId(null);
    if (error) {
      toast({ title: 'Payment record failed', description: error.message, variant: 'destructive' });
      return;
    }
    setRecordingObligationId(null); setRecordAmount(''); setRecordReference(''); setRecordNote('');
    setRecordMethod('bank_transfer'); setRecordDate(new Date().toISOString().slice(0, 10));
    toast({ title: 'Verified payment recorded', description: 'The amount has been added to the customer’s paid balance.' });
    await load();
  };

  const openReceipt = async (payment: FeePayment) => {
    setReceiptId(payment.id);
    if (!payment.receipt_path) { setReceiptId(null); toast({ title: 'No uploaded receipt', description: 'This payment was recorded directly by finance with a payment reference.' }); return; }
    const { data, error } = await supabase.storage.from('bank-transfer-receipts').createSignedUrl(payment.receipt_path, 300);
    setReceiptId(null);
    if (error || !data?.signedUrl) {
      toast({ title: 'Receipt unavailable', description: error?.message || 'Could not create a secure receipt link.', variant: 'destructive' });
      return;
    }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  };

  if (!mayView) return null;

  const pendingPayments = obligations.flatMap((obligation) => obligation.estate_fee_payments
    .filter((payment) => payment.status === 'pending')
    .map((payment) => ({ ...payment, obligation })));

  return (
    <div className="space-y-4">
      <Card className="overflow-hidden rounded-2xl border border-border/70 bg-card shadow-[5px_5px_16px_rgba(35,25,55,0.08),-3px_-3px_12px_rgba(255,255,255,0.7)] dark:shadow-[5px_5px_16px_rgba(0,0,0,0.25)]">
        <CardHeader className="border-b border-border/60 bg-muted/40">
          <CardTitle className="flex items-center gap-2 text-base"><WalletCards className="h-5 w-5 text-primary"/> Development Fee & Estate Levy Ledger</CardTitle>
          <p className="text-sm text-muted-foreground">Assign an estate fee to a verified customer order, then review and verify submitted bank transfer evidence. Existing customers are not charged automatically.</p>
        </CardHeader>
        <CardContent className="p-3 sm:p-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 dark:border-amber-900/50 dark:bg-amber-950/25"><p className="text-xs text-amber-900 dark:text-amber-200">Active obligations</p><p className="mt-1 text-xl font-bold">{obligations.filter((o) => o.status === 'active').length}</p></div>
            <div className="rounded-xl border border-sky-200 bg-sky-50 p-3 dark:border-sky-900/50 dark:bg-sky-950/25"><p className="text-xs text-sky-900 dark:text-sky-200">Awaiting verification</p><p className="mt-1 text-xl font-bold">{pendingPayments.length}</p></div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-900/50 dark:bg-emerald-950/25"><p className="text-xs text-emerald-900 dark:text-emerald-200">Approved payments</p><p className="mt-1 text-xl font-bold">{obligations.reduce((sum, o) => sum + o.estate_fee_payments.filter((p) => p.status === 'approved').length, 0)}</p></div>
          </div>

          {mayManage && <section className="mt-5 rounded-xl border border-border/70 bg-muted/25 p-3 sm:p-4">
            <div className="mb-3 flex items-center gap-2"><Plus className="h-4 w-4 text-primary"/><h3 className="text-sm font-semibold">Assign a fee to a customer</h3></div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="space-y-1.5"><Label>Customer order *</Label><Select value={orderId} onValueChange={(value) => { setOrderId(value); setFeeId(''); setAmount(''); }}><SelectTrigger><SelectValue placeholder="Select customer / property order"/></SelectTrigger><SelectContent>{orders.map((order) => <SelectItem key={order.order_id} value={order.order_id}>{order.customer_name} · {order.estate_name} · {order.plot_count || 'Quantity unavailable'} plots · {order.property_summary} · #{order.order_id.slice(0,8)}</SelectItem>)}</SelectContent></Select></div>
              <div className="space-y-1.5"><Label>Fee / levy *</Label><Select value={feeId} onValueChange={setFeeId}><SelectTrigger><SelectValue placeholder={selectedOrder ? 'Select a fee for this estate' : 'Select an order first'}/></SelectTrigger><SelectContent>{availableFees.map((fee) => <SelectItem key={fee.id} value={fee.id}>{fee.payment_name} · {money(fee.amount)}</SelectItem>)}</SelectContent></Select></div>
              <div className="space-y-1.5"><Label>{selectedFeeIsPerPlot ? 'Rate per plot (₦) *' : 'Order amount (₦) *'}</Label><Input type="number" min="1" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder={selectedFeeIsPerPlot ? 'Finance-configured rate per plot' : 'Confirm the amount for this order'}/>{selectedFeeIsPerPlot && <p className="text-xs text-muted-foreground">Calculated total: <strong>{money(calculatedAmount)}</strong> ({money(Number(amount || 0))} × {selectedOrder?.plot_count || 0} plots)</p>}</div>
              <div className="space-y-1.5"><Label>Due date</Label><Input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)}/></div>
              <div className="space-y-1.5 md:col-span-2"><Label>Internal / customer note</Label><Textarea rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Optional clarification for this fee assignment"/></div>
            </div>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"><p className="text-xs text-muted-foreground">The configured fee amount is the per-plot rate for Development Fee, Registered Survey and Deed of Assignment. The database calculates the total using the order’s verified plot quantity. Other fee types remain order-level amounts.</p><Button onClick={assignFee} disabled={saving || !orderId || !feeId || Number(amount) <= 0 || (selectedFeeIsPerPlot && !(Number(selectedOrder?.plot_count) > 0))}>{saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <Plus className="mr-2 h-4 w-4"/>}Assign fee</Button></div>
          </section>}

          <section className="mt-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">Payment submissions awaiting verification</h3><Badge variant="secondary">{pendingPayments.length} pending</Badge></div>
            {loading ? <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin"/>Loading fee ledger…</div> : pendingPayments.length === 0 ? <div className="rounded-xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">No fee payments are awaiting verification.</div> : <div className="overflow-x-auto rounded-xl border border-border/70"><Table><TableHeader><TableRow><TableHead>Customer / fee</TableHead><TableHead>Amount</TableHead><TableHead>Transfer details</TableHead><TableHead>Receipt</TableHead><TableHead>Decision</TableHead></TableRow></TableHeader><TableBody>{pendingPayments.map(({ obligation, ...payment }) => { const order = orders.find((o) => o.order_id === obligation.order_id); return <TableRow key={payment.id}><TableCell className="min-w-[190px]"><p className="font-medium">{order?.customer_name || 'Customer'}</p><p className="text-xs text-muted-foreground">{obligation.fee_name} · {order?.estate_name || 'Estate'}</p><p className="text-[11px] text-muted-foreground">Order #{obligation.order_id.slice(0,8)}</p></TableCell><TableCell className="whitespace-nowrap font-semibold">{money(payment.amount)}</TableCell><TableCell className="min-w-[170px]"><p className="text-sm">{payment.transfer_reference}</p><p className="text-xs text-muted-foreground">{new Date(payment.transfer_date).toLocaleDateString('en-NG')}</p></TableCell><TableCell><Button size="sm" variant="outline" onClick={() => openReceipt(payment)} disabled={!mayManage || receiptId === payment.id}>{receiptId === payment.id ? <Loader2 className="h-4 w-4 animate-spin"/> : <FileText className="mr-1 h-4 w-4"/>}View</Button></TableCell><TableCell><div className="flex flex-col gap-1.5"><Button size="sm" onClick={() => decidePayment(payment,'approved')} disabled={!mayManage || decisionId === payment.id}>{decisionId === payment.id ? <Loader2 className="h-4 w-4 animate-spin"/> : <CheckCircle2 className="mr-1 h-4 w-4"/>}Approve</Button><Button size="sm" variant="outline" className="text-destructive" onClick={() => decidePayment(payment,'rejected')} disabled={!mayManage || decisionId === payment.id}><XCircle className="mr-1 h-4 w-4"/>Reject</Button></div></TableCell></TableRow>; })}</TableBody></Table></div>}
            {mayManage && <div className="mt-3 max-w-xl space-y-1.5"><Label>Verification note (optional)</Label><Input value={decisionNotes} onChange={(event) => setDecisionNotes(event.target.value)} placeholder="Reason for rejection or verification note"/></div>}
          </section>
        </CardContent>
      </Card>

      <Card className="overflow-hidden rounded-2xl border border-border/70 bg-card">
        <CardHeader className="border-b border-border/60 bg-muted/30"><CardTitle className="flex items-center gap-2 text-base"><ReceiptText className="h-5 w-5"/> Assigned fees and payment history</CardTitle></CardHeader>
        <CardContent className="p-3 sm:p-5">
          {loading ? (
            <div className="py-6 text-center text-sm text-muted-foreground">Loading…</div>
          ) : obligations.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
              No development fee or levy obligations have been assigned yet.
            </div>
          ) : (
            <div className="space-y-2">
              {obligations.map((obligation) => {
                const approved = obligation.estate_fee_payments
                  .filter((payment) => payment.status === 'approved')
                  .reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
                const pending = obligation.estate_fee_payments
                  .filter((payment) => payment.status === 'pending')
                  .reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
                const outstanding = Math.max(0, Number(obligation.amount_due) - approved);
                const order = orders.find((item) => item.order_id === obligation.order_id);

                return (
                  <details key={obligation.id} className="rounded-xl border border-border/70 bg-muted/20 p-3">
                    <summary className="cursor-pointer list-none">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <p className="font-semibold">{obligation.fee_name}</p>
                          {obligation.is_per_plot && <p className="text-xs text-muted-foreground">{money(Number(obligation.unit_amount || 0))} × {obligation.plot_count} plots</p>}
                          <p className="text-xs text-muted-foreground">
                            {order?.customer_name || 'Customer'} · {order?.estate_name || 'Estate'} · Order #{obligation.order_id.slice(0, 8)}
                          </p>
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-right text-xs sm:min-w-[340px]">
                          <div><p className="text-muted-foreground">Due</p><p className="font-semibold">{money(obligation.amount_due)}</p></div>
                          <div><p className="text-muted-foreground">Paid</p><p className="font-semibold text-emerald-700 dark:text-emerald-300">{money(approved)}</p></div>
                          <div><p className="text-muted-foreground">Balance</p><p className="font-semibold">{money(outstanding)}</p></div>
                        </div>
                      </div>
                    </summary>

                    <div className="mt-3 border-t border-border/60 pt-3">
                      <div className="mb-2 flex flex-wrap gap-2 text-xs">
                        <Badge variant={obligation.status === 'active' ? 'secondary' : 'outline'}>{obligation.status}</Badge>
                        {pending > 0 && <Badge variant="outline">Pending evidence: {money(pending)}</Badge>}
                        {obligation.due_date && <span className="text-muted-foreground">Due {new Date(obligation.due_date).toLocaleDateString('en-NG')}</span>}
                      </div>

                      {obligation.estate_fee_payments.length === 0 ? (
                        <p className="text-xs text-muted-foreground">No payment submissions yet.</p>
                      ) : (
                        <div className="overflow-x-auto">
                          <Table>
                            <TableHeader>
                              <TableRow>
                                <TableHead>Date</TableHead><TableHead>Method</TableHead><TableHead>Reference</TableHead>
                                <TableHead>Amount</TableHead><TableHead>Status</TableHead><TableHead>Evidence</TableHead><TableHead>Admin note</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {obligation.estate_fee_payments.map((payment) => (
                                <TableRow key={payment.id}>
                                  <TableCell className="whitespace-nowrap text-xs">{new Date(payment.submitted_at).toLocaleDateString('en-NG')}</TableCell>
                                  <TableCell className="text-xs">{payment.payment_method.replace('_', ' ')}</TableCell>
                                  <TableCell className="text-xs">{payment.transfer_reference}</TableCell>
                                  <TableCell className="whitespace-nowrap text-xs">{money(payment.amount)}</TableCell>
                                  <TableCell><Badge variant={payment.status === 'approved' ? 'default' : payment.status === 'rejected' ? 'destructive' : 'secondary'}>{payment.status}</Badge></TableCell>
                                  <TableCell>
                                    {payment.receipt_path ? (
                                      <Button size="sm" variant="ghost" onClick={() => openReceipt(payment)} disabled={!mayManage || receiptId === payment.id}>
                                        {receiptId === payment.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileCheck2 className="h-4 w-4" />}
                                      </Button>
                                    ) : <span className="text-xs text-muted-foreground">No file</span>}
                                  </TableCell>
                                  <TableCell className="max-w-[180px] text-xs text-muted-foreground">{payment.admin_note || '—'}</TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </div>
                      )}

                      {mayManage && (
                        <div className="mt-3 border-t border-border/60 pt-3">
                          <Button size="sm" variant="outline" onClick={() => {
                            setRecordingObligationId(recordingObligationId === obligation.id ? null : obligation.id);
                            setRecordAmount('');
                            setRecordReference('');
                            setRecordNote('');
                          }}>
                            <Plus className="mr-1 h-4 w-4" />Record verified payment
                          </Button>
                          {recordingObligationId === obligation.id && (
                            <div className="mt-3 grid grid-cols-1 gap-2 rounded-xl border border-border/70 bg-muted/30 p-3 sm:grid-cols-2">
                              <div className="space-y-1"><Label>Amount (₦)</Label><Input type="number" min="1" step="0.01" value={recordAmount} onChange={(event) => setRecordAmount(event.target.value)} placeholder="Amount received" /></div>
                              <div className="space-y-1">
                                <Label>Payment method</Label>
                                <Select value={recordMethod} onValueChange={setRecordMethod}>
                                  <SelectTrigger><SelectValue /></SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="bank_transfer">Bank transfer</SelectItem><SelectItem value="pos">POS</SelectItem>
                                    <SelectItem value="cash">Cash</SelectItem><SelectItem value="cheque">Cheque</SelectItem><SelectItem value="online">Online</SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>
                              <div className="space-y-1"><Label>Payment reference</Label><Input value={recordReference} onChange={(event) => setRecordReference(event.target.value)} placeholder="Bank / receipt reference" /></div>
                              <div className="space-y-1"><Label>Payment date</Label><Input type="date" value={recordDate} onChange={(event) => setRecordDate(event.target.value)} /></div>
                              <div className="space-y-1 sm:col-span-2"><Label>Verification note</Label><Input value={recordNote} onChange={(event) => setRecordNote(event.target.value)} placeholder="Optional: receipt number, teller or verification detail" /></div>
                              <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2">
                                <p className="text-[11px] text-muted-foreground">Use only after confirming funds were received. This records the payment as approved immediately.</p>
                                <Button size="sm" onClick={() => recordPayment(obligation)} disabled={decisionId === obligation.id || !recordAmount || !recordReference.trim()}>
                                  {decisionId === obligation.id ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-1 h-4 w-4" />}
                                  Save verified payment
                                </Button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </details>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
      <div className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs text-sky-900 dark:border-sky-900/50 dark:bg-sky-950/20 dark:text-sky-200"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0"/>Only approved payments reduce the outstanding fee. Pending transfer evidence is reserved against overpayment but is not shown as paid until finance verifies receipt in Bridgefort’s company account.</div>
    </div>
  );
}
