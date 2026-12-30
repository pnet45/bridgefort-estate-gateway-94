import React, { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { CheckCircle, XCircle, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useEcommerce } from '@/contexts/ecommerce';
import { supabase } from '@/integrations/supabase/client';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';

const PaymentSuccess = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [verificationStatus, setVerificationStatus] = useState<'loading' | 'success' | 'failed'>('loading');
  const [paymentDetails, setPaymentDetails] = useState<any>(null);
  const [isMembership, setIsMembership] = useState(false);
  const { clearCart } = useEcommerce();

  useEffect(() => {
    const reference = searchParams.get('reference');
    const stripeSessionId = searchParams.get('stripe_session_id');
    if (stripeSessionId) verifyStripe(stripeSessionId);
    else if (reference) verifyPayment(reference);
    else setVerificationStatus('failed');
  }, [searchParams]);

  const verifyStripe = async (session_id: string) => {
    try {
      const { data, error } = await supabase.functions.invoke('stripe-verify', { body: { session_id } });
      if (error) throw error;
      if (data?.status) { setVerificationStatus('success'); setPaymentDetails({ reference: session_id, amount: data?.session?.amount_total, currency: (data?.session?.currency || 'usd').toUpperCase(), provider: 'Stripe' }); clearCart(); }
      else setVerificationStatus('failed');
    } catch (e) { console.error('Stripe verify error:', e); setVerificationStatus('failed'); }
  };

  const verifyPayment = async (reference: string) => {
    try {
      setIsMembership(reference.startsWith('BHREALTOR_'));
      const { data, error } = await supabase.functions.invoke('paystack-verify', { body: { reference } });
      if (error) throw new Error(error.message);
      if (data?.status && data?.data?.status === 'success') { setVerificationStatus('success'); setPaymentDetails(data.data); clearCart(); }
      else setVerificationStatus('failed');
    } catch (error) { console.error('Payment verification error:', error); setVerificationStatus('failed'); }
  };

  return <div className="min-h-screen bg-background text-foreground"><Navbar /><div className="pt-[88px] lg:pt-[104px] container-custom py-8"><div className="max-w-md mx-auto"><Card><CardHeader className="text-center">
    {verificationStatus === 'loading' && <><Loader2 className="h-16 w-16 animate-spin mx-auto text-estate-blue mb-4" /><CardTitle>Verifying Payment...</CardTitle></>}
    {verificationStatus === 'success' && <><CheckCircle className="h-16 w-16 mx-auto text-green-500 mb-4" /><CardTitle className="text-green-700">Payment Successful!</CardTitle></>}
    {verificationStatus === 'failed' && <><XCircle className="h-16 w-16 mx-auto text-red-500 mb-4" /><CardTitle className="text-red-700">Payment Failed</CardTitle></>}
  </CardHeader><CardContent className="text-center space-y-4">
    {verificationStatus === 'success' && paymentDetails && <div className="space-y-3"><p className="text-muted-foreground">Transaction Reference: <span className="font-mono">{paymentDetails.reference}</span></p><p className="text-gray-600">Amount: <span className="font-bold">₦{(Number(paymentDetails.amount || 0) / 100).toLocaleString()}</span></p>{isMembership ? <div className="rounded-xl bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200 p-3 text-sm">Your BHRealtor membership payment has been verified and your Realtor package has been activated. Eligible referral commissions are now processed by the network commission engine.</div> : <div className="rounded-xl bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200 p-3 text-sm">Your property payment was verified successfully and is now in the appropriate order approval workflow.</div>}</div>}
    {verificationStatus === 'failed' && <p className="text-gray-600">We couldn't verify your payment. Please contact our support team if you believe this is an error.</p>}
    <div className="flex gap-2"><Button onClick={() => navigate('/properties')} className="flex-1 bg-estate-blue hover:bg-estate-darkBlue">Browse Properties</Button>{verificationStatus === 'success' && <Button onClick={() => navigate(isMembership ? '/bmc-partner-hub' : '/dashboard')} variant="outline" className="flex-1">{isMembership ? 'View BMC Hub' : 'View Orders'}</Button>}</div>
  </CardContent></Card></div></div><Footer /></div>;
};

export default PaymentSuccess;
