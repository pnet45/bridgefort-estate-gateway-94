import React, { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { Building, CalendarDays, CheckCircle2, Clock3, CreditCard, FileText, Loader2, Upload, WalletCards } from 'lucide-react';

const money = (value: number) => new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 }).format(value || 0);
const asNumber = (value: unknown) => Number(value || 0);

const PropertiesTab = () => {
  const [properties, setProperties] = useState<any[]>([]);
  const [timelines, setTimelines] = useState<Record<string, any[]>>({});
  const [installments, setInstallments] = useState<Record<string, any[]>>({});
  const [allocations, setAllocations] = useState<any[]>([]);
  const [allocationLoadError, setAllocationLoadError] = useState('');
  const [documentationPayments, setDocumentationPayments] = useState<any[]>([]);
  const [transactionDocuments, setTransactionDocuments] = useState<any[]>([]);
  const [openingDocumentId, setOpeningDocumentId] = useState<string | null>(null);
  const [estateFeeObligations, setEstateFeeObligations] = useState<any[]>([]);
  const [estateFeeDrafts, setEstateFeeDrafts] = useState<Record<string, { amount: string; reference: string; transferDate: string; file: File | null }>>({});
  const [estateFeeSubmittingId, setEstateFeeSubmittingId] = useState<string | null>(null);
  const [estateFeeReceiptId, setEstateFeeReceiptId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [payingId, setPayingId] = useState<string | null>(null);
  const [documentationPayingId, setDocumentationPayingId] = useState<string | null>(null);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [loadWarning, setLoadWarning] = useState('');
  const [feePaymentHistoryUnavailable, setFeePaymentHistoryUnavailable] = useState(false);
  const loadInFlight = useRef(false);
  const hasLoadedRef = useRef(false);

  const loadProperties = async () => {
    if (loadInFlight.current) return;
    loadInFlight.current = true;
    if (!hasLoadedRef.current) setLoading(true);
    setError('');
    setLoadWarning('');
    setFeePaymentHistoryUnavailable(false);
    const warnings: string[] = [];
    try {
    const [{ data, error: queryError }, { data: allocationData, error: allocationError }] = await Promise.all([
      supabase.from('my_properties').select('*').order('created_at', { ascending: false }),
      supabase.from('client_allocations').select('id,user_id,order_id,property_id,estate_name_snapshot,plot_id,plot_label,location_snapshot,allocation_status,allocation_date,possession_date,allocation_letter_url').order('updated_at', { ascending: false }),
    ]);
    if (queryError) { console.error('Property records could not be loaded:', queryError.message); setError('Your property records could not be loaded. Please refresh to try again.'); setProperties([]); return; }
    setAllocationLoadError(allocationError ? 'Allocation details could not be loaded. Please refresh to try again.' : '');
    if (allocationError) warnings.push('Allocation details are temporarily unavailable.');
    if (allocationError) { console.warn('Allocation records could not be loaded:', allocationError.message); }
    setProperties(data || []);
    setAllocations(allocationData || []);
    const orderIds = (data || []).map((item: any) => item.order_id).filter(Boolean);
    if (orderIds.length) {
      const { data: receivedDocuments, error: receivedDocumentsError } = await supabase.from('transaction_documents')
        .select('id,order_id,document_type,file_name,status,sent_at,storage_path')
        .in('order_id', orderIds).eq('status', 'sent').order('sent_at', { ascending: false });
      if (receivedDocumentsError) {
        warnings.push('Issued document details are temporarily unavailable.');
        console.warn('Received property documents could not be loaded:', receivedDocumentsError.message);
        setTransactionDocuments([]);
      } else {
        setTransactionDocuments(receivedDocuments || []);
      }
      const [{ data: docRows, error: docError }, { data: feeRows, error: feeError }] = await Promise.all([
        supabase.from('estate_documentation_payments')
          .select('id, order_id, amount, status, created_at, is_bundle, plot_count')
          .in('order_id', orderIds),
        supabase.from('estate_fee_obligations')
          .select('id, order_id, user_id, fee_name, amount_due, unit_amount, plot_count, is_per_plot, currency, due_date, status, created_at')
          .in('order_id', orderIds)
          .eq('status', 'active')
          .order('created_at', { ascending: false }),
      ]);
      if (docError) {
        warnings.push('Documentation payment details are temporarily unavailable.');
        console.warn('Documentation payment summary could not be loaded:', docError.message);
        setDocumentationPayments([]);
      } else {
        setDocumentationPayments(docRows || []);
      }
      if (feeError) {
        warnings.push('Development fee details are temporarily unavailable.');
        console.warn('Development fee / levy summary could not be loaded:', feeError.message);
        setEstateFeeObligations([]);
      } else {
        const obligationRows = feeRows || [];
        const obligationIds = obligationRows.map((row: any) => row.id);
        const { data: paymentRows, error: paymentError } = obligationIds.length
          ? await supabase.from('estate_fee_payments')
              .select('id, obligation_id, amount, payment_method, status, transfer_reference, transfer_date, receipt_path, submitted_at, created_at, verified_at')
              .in('obligation_id', obligationIds)
              .order('created_at', { ascending: false })
          : { data: [], error: null };
        if (paymentError) { setFeePaymentHistoryUnavailable(true); warnings.push('Development fee payment history is temporarily unavailable. New transfer submissions are paused until the history can be refreshed.'); console.warn('Estate fee payment history could not be loaded:', paymentError.message); }
        setEstateFeeObligations(obligationRows.map((row: any) => ({
          ...row,
          estate_fee_payments: (paymentRows || []).filter((payment: any) => payment.obligation_id === row.id),
        })));
      }
    } else {
      setDocumentationPayments([]);
      setEstateFeeObligations([]);
      setTransactionDocuments([]);
    }
    const entries = await Promise.all((data || []).map(async (p: any) => {
      const [{ data: events, error: eventsError }, { data: schedule, error: scheduleError }] = await Promise.all([
        supabase.rpc('get_my_property_payment_timeline', { _order_id: p.order_id }),
        supabase.rpc('get_my_property_installments', { _order_id: p.order_id }),
      ]);
      if (eventsError || scheduleError) warnings.push('Some payment timelines or installment schedules are temporarily unavailable.');
      return [p.order_id, { events: events || [], schedule: schedule || [] }] as const;
    }));
    setTimelines(Object.fromEntries(entries.map(([id, v]) => [id, v.events])));
    setInstallments(Object.fromEntries(entries.map(([id, v]) => [id, v.schedule])));
    setLoadWarning([...new Set(warnings)].join(' '));
    } catch (loadError) {
      console.error('Property dashboard load failed:', loadError);
      setError('We could not load all your property information. Please refresh to try again.');
    } finally {
      loadInFlight.current = false;
      hasLoadedRef.current = true;
      setLoading(false);
    }
  };
  useEffect(() => {
    loadProperties();
    const interval = window.setInterval(loadProperties, 30000);
    const handleFocus = () => { loadProperties(); };
    window.addEventListener('focus', handleFocus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
    };
  }, []);

  const grouped = useMemo(() => properties.map((p) => {
    const total = asNumber(p.total_amount), paid = asNumber(p.amount_paid);
    const purchaseQuantity = Math.max(0, asNumber(p.quantity));
    return { ...p, balance: Math.max(total - paid, 0), purchaseQuantity, plotCount: purchaseQuantity };
  }), [properties]);

  const openReceivedDocument = async (document: any) => {
    setOpeningDocumentId(document.id);
    let opened: Window | null = null;
    try {
      opened = window.open('about:blank', '_blank');
      if (!opened) throw new Error('Your browser blocked the document window. Allow pop-ups for Bridgefort and try again.');
      opened.opener = null;
      const { data, error: urlError } = await supabase.storage.from('transaction-documents').createSignedUrl(document.storage_path, 60);
      if (urlError || !data?.signedUrl) throw new Error(urlError?.message || 'Document link could not be created.');
      opened.location.href = data.signedUrl;
    } catch (e: any) {
      opened?.close();
      setError(e?.message || 'Unable to open this document.');
    } finally {
      setOpeningDocumentId(null);
    }
  };

  const startPayment = async (property: any) => {
    const amount = Number(amounts[property.order_id]);
    if (!amount || amount <= 0) return setError('Enter the amount you want to pay.');
    if (amount > property.balance) return setError('Payment cannot be more than your outstanding balance.');
    setPayingId(property.order_id); setError('');
    try {
      const { data: sessionData } = await supabase.auth.getSession(); const email = sessionData.session?.user?.email;
      if (!email) throw new Error('Your account email could not be found.');
      const { data, error: fnError } = await supabase.functions.invoke('paystack-initialize', { body: { email, order_id: property.order_id, amount, payment_type: 'installment', metadata: { order_id: property.order_id, payment_type: 'installment', property_name: property.property_name, plot_id: property.plot_id, quantity: property.purchaseQuantity || undefined, amount_paid_now: amount } } });
      if (fnError) throw fnError; const checkoutUrl = data?.data?.authorization_url || data?.authorization_url || data?.data?.checkout_url || data?.checkout_url;
      if (checkoutUrl) window.location.href = checkoutUrl; else throw new Error(data?.message || data?.error || 'Payment checkout could not be created.');
    } catch (e: any) { setError(e?.message || 'Unable to start payment. Please try again.'); } finally { setPayingId(null); }
  };

  const startDocumentationPayment = async (property: any) => {
    setDocumentationPayingId(property.order_id); setError('');
    try {
      const { data: request, error: requestError } = await supabase.rpc('create_documentation_payment_request', { _order_id: property.order_id });
      if (requestError) throw requestError; const paymentId = request?.payment_id;
      if (!paymentId) throw new Error('Documentation payment request could not be created.');
      const { data: checkout, error: checkoutError } = await supabase.rpc('get_documentation_payment_checkout', { _payment_id: paymentId });
      if (checkoutError) throw checkoutError;
      const { data: sessionData } = await supabase.auth.getSession(); const email = sessionData.session?.user?.email;
      if (!email) throw new Error('Your account email could not be found.');
      const { data, error: fnError } = await supabase.functions.invoke('paystack-initialize', { body: { email, order_id: property.order_id, payment_id: paymentId, amount: checkout.amount, payment_type: 'documentation', metadata: { order_id: property.order_id, payment_id: paymentId, payment_type: 'documentation', documentation_type_id: checkout.documentation_type_id, documentation_name: checkout.documentation_name, property_name: checkout.property_name, quantity: checkout.plot_count } } });
      if (fnError) throw fnError; const checkoutUrl = data?.data?.authorization_url || data?.authorization_url || data?.data?.checkout_url || data?.checkout_url;
      if (checkoutUrl) window.location.href = checkoutUrl; else throw new Error(data?.message || data?.error || 'Documentation payment checkout could not be created.');
    } catch (e: any) { setError(e?.message || 'Unable to start documentation payment. Please try again.'); } finally { setDocumentationPayingId(null); }
  };

  const submitEstateFeePayment = async (obligation: any) => {
    if (feePaymentHistoryUnavailable) {
      setError('Payment history is temporarily unavailable. Refresh your property records before submitting more transfer evidence.');
      return;
    }
    const draft = estateFeeDrafts[obligation.id];
    const amount = Number(draft?.amount || 0);
    const reference = String(draft?.reference || '').trim();
    const transferDate = draft?.transferDate || '';
    const file = draft?.file;
    const payments = obligation.estate_fee_payments || [];
    const approved = payments.filter((item: any) => item.status === 'approved').reduce((sum: number, item: any) => sum + asNumber(item.amount), 0);
    const pending = payments.filter((item: any) => item.status === 'pending').reduce((sum: number, item: any) => sum + asNumber(item.amount), 0);
    const available = Math.max(0, asNumber(obligation.amount_due) - approved - pending);
    if (!Number.isFinite(amount) || amount <= 0 || amount > available + 0.01) {
      setError('Enter a valid amount that does not exceed the available fee balance.');
      return;
    }
    if (reference.length < 3 || !/^\\d{4}-\\d{2}-\\d{2}$/.test(transferDate) || !file) {
      setError('Enter the transfer reference and date, then attach your bank receipt.');
      return;
    }
    if (!['image/jpeg','image/png','image/webp','application/pdf'].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setError('Receipt must be JPG, PNG, WebP or PDF, up to 5 MB.');
      return;
    }
    setEstateFeeSubmittingId(obligation.id);
    setError('');
    let uploadedPath: string | null = null;
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError || !authData.user) throw new Error('Please sign in again before submitting payment evidence.');
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-100) || 'fee-receipt';
      uploadedPath = `${authData.user.id}/${obligation.order_id}/estate-fees/${obligation.id}/${crypto.randomUUID()}-${safeName}`;
      const { error: uploadError } = await supabase.storage.from('bank-transfer-receipts').upload(uploadedPath, file, { contentType: file.type, cacheControl: '3600', upsert: false });
      if (uploadError) throw uploadError;
      const { error: insertError } = await supabase.from('estate_fee_payments').insert({
        obligation_id: obligation.id,
        user_id: authData.user.id,
        amount,
        payment_method: 'bank_transfer',
        transfer_reference: reference,
        transfer_date: transferDate,
        receipt_path: uploadedPath,
        status: 'pending',
      });
      if (insertError) throw insertError;
      setEstateFeeDrafts((current) => ({ ...current, [obligation.id]: { amount: '', reference: '', transferDate: '', file: null } }));
      await loadProperties();
      toast.success('Transfer evidence submitted. It will count as paid only after Bridgefort verifies the funds.');
    } catch (e: any) {
      if (uploadedPath) {
        const { error: cleanupError } = await supabase.storage.from('bank-transfer-receipts').remove([uploadedPath]);
        if (cleanupError) console.warn('Unsubmitted fee receipt cleanup failed:', cleanupError.message);
      }
      setError(e?.message || 'Unable to submit fee payment evidence. Please try again.');
    } finally {
      setEstateFeeSubmittingId(null);
    }
  };

  const openEstateFeeReceipt = async (path: string, id: string) => {
    setEstateFeeReceiptId(id);
    let opened: Window | null = null;
    try {
      opened = window.open('about:blank', '_blank');
      if (!opened) throw new Error('Your browser blocked the receipt window. Allow pop-ups for Bridgefort and try again.');
      opened.opener = null;
      const { data, error: signedUrlError } = await supabase.storage.from('bank-transfer-receipts').createSignedUrl(path, 300);
      if (signedUrlError || !data?.signedUrl) throw new Error(signedUrlError?.message || 'Receipt could not be opened.');
      opened.location.href = data.signedUrl;
    } catch (receiptError: any) {
      opened?.close();
      setError(receiptError?.message || 'Receipt could not be opened.');
    } finally {
      setEstateFeeReceiptId(null);
    }
  };

  const showLegacyPropertyPanels = false;

  if (loading) return <Card className="border-white/10 bg-background/70 backdrop-blur-xl"><CardContent className="flex items-center justify-center py-16"><Loader2 className="mr-2 animate-spin" /> Loading your properties...</CardContent></Card>;

  return <div className="min-w-0 space-y-4 sm:space-y-6">{loadWarning && <div role="status" className="flex flex-col gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100 sm:flex-row sm:items-center sm:justify-between"><span>{loadWarning}</span><Button type="button" size="sm" variant="outline" className="min-h-10 shrink-0" onClick={() => void loadProperties()}>Refresh details</Button></div>}<Card className="overflow-hidden rounded-3xl border border-white/70 bg-card/90 shadow-[8px_8px_22px_rgba(35,25,55,0.10),-5px_-5px_16px_rgba(255,255,255,0.8)] backdrop-blur-xl dark:border-white/10 dark:shadow-[8px_8px_22px_rgba(0,0,0,0.3)]"><CardHeader className="border-b border-border/70 bg-gradient-to-r from-violet-100/80 via-white/70 to-amber-50/70 dark:from-violet-950/40 dark:via-slate-900/70 dark:to-amber-950/20"><CardTitle className="flex items-center gap-2"><Building size={20} /> My Properties</CardTitle><p className="text-sm text-muted-foreground">Track your estate purchases, plots, documentation, payments and progress in one place.</p></CardHeader><CardContent className="min-w-0 space-y-4 p-3 sm:space-y-5 sm:p-5 md:p-6">{error && <div role="alert" className="flex flex-col gap-2 rounded-xl border border-red-500/30 bg-red-50 p-3 text-sm text-red-900 dark:bg-red-950/30 dark:text-red-200 sm:flex-row sm:items-center sm:justify-between"><span>{error}</span><Button type="button" size="sm" variant="outline" className="min-h-10 shrink-0" onClick={() => void loadProperties()}>Refresh</Button></div>}{!grouped.length ? <div className="rounded-2xl border border-dashed border-white/10 py-14 text-center text-muted-foreground">No purchased property found yet. Start browsing available properties to make your first purchase.</div> : grouped.map((p) => { const paid=asNumber(p.amount_paid), total=asNumber(p.total_amount), balance=p.balance, progress=total?Math.min((paid/total)*100,100):0, events=timelines[p.order_id]||[], schedule=installments[p.order_id]||[]; return <div key={p.order_id} className="min-w-0 rounded-2xl border border-border/70 bg-gradient-to-br from-card via-card to-violet-50/70 p-3 shadow-[5px_5px_14px_rgba(35,25,55,0.08),-3px_-3px_10px_rgba(255,255,255,0.75)] dark:to-violet-950/20 dark:shadow-[5px_5px_14px_rgba(0,0,0,0.22)] sm:p-5"><div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between"><div><div className="flex flex-wrap items-center gap-2"><h3 className="text-lg font-semibold">{p.property_name||'Estate Property'}</h3><Badge variant={balance<=0?'default':'secondary'}>{balance<=0?'Fully Paid':'Ongoing'}</Badge></div><p className="mt-1 text-sm text-muted-foreground">{p.property_type||'Estate Land'} • <strong>Purchased quantity: {p.purchaseQuantity || 'Not specified'}</strong></p></div><div className="text-sm text-muted-foreground">Order #{String(p.order_id).slice(0,8)}</div></div>{(() => {
 const propertyAllocations = allocations.filter((allocation: any) => allocation.order_id === p.order_id && (!allocation.property_id || !p.item_property_id || allocation.property_id === p.item_property_id));
 const labels: Record<string,string> = {pending:'Pending allocation',allocated:'Allocated',possession_ready:'Possession ready',possessed:'Possessed',cancelled:'Cancelled'};
 return <section className="mt-4 rounded-xl border border-primary/20 bg-primary/5 p-4" aria-label="Allocation and possession details">
  <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-sm font-semibold">Allocation & possession</p><p className="mt-1 text-xs text-muted-foreground">Only plot allocations recorded by Bridgefort are shown here.</p></div><Badge variant="outline">{propertyAllocations.length} recorded</Badge></div>
  {allocationLoadError ? <p className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100">{allocationLoadError}</p> : propertyAllocations.length === 0 ? <p className="mt-3 rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">No plot allocation has been recorded for this purchase yet. Purchased quantity is shown separately and is not treated as an assigned plot number.</p> :
   <div className="mt-3 space-y-2">{propertyAllocations.map((allocation:any)=><div key={allocation.id} className="rounded-xl border border-border/70 bg-card/80 p-3">
    <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><p className="text-sm font-semibold">{allocation.estate_name_snapshot || p.property_name || 'Estate property'}</p><p className="mt-1 break-words text-xs text-muted-foreground">{allocation.plot_label || allocation.plot_id || 'Plot details pending confirmation'}</p>{allocation.location_snapshot && <p className="mt-1 text-xs text-muted-foreground">{allocation.location_snapshot}</p>}</div><Badge variant={allocation.allocation_status==='possessed'?'default':allocation.allocation_status==='cancelled'?'destructive':'secondary'}>{labels[allocation.allocation_status] || String(allocation.allocation_status || 'Status pending').replace(/_/g,' ')}</Badge></div>
    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">{allocation.allocation_date && <span>Allocated: {new Date(allocation.allocation_date).toLocaleDateString('en-NG')}</span>}{allocation.possession_date && <span>Possession: {new Date(allocation.possession_date).toLocaleDateString('en-NG')}</span>}</div>
    
    {allocation.allocation_letter_url && <a className="mt-3 inline-flex min-h-10 items-center font-semibold text-primary hover:underline" href={allocation.allocation_letter_url} target="_blank" rel="noopener noreferrer">View allocation letter</a>}
   </div>)}</div>}
 </section>;
})()}<div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3"><div className="min-w-0 rounded-xl border border-sky-200/70 bg-sky-50/80 p-3 shadow-inner dark:border-sky-900/50 dark:bg-sky-950/30"><p className="text-xs text-muted-foreground">Purchased quantity</p><p className="font-semibold">{p.purchaseQuantity || 'Not specified'}</p></div><div className="min-w-0 rounded-xl border border-violet-200/70 bg-violet-50/80 p-3 shadow-inner dark:border-violet-900/50 dark:bg-violet-950/30"><p className="text-xs text-muted-foreground">Purchase Price</p><p className="font-semibold">{money(total)}</p></div><div className="min-w-0 rounded-xl border border-emerald-200/70 bg-emerald-50/80 p-3 shadow-inner dark:border-emerald-900/50 dark:bg-emerald-950/30"><p className="text-xs text-muted-foreground">Amount Paid</p><p className="font-semibold">{money(paid)}</p></div><div className="min-w-0 rounded-xl border border-amber-300/70 bg-amber-50/90 p-3 shadow-inner dark:border-amber-800/50 dark:bg-amber-950/30"><p className="text-xs font-medium text-muted-foreground">OUTSTANDING BALANCE</p><p className="text-2xl font-extrabold tracking-tight">{money(balance)}</p></div></div>{showLegacyPropertyPanels && (<>
<div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
<div className="rounded-xl border border-indigo-200/70 bg-indigo-50/80 p-3 dark:border-indigo-900/50 dark:bg-indigo-950/30"><div className="flex items-center justify-between gap-2"><p className="text-xs font-semibold text-indigo-900 dark:text-indigo-200">Documentation fee</p><FileText size={15} className="shrink-0 text-indigo-600 dark:text-indigo-300"/></div>{(() => { const rows = documentationPayments.filter((x:any) => x.order_id === p.order_id); const paid = rows.filter((x:any) => ['approved','paid','completed','success'].includes(String(x.status||'').toLowerCase())).reduce((sum:number,x:any)=>sum+asNumber(x.amount),0); const docTotal = asNumber(p.documentation_price); const due = Math.max(docTotal-paid,0); return <><p className="mt-1 text-sm font-bold">{money(paid)} <span className="text-[11px] font-normal text-muted-foreground">paid</span></p><p className="mt-0.5 text-xs text-muted-foreground">{docTotal > 0 ? `Outstanding: ${money(due)}` : 'Fee not yet configured'}</p></>; })()}</div>
<div className="rounded-xl border border-orange-200/70 bg-orange-50/80 p-3 dark:border-orange-900/50 dark:bg-orange-950/30"><div className="flex items-center justify-between gap-2"><p className="text-xs font-semibold text-orange-900 dark:text-orange-200">Development fee / levy</p><WalletCards size={15} className="shrink-0 text-orange-600 dark:text-orange-300"/></div>{(() => { const rows=estateFeeObligations.filter((x:any)=>x.order_id===p.order_id&&x.status==='active'); const due=rows.reduce((sum:number,x:any)=>sum+asNumber(x.amount_due),0); const paid=rows.reduce((sum:number,x:any)=>sum+(x.estate_fee_payments||[]).filter((v:any)=>v.status==='approved').reduce((n:number,v:any)=>n+asNumber(v.amount),0),0); const pending=rows.reduce((sum:number,x:any)=>sum+(x.estate_fee_payments||[]).filter((v:any)=>v.status==='pending').reduce((n:number,v:any)=>n+asNumber(v.amount),0),0); return <><p className="mt-1 text-sm font-bold">{money(paid)} <span className="text-[11px] font-normal text-muted-foreground">paid</span></p><p className="mt-0.5 text-xs text-muted-foreground">{rows.length ? `Outstanding: ${money(Math.max(due-paid,0))}` : 'No fee or levy assigned yet'}</p>{pending>0&&<p className="mt-0.5 text-[11px] font-medium text-amber-800 dark:text-amber-200">Awaiting verification: {money(pending)}</p>}</>; })()}</div>
</div>
{(() => { const rows=estateFeeObligations.filter((x:any)=>x.order_id===p.order_id&&x.status==='active'); if(!rows.length)return null; return <details className="mt-4 rounded-xl border border-orange-200/70 bg-orange-50/40 p-3 dark:border-orange-900/50 dark:bg-orange-950/15"><summary className="cursor-pointer text-sm font-semibold text-orange-950 dark:text-orange-100">View development fee / levy details and submit payment</summary><div className="mt-3 space-y-3">{feePaymentHistoryUnavailable && <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100">Payment history could not be verified. New submissions are paused to prevent duplicate payment evidence. Refresh and try again.</p>}{rows.map((obligation:any)=>{const payments=obligation.estate_fee_payments||[];const approved=payments.filter((x:any)=>x.status==='approved').reduce((sum:number,x:any)=>sum+asNumber(x.amount),0);const pending=payments.filter((x:any)=>x.status==='pending').reduce((sum:number,x:any)=>sum+asNumber(x.amount),0);const available=Math.max(0,asNumber(obligation.amount_due)-approved-pending);const draft=estateFeeDrafts[obligation.id]||{amount:'',reference:'',transferDate:'',file:null};return <div key={obligation.id} className="rounded-xl border border-border/70 bg-card p-3"><div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-sm font-semibold">{obligation.fee_name}</p>{obligation.is_per_plot&&<p className="text-[11px] text-muted-foreground">{money(asNumber(obligation.unit_amount))} per plot × {obligation.plot_count} plots</p>}{obligation.due_date&&<p className="text-[11px] text-muted-foreground">Due {new Date(obligation.due_date).toLocaleDateString('en-NG')}</p>}</div><Badge variant={available<=0?'default':'secondary'}>{available<=0?'Fully covered':'Payment due'}</Badge></div><div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4"><div className="rounded-lg bg-muted/60 p-2"><p className="text-[10px] text-muted-foreground">Fee amount</p><p className="text-xs font-semibold">{money(asNumber(obligation.amount_due))}</p></div><div className="rounded-lg bg-emerald-50 p-2 dark:bg-emerald-950/30"><p className="text-[10px] text-muted-foreground">Paid</p><p className="text-xs font-semibold">{money(approved)}</p></div><div className="rounded-lg bg-amber-50 p-2 dark:bg-amber-950/30"><p className="text-[10px] text-muted-foreground">Pending review</p><p className="text-xs font-semibold">{money(pending)}</p></div><div className="rounded-lg bg-orange-50 p-2 dark:bg-orange-950/30"><p className="text-[10px] text-muted-foreground">Available to pay</p><p className="text-xs font-semibold">{money(available)}</p></div></div>{payments.length>0&&<div className="mt-3 space-y-1.5">{payments.map((payment:any)=><div key={payment.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 px-2.5 py-2 text-xs"><div><span className="font-medium">{money(asNumber(payment.amount))}</span><span className="ml-2 text-muted-foreground">{payment.transfer_reference}</span><span className="ml-2 text-[10px] uppercase text-muted-foreground">{String(payment.payment_method||'bank_transfer').replace('_',' ')}</span></div><div className="flex items-center gap-2"><Badge variant={payment.status==='approved'?'default':payment.status==='rejected'?'destructive':'secondary'}>{payment.status}</Badge>{payment.receipt_path&&<Button size="sm" variant="ghost" className="h-7 px-2" onClick={()=>openEstateFeeReceipt(payment.receipt_path,payment.id)} disabled={estateFeeReceiptId===payment.id}>{estateFeeReceiptId===payment.id?<Loader2 size={13} className="animate-spin"/>:<FileText size={13}/>} Receipt</Button>}</div></div>)}</div>}{available>0&&<div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2"><Input type="number" min="1" max={available} step="0.01" value={draft.amount} onChange={e=>setEstateFeeDrafts(current=>({...current,[obligation.id]:{...draft,amount:e.target.value}}))} placeholder={`Amount (up to ${money(available)})`}/><Input value={draft.reference} onChange={e=>setEstateFeeDrafts(current=>({...current,[obligation.id]:{...draft,reference:e.target.value}}))} placeholder="Bank transfer reference"/><Input type="date" value={draft.transferDate} onChange={e=>setEstateFeeDrafts(current=>({...current,[obligation.id]:{...draft,transferDate:e.target.value}}))}/><Input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={e=>setEstateFeeDrafts(current=>({...current,[obligation.id]:{...draft,file:e.target.files?.[0]||null}}))} className="text-xs file:mr-2 file:rounded-md file:border-0 file:bg-muted file:px-2 file:py-1 file:text-xs"/><div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2"><p className="text-[11px] text-muted-foreground">{draft.file?draft.file.name:'Attach transfer receipt (JPG, PNG, WebP or PDF; max 5 MB).'}</p><Button size="sm" onClick={()=>submitEstateFeePayment(obligation)} disabled={estateFeeSubmittingId===obligation.id || feePaymentHistoryUnavailable}>{estateFeeSubmittingId===obligation.id?<Loader2 size={14} className="mr-1 animate-spin"/>:<Upload size={14} className="mr-1"/>}Submit transfer</Button></div></div>}</div>;})}</div></details>; })()}
</>)}<div className="mt-5"><div className="mb-2 flex justify-between text-xs text-muted-foreground"><span>Payment progress</span><span>{Math.round(progress)}%</span></div><div className="h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-primary transition-all" style={{width:`${progress}%`}} /></div></div>{schedule.length>0&&<details className="mt-4 rounded-xl border border-border/70 bg-muted/30 p-3 sm:p-4"><summary className="cursor-pointer list-none text-sm font-semibold marker:hidden">View installment schedule and payment history</summary><div className="mt-4"><div className="flex items-center gap-2 text-sm font-medium"><CalendarDays size={16}/> Installment Schedule</div><div className="mt-3 space-y-2">{schedule.map((s:any)=><div key={s.id||s.installment_number} className="grid grid-cols-[1fr_auto] gap-3 rounded-lg border border-white/10 bg-black/10 p-3 sm:grid-cols-[1fr_auto_auto_auto] sm:items-center"><div><p className="text-sm font-medium">Installment {s.installment_number}</p>{s.due_date&&<p className="text-[11px] text-muted-foreground">Due {new Date(s.due_date).toLocaleDateString('en-NG')}</p>}</div><span className="text-xs text-muted-foreground">Due {money(asNumber(s.amount_due))}</span><span className="text-xs font-medium">Paid {money(asNumber(s.amount_paid))}</span><Badge variant={s.status==='paid'?'default':s.status==='partial'?'secondary':'outline'}>{s.status==='partial'?'PARTIAL':String(s.status||'PENDING').toUpperCase()}</Badge></div>)}</div></div></details>}{balance>0&&<div className="mt-5 rounded-xl border border-white/10 bg-white/[0.025] p-4"><div className="mb-3 flex items-center gap-2 text-sm font-medium"><WalletCards size={16}/> Flexible installment payment</div><p className="mb-3 text-xs text-muted-foreground">Enter any amount you have available. There is no fixed installment amount, provided it does not exceed your current balance.</p><div className="flex flex-col gap-2 sm:flex-row"><Input type="number" min="1" max={balance} value={amounts[p.order_id]||''} onChange={e=>setAmounts(x=>({...x,[p.order_id]:e.target.value}))} placeholder={`Up to ${money(balance)}`}/><Button onClick={()=>startPayment(p)} disabled={payingId===p.order_id}>{payingId===p.order_id?<Loader2 className="mr-2 animate-spin" size={16}/>:<CreditCard className="mr-2" size={16}/>} Make Payment</Button></div></div>}{showLegacyPropertyPanels && (<>
<div className="mt-5 rounded-xl border border-border/70 bg-muted/25 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2 text-sm font-semibold"><FileText size={16}/> Documents received</div><Badge variant="outline">{transactionDocuments.filter((d:any)=>d.order_id===p.order_id).length} sent</Badge></div><p className="mt-1 text-xs text-muted-foreground">Documents officially issued to your account for this property.</p><div className="mt-3 space-y-2">{!transactionDocuments.some((d:any)=>d.order_id===p.order_id)?<p className="rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">No transaction documents have been recorded as issued yet.</p>:transactionDocuments.filter((d:any)=>d.order_id===p.order_id).map((document:any)=><div key={document.id} className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-card p-3"><div className="min-w-0"><p className="break-words text-xs font-semibold">{String(document.document_type||'Property document').replace(/_/g,' ').replace(/\\b\\w/g,(m:string)=>m.toUpperCase())}</p><p className="mt-1 break-all text-[11px] text-muted-foreground">{document.file_name} · {document.sent_at?new Date(document.sent_at).toLocaleDateString('en-NG'):''}</p></div><Button size="sm" variant="outline" onClick={()=>openReceivedDocument(document)} disabled={openingDocumentId===document.id}>{openingDocumentId===document.id?<Loader2 size={13} className="mr-1 animate-spin"/>:<FileText size={13} className="mr-1"/>}Open</Button></div>)}</div></div><div className="mt-5 rounded-xl border border-white/10 bg-white/[0.025] p-4"><div className="flex items-center gap-2 text-sm font-medium"><FileText size={16}/> Complete Documentation Bundle</div><p className="mt-1 text-xs text-muted-foreground">Documentation is a complete bundle charged per plot. {money(documentationPerPlot)} × {p.plotCount} {p.plotCount===1?'plot':'plots'}.</p><div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-xs text-muted-foreground">Total Documentation Fee</p><p className="text-xl font-extrabold">{p.documentation_price>0?money(p.documentation_price):'Not set yet'}</p>{p.documentation_name&&<p className="text-xs text-muted-foreground mt-1">{p.documentation_name}</p>}</div><Button variant="outline" onClick={()=>startDocumentationPayment(p)} disabled={!p.documentation_price||p.documentation_price<=0||documentationPayingId===p.order_id}>{documentationPayingId===p.order_id?<Loader2 className="mr-2 animate-spin" size={16}/>:<CreditCard className="mr-2" size={16}/>} Pay Documentation</Button></div></div>
</>)}<div className="mt-5 border-t border-white/10 pt-4"><div className="flex items-center gap-2 text-sm font-medium"><Clock3 size={15}/> Payment Timeline</div><div className="mt-3 space-y-3">{!events.length?<div className="text-xs text-muted-foreground">No approved payments recorded yet.</div>:events.map((event:any)=><div key={event.event_id} className="flex gap-3 rounded-xl border border-white/10 bg-black/10 p-3"><div className="mt-0.5"><CheckCircle2 size={15}/></div><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-medium">{event.event_label}</p><p className="text-sm font-semibold">{money(asNumber(event.amount))}</p></div><p className="mt-1 text-xs text-muted-foreground">{new Date(event.event_at).toLocaleString('en-NG')} • {event.status}</p>{event.reference&&<p className="mt-1 truncate text-[11px] text-muted-foreground">Ref: {event.reference}</p>}{event.event_type==='land'&&<p className="mt-1 text-[11px] text-muted-foreground">Balance after payment: {money(asNumber(event.balance_after))}</p>}</div></div>)}</div><div className="mt-4 grid gap-2 text-xs text-muted-foreground"><div className="flex items-center gap-2"><CalendarDays size={14}/> Order created {p.created_at?new Date(p.created_at).toLocaleDateString('en-NG'):''}</div><div className="flex items-center gap-2"><CheckCircle2 size={14}/> {balance<=0?'Property fully paid':'Payment plan in progress'}</div></div></div></div>;})}</CardContent></Card></div>;
};

export default PropertiesTab;
