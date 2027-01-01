import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/contexts/auth';
import { supabase } from '@/integrations/supabase/client';
import Navbar from '@/components/Navbar';
import BMCIdentityKYC from '@/components/bmc/BMCIdentityKYC';
import BHRealtors from '@/pages/BHRealtors';
import BMCNetworkTree from '@/components/bmc/BMCNetworkTree';
import BMCEngagementCenter from '@/components/bmc/BMCEngagementCenter';
import BMCMembershipPlans from '@/components/bmc/BMCMembershipPlans';
import Footer from '@/components/Footer';
import { Button } from '@/components/ui/button';
import { toast } from '@/hooks/use-toast';
import { Badge } from '@/components/ui/badge';
import { RefreshCw, Loader2, Building2, Plane, Sprout, ShieldCheck, ArrowRight, Copy, Coins, Menu, X, PanelLeftClose, PanelLeftOpen, Users, Network, FileText, QrCode, Share2, MessageCircle, Send, Mail, Clock, Trophy } from 'lucide-react';

type Division = 'homes' | 'travels' | 'agrovest';
type DivisionReferralCode = { division: Division; referral_code: string; created_at: string; };
type BmcCommission = { commission_id: string; division: 'homes' | 'agrovest' | 'travels'; source_type: string; gross_customer_payment: number; commission_rate: number; commission_amount: number; status: 'held' | 'earned' | 'paid' | 'reversed'; payment_reference: string | null; created_at: string; paid_at: string | null; payout_reference: string | null; withholding_tax_amount: number | null; administrative_fee_amount: number | null; net_payable_amount: number | null; deduction_note: string | null; admin_fee_approval_reference: string | null; disclosed_at: string | null; };
type ShareProduct = { product_id: string; division: Division; product_type: string; title: string; description: string | null; image_url: string | null; destination_url: string | null; };
type ShareSubmission = { submission_id: string; division: Division; product_title: string; platform: string; post_url: string; status: 'pending_review' | 'approved' | 'rejected'; review_note: string | null; created_at: string; reviewed_at: string | null; };

type DivisionApplication = {
  id: string;
  division: Division;
  application_status: 'pending_review' | 'referral_only' | 'legacy_existing' | 'approved' | 'rejected' | 'suspended' | 'withdrawn';
  requested_at: string;
  reviewed_at: string | null;
};

const divisionDetails: Record<Division, { title: string; description: string; icon: React.ReactNode }> = {
  homes: { title: 'Bridgefort Homes', description: 'Real estate and property services', icon: <Building2 className="h-5 w-5" /> },
  travels: { title: 'Bridgefort Travels', description: 'Travel, flights, accommodation and tours', icon: <Plane className="h-5 w-5" /> },
  agrovest: { title: 'Bridgefort Agrovest', description: 'Agriculture and agribusiness', icon: <Sprout className="h-5 w-5" /> },
};

const statusLabels: Record<DivisionApplication['application_status'], string> = {
  pending_review: 'Pending review',
  referral_only: 'Referral attribution enabled · approval pending',
  legacy_existing: 'Existing BH-Realtors account',
  approved: 'Approved',
  rejected: 'Not approved',
  suspended: 'Temporarily suspended',
  withdrawn: 'Withdrawn',
};

const statusStyles: Record<DivisionApplication['application_status'], string> = {
  pending_review: 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-200',
  referral_only: 'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-500/40 dark:bg-slate-800 dark:text-slate-200',
  legacy_existing: 'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-500/40 dark:bg-slate-800 dark:text-slate-200',
  approved: 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-400/10 dark:text-emerald-200',
  rejected: 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-200',
  suspended: 'border-orange-300 bg-orange-50 text-orange-800 dark:border-orange-400/30 dark:bg-orange-400/10 dark:text-orange-200',
  withdrawn: 'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-500/40 dark:bg-slate-800 dark:text-slate-300',
};

export default function BMCPartnerHub() {
  const { user, profile, loading: authLoading } = useAuth();
  const [applications, setApplications] = useState<DivisionApplication[]>([]);
  const [divisionReferralCodes, setDivisionReferralCodes] = useState<DivisionReferralCode[]>([]);
  const [commissionRows, setCommissionRows] = useState<BmcCommission[]>([]);
  const [shareProducts, setShareProducts] = useState<ShareProduct[]>([]);
  const [shareSubmissions, setShareSubmissions] = useState<ShareSubmission[]>([]);
  const [bonusSummary, setBonusSummary] = useState({ points_balance: 0, naira_value: 0, approved_shares: 0, pending_shares: 0 });
  const [recruitmentReferrals, setRecruitmentReferrals] = useState(0);
  const [shareProductId, setShareProductId] = useState('');
  const [sharePlatform, setSharePlatform] = useState('facebook');
  const [sharePostUrl, setSharePostUrl] = useState('');
  const [submittingShare, setSubmittingShare] = useState(false);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [selectedAdditionalDivisions, setSelectedAdditionalDivisions] = useState<Division[]>([]);
  const [agreedToBmcTerms, setAgreedToBmcTerms] = useState(false);
  const [acknowledgedBmcPrivacy, setAcknowledgedBmcPrivacy] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [submittingApplications, setSubmittingApplications] = useState(false);
  const [menuCollapsed, setMenuCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const loadApplications = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const { data, error } = await (supabase as any)
      .from('bmc_partner_divisions')
      .select('id,division,application_status,requested_at,reviewed_at')
      .eq('user_id', user.id)
      .order('requested_at', { ascending: true });
    if (error) {
      console.warn('BMC division status is not available yet:', error.message);
      setUnavailable(true);
      setApplications([]);
    } else {
      setUnavailable(false);
      setApplications(Array.isArray(data) ? data as DivisionApplication[] : []);
    }
    const { data: referralData, error: referralError } = await supabase.rpc('get_my_bmc_division_referral_codes' as never, {} as never) as unknown as { data: DivisionReferralCode[] | null; error: { message: string } | null };
    if (referralError) {
      console.info('Division referral links are not active in this environment yet.');
      setDivisionReferralCodes([]);
    } else {
      setDivisionReferralCodes(Array.isArray(referralData) ? referralData : []);
    }
    const { data: commissionData, error: commissionError } = await supabase.rpc(
      'get_my_bmc_division_commission_details' as never,
      {} as never
    ) as unknown as { data: BmcCommission[] | null; error: { message: string } | null };
    if (commissionError) {
      console.warn('BMC commission history is not available:', commissionError.message);
      setCommissionRows([]);
    } else {
      setCommissionRows(Array.isArray(commissionData) ? commissionData : []);
    }
    const [shareProductResult, shareSubmissionResult, bonusResult, recruitmentResult] = await Promise.all([
      (supabase as any).rpc('get_bmc_shareable_marketing_products'),
      (supabase as any).rpc('get_my_bmc_marketing_share_submissions'),
      (supabase as any).rpc('get_my_bmc_bonus_points_summary'),
      (supabase as any).rpc('get_my_bmc_recruitment_referral_count'),
    ]);
    if (!shareProductResult.error) setShareProducts(Array.isArray(shareProductResult.data) ? shareProductResult.data : []);
    else setShareProducts([]);
    if (!shareSubmissionResult.error) setShareSubmissions(Array.isArray(shareSubmissionResult.data) ? shareSubmissionResult.data : []);
    else setShareSubmissions([]);
    if (!bonusResult.error && Array.isArray(bonusResult.data) && bonusResult.data[0]) {
      setBonusSummary({
        points_balance: Number(bonusResult.data[0].points_balance || 0),
        naira_value: Number(bonusResult.data[0].naira_value || 0),
        approved_shares: Number(bonusResult.data[0].approved_shares || 0),
        pending_shares: Number(bonusResult.data[0].pending_shares || 0),
      });
    }
    if (!recruitmentResult.error) setRecruitmentReferrals(Number(recruitmentResult.data || 0));
    setLoading(false);
  }, [user]);

  useEffect(() => {
    if (user) void loadApplications();
    else if (!authLoading) setLoading(false);
  }, [user, authLoading, loadApplications]);

  const submitMarketingShare = async () => {
    if (!shareProductId || !sharePostUrl.trim()) {
      toast({ title: 'Select a marketing material and add your public post URL', variant: 'destructive' });
      return;
    }
    if (!/^https:\/\//i.test(sharePostUrl.trim())) {
      toast({ title: 'A public HTTPS post URL is required', variant: 'destructive' });
      return;
    }
    setSubmittingShare(true);
    const { error } = await (supabase as any).rpc('submit_bmc_marketing_share', {
      _catalogue_product_id: shareProductId,
      _platform: sharePlatform,
      _post_url: sharePostUrl.trim(),
    });
    setSubmittingShare(false);
    if (error) {
      toast({ title: 'Share submission failed', description: error.message, variant: 'destructive' });
      return;
    }
    toast({ title: 'Share submitted for verification', description: 'One point (₦0.25) is credited after an administrator verifies the public post.' });
    setSharePostUrl('');
    await loadApplications();
  };

  const referralCode = profile?.pbo_referral_code || '';
  // The database mirrors one canonical BMC identity code across all three division
  // lookup rows. The share surface deliberately exposes one universal signup link.
  const bmcReferralCode = divisionReferralCodes[0]?.referral_code || '';
  const bmcReferralLink = bmcReferralCode
    ? `${window.location.origin}/bridgefort-realtors-login?bmc_ref=${encodeURIComponent(bmcReferralCode)}`
    : '';
  const bmcShareText = `Join Bridgefort through my BMC referral link. You can explore Bridgefort Homes, Travels and Agrovest: ${bmcReferralLink}`;
  const bmcQrUrl = bmcReferralLink
    ? `https://quickchart.io/qr?text=${encodeURIComponent(bmcReferralLink)}&size=420&margin=2`
    : '';
  const copyBmcReferralLink = async () => {
    if (!bmcReferralLink) return;
    try {
      await navigator.clipboard.writeText(bmcReferralLink);
      toast({ title: 'BMC referral link copied', description: 'Your single referral link works across Bridgefort Homes, Travels and Agrovest.' });
    } catch {
      toast({ title: 'Unable to copy link', description: 'Please select and copy the referral link manually.', variant: 'destructive' });
    }
  };
  const shareBmcReferralLink = async () => {
    if (!bmcReferralLink) return;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Join Bridgefort', text: bmcShareText, url: bmcReferralLink });
      } catch (error: any) {
        if (error?.name !== 'AbortError') await copyBmcReferralLink();
      }
    } else {
      await copyBmcReferralLink();
    }
  };
  const shareBmcToSocial = (network: 'whatsapp' | 'telegram' | 'facebook' | 'x' | 'email') => {
    if (!bmcReferralLink) return;
    const text = encodeURIComponent(bmcShareText);
    const url = encodeURIComponent(bmcReferralLink);
    const targets = {
      whatsapp: `https://wa.me/?text=${text}`,
      telegram: `https://t.me/share/url?url=${url}&text=${text}`,
      facebook: `https://www.facebook.com/sharer/sharer.php?u=${url}`,
      x: `https://twitter.com/intent/tweet?text=${text}`,
      email: `mailto:?subject=${encodeURIComponent('Join Bridgefort')}&body=${text}`,
    };
    window.open(targets[network], '_blank', 'noopener,noreferrer');
  };

  const availableDivisions = applications.filter((application) => application.application_status === 'referral_only').map((application) => application.division);

  const submitAdditionalApplications = async () => {
    if (selectedAdditionalDivisions.length === 0 || !agreedToBmcTerms || !acknowledgedBmcPrivacy) return;
    setSubmittingApplications(true);
    const results = await Promise.all(selectedAdditionalDivisions.map((division) =>
      supabase.rpc('request_bmc_division_application' as never, {
        _division: division,
        _agree_to_bmc_terms: true,
        _acknowledge_bmc_privacy: true,
        _marketing_consent: marketingConsent,
      } as never) as unknown as Promise<{ error: { message: string } | null }>
    ));
    const succeeded = results.filter((result) => !result.error).length;
    if (succeeded > 0) {
      toast({ title: 'BMC applications submitted', description: `${succeeded} division application(s) have been sent for separate review.` });
      setSelectedAdditionalDivisions([]);
      setAgreedToBmcTerms(false);
      setAcknowledgedBmcPrivacy(false);
      setMarketingConsent(false);
      await loadApplications();
    }
    if (succeeded < results.length) {
      toast({ title: 'Some applications could not be submitted', description: 'Please refresh and retry the remaining division applications.', variant: 'destructive' });
    }
    setSubmittingApplications(false);
  };

  if (authLoading) {
    return <div className="flex min-h-screen items-center justify-center bg-background"><Loader2 className="h-8 w-8 animate-spin text-estate-blue" /></div>;
  }

  if (!user) {
    return (
      <div className="flex min-h-screen flex-col bg-background">
        <Navbar />
        <main className="container-custom flex-1 pt-32">
          <h1 className="text-3xl font-bold text-foreground">BMC Partner Hub</h1>
          <p className="mt-3 text-muted-foreground">Sign in to view your Bridgefort partner account and division applications.</p>
          <Link to="/bridgefort-realtors-login"><Button className="mt-5">Sign in to BMC</Button></Link>
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="container-custom pb-16 pt-24 sm:pt-28">
        <div className="mb-4 flex items-center justify-between lg:hidden">
          <p className="text-sm font-semibold text-foreground">BMC Workspace</p>
          <Button variant="outline" size="sm" onClick={() => setMobileMenuOpen(value => !value)} aria-expanded={mobileMenuOpen}>
            {mobileMenuOpen ? <X className="mr-2 h-4 w-4" /> : <Menu className="mr-2 h-4 w-4" />}
            {mobileMenuOpen ? 'Close menu' : 'Menu'}
          </Button>
        </div>
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
          <aside className={"w-full shrink-0 rounded-2xl border border-border bg-card p-3 shadow-sm lg:sticky lg:top-24 " + (mobileMenuOpen ? 'block' : 'hidden') + " lg:block " + (menuCollapsed ? 'lg:w-[4.5rem]' : 'lg:w-60')}>
            <div className="mb-3 hidden items-center justify-between lg:flex">
              {!menuCollapsed && <span className="px-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">Workspace</span>}
              <Button variant="ghost" size="icon" onClick={() => setMenuCollapsed(value => !value)} aria-label={menuCollapsed ? 'Expand BMC menu' : 'Collapse BMC menu'}>
                {menuCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
              </Button>
            </div>
            <nav aria-label="BMC workspace navigation" className="grid gap-1">
              {[
                { href: '#bmc-overview', label: 'Overview', icon: Building2 },
                { href: '#bmc-membership', label: 'Membership plans', icon: Coins },
                { href: '#bmc-applications', label: 'My divisions', icon: FileText },
                { href: '#bmc-referrals', label: 'Referral links', icon: Users },
                { href: '#bmc-network', label: 'My network', icon: Network },
                { href: '#bmc-commissions', label: 'Commissions', icon: Coins },
                { href: '#bmc-activities', label: 'Activity Centre', icon: Trophy },
                { href: '#existing-bh-membership', label: 'Existing membership', icon: Users },
              ].map(({ href, label, icon: Icon }) => (
                <a key={href} href={href} onClick={() => setMobileMenuOpen(false)} title={menuCollapsed ? label : undefined} className="flex min-h-10 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
                  <Icon className="h-4 w-4 shrink-0 text-[#b98719]" />
                  <span className={menuCollapsed ? 'lg:hidden' : ''}>{label}</span>
                </a>
              ))}
            </nav>
          </aside>
          <div className="min-w-0 flex-1 space-y-8">
        <section id="bmc-overview" className="relative isolate overflow-hidden rounded-3xl border border-[#d5a62d]/50 bg-[#200d2b] text-white shadow-lg">
          <div className="grid items-center gap-5 p-5 sm:p-7 lg:grid-cols-[1.1fr_.9fr] lg:p-9">
            <div>
              <p className="text-xs font-bold uppercase tracking-[.24em] text-[#f1d47d]">Bridgefort Multi-Business Consultant Network</p>
              <h1 className="mt-3 text-3xl font-black leading-tight sm:text-4xl">Welcome to your BMC Partner Hub</h1>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-white/85">Manage your Bridgefort Homes, Travels and Agrovest participation from one place. Track referrals, grow your BMC network and follow your commission progress.</p>
              <div className="mt-5 flex flex-wrap gap-2">
                <a href="#bmc-network" className="inline-flex min-h-10 items-center rounded-lg bg-[#e0b43f] px-4 text-sm font-bold text-[#2b1232] hover:bg-[#f0cb65]">View my network</a>
                <a href="#bmc-referrals" className="inline-flex min-h-10 items-center rounded-lg border border-white/40 px-4 text-sm font-semibold text-white hover:bg-white/10">Share referral link</a>
              </div>
            </div>
            <div className="overflow-hidden rounded-2xl border border-white/20 bg-white/5 shadow-xl">
              <img src="/images/bmc/bmc-campaign-banner.webp" alt="Bridgefort BMC partner network campaign" className="aspect-[16/9] w-full object-cover" loading="eager" />
              <div className="px-4 py-3"><p className="text-sm font-bold text-[#f1d47d]">One network. Multiple opportunities.</p><p className="mt-1 text-xs text-white/75">People. Products. Prosperity.</p></div>
            </div>
          </div>
        </section>
        <section className="rounded-3xl border border-border bg-card p-6 shadow-sm sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-estate-blue">Bridgefort Multi-Business Consultant</p>
              <h2 className="mt-2 text-2xl font-bold text-foreground sm:text-3xl">Your account overview</h2>
              <Link to="/bmc" className="mt-2 inline-flex items-center text-sm font-semibold text-estate-blue hover:underline">View public BMC campaign page <ArrowRight className="ml-1 h-4 w-4" /></Link>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">One Bridgefort partner identity across multiple business divisions. Each division has its own application review and approval status.</p>
            </div>
            <Button variant="outline" onClick={() => void loadApplications()} disabled={loading}>
              {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />} Refresh
            </Button>
          </div>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-border bg-muted/30 p-4">
              <p className="text-xs text-muted-foreground">Partner account</p>
              <p className="mt-1 font-semibold text-foreground">{profile?.first_name || user.email?.split('@')[0] || 'BMC Partner'}</p>
              <p className="mt-1 text-xs text-muted-foreground">Your authenticated Bridgefort account is your unified partner identity across selected divisions.</p>
            </div>
            <div className="rounded-xl border border-border bg-muted/30 p-4">
              <p className="text-xs text-muted-foreground">BMC account reference</p>
              <p className="mt-1 font-mono text-lg font-semibold text-foreground">{'BMC-' + user.id.slice(0, 8).toUpperCase()}</p>
              <p className="mt-1 text-xs text-muted-foreground">This is your account reference. Your single shareable BMC referral code works across all three businesses. Any existing BH-Realtors referral code remains valid for referrals already using that code.</p>
            </div>
          </div>
        </section>

        <BMCMembershipPlans />

        {(Boolean(profile?.is_pbo) || applications.length > 0) && <BMCIdentityKYC />}

        <section id="bmc-applications" className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold text-foreground">Your division applications</h2>
              <p className="mt-1 text-sm text-muted-foreground">Your single BMC referral code works across all three businesses. Each business division still has its own operational approval and commission eligibility.</p>
            </div>
            <Badge variant="outline">{applications.length} division {applications.length === 1 ? 'record' : 'records'}</Badge>
          </div>

          {unavailable && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm leading-6 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-100">
              Division status is not available yet because the BMC application records have not been enabled in this environment. Your existing Bridgefort account and referral information remain unchanged.
            </div>
          )}

          {loading ? (
            <div className="flex items-center gap-3 rounded-xl border border-border p-6 text-sm text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /> Loading division applications…</div>
          ) : applications.length > 0 ? (
            <div className="grid gap-4 md:grid-cols-3">
              {applications.map((application) => {
                const details = divisionDetails[application.division];
                return (
                  <article key={application.id} className="rounded-2xl border border-border bg-card p-5 shadow-sm">
                    <div className="flex items-center gap-3 text-estate-blue">
                      <span className="rounded-xl bg-estate-blue/10 p-3">{details.icon}</span>
                      <div>
                        <h3 className="font-semibold text-foreground">{details.title}</h3>
                        <p className="text-xs text-muted-foreground">{details.description}</p>
                      </div>
                    </div>
                    <div className="mt-5">
                      <Badge className={statusStyles[application.application_status]}>{statusLabels[application.application_status]}</Badge>
                    </div>
                    <p className="mt-4 text-xs text-muted-foreground">Application recorded {new Date(application.requested_at).toLocaleDateString()}</p>
                    {application.application_status === 'pending_review' && <p className="mt-2 text-sm leading-5 text-muted-foreground">Your application is awaiting review. Referral attribution is active, but commission eligibility and division access remain on hold until approval.</p>}
                    {application.application_status === 'referral_only' && <p className="mt-2 text-sm leading-5 text-muted-foreground">Your central BMC referral code works for this business, so referrals can be recorded. Apply for this division when you are ready to request operational approval; commissions remain on hold until approval.</p>}
                    {application.application_status === 'legacy_existing' && <p className="mt-2 text-sm leading-5 text-muted-foreground">Your previous BH-Realtors account has been retained. This existing membership status does not change your membership or independently approve other divisions.</p>}
                    {application.application_status === 'approved' && <p className="mt-2 flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-300"><ShieldCheck className="h-4 w-4" /> Division approval recorded.</p>}
                    {application.application_status === 'rejected' && <p className="mt-2 text-sm text-muted-foreground">Contact Bridgefort support if you need clarification about this decision.</p>}
                    {application.application_status === 'suspended' && <p className="mt-2 text-sm text-muted-foreground">Contact Bridgefort support for information about this restriction.</p>}
                    {application.application_status === 'withdrawn' && <p className="mt-2 text-sm text-muted-foreground">This application is no longer active.</p>}
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-border bg-card p-6">
              <div className="flex items-center gap-3">
                <Clock className="h-5 w-5 text-muted-foreground" />
                <h3 className="font-semibold text-foreground">No division applications recorded</h3>
              </div>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">When you submit a BMC application and select your business divisions, the requested divisions will appear here separately. You can continue using your existing Bridgefort services in the meantime.</p>
              <Link to="/bridgefort-realtors-login" className="mt-4 inline-flex items-center text-sm font-semibold text-estate-blue hover:underline">BMC registration <ArrowRight className="ml-2 h-4 w-4" /></Link>
            </div>
          )}
        </section>

        <section id="bmc-referrals" className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold text-foreground">Your unified BMC referral link</h2>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">One personal BMC referral identity connects prospects to Bridgefort Homes, Bridgefort Travels and Bridgefort Agrovest. Share this single link or QR code; the system records the appropriate business referral while each division's approval and commission rules remain separate.</p>
            </div>
            <Badge variant="outline">One code · three businesses</Badge>
          </div>

          {bmcReferralCode && bmcReferralLink ? (
            <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_230px]">
              <div className="min-w-0 space-y-4">
                <div className="rounded-xl border border-border bg-muted/30 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Your single BMC referral code</p>
                  <p className="mt-2 break-all font-mono text-xl font-bold tracking-wide text-foreground">{bmcReferralCode}</p>
                  <p className="mt-2 text-xs text-muted-foreground">This is your canonical BMC identity code. It is shared across the three business divisions; the individual division records remain in the database for attribution and commission accounting.</p>
                </div>
                <div className="rounded-xl border border-border p-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Your shareable referral link</p>
                  <p className="mt-2 break-all rounded-lg bg-muted/50 p-3 text-sm text-foreground">{bmcReferralLink}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button type="button" onClick={() => void copyBmcReferralLink()} variant="outline">
                      <Copy className="mr-2 h-4 w-4" /> Copy referral link
                    </Button>
                    <Button type="button" onClick={() => void shareBmcReferralLink()}>
                      <Share2 className="mr-2 h-4 w-4" /> Share link
                    </Button>
                  </div>
                </div>
                <div className="rounded-xl border border-border p-4">
                  <p className="text-sm font-semibold text-foreground">Share directly on social media</p>
                  <p className="mt-1 text-xs text-muted-foreground">Send your same BMC referral link through your preferred channel.</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button type="button" size="sm" variant="outline" onClick={() => shareBmcToSocial('whatsapp')}><MessageCircle className="mr-2 h-4 w-4" /> WhatsApp</Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => shareBmcToSocial('telegram')}><Send className="mr-2 h-4 w-4" /> Telegram</Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => shareBmcToSocial('facebook')}><Share2 className="mr-2 h-4 w-4" /> Facebook</Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => shareBmcToSocial('x')}><Share2 className="mr-2 h-4 w-4" /> X</Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => shareBmcToSocial('email')}><Mail className="mr-2 h-4 w-4" /> Email</Button>
                  </div>
                </div>
              </div>
              <div className="flex flex-col items-center rounded-xl border border-border bg-card p-4 text-center text-foreground">
                <div className="flex items-center gap-2 text-sm font-semibold"><QrCode className="h-4 w-4" /> Scan to join Bridgefort</div>
                <p className="mt-1 text-xs text-muted-foreground">This QR code opens your BMC referral signup link.</p>
                <img src={bmcQrUrl} alt={`QR code for BMC referral ${bmcReferralCode}`} className="mt-3 h-[190px] w-[190px] max-w-full object-contain" loading="lazy" />
                <p className="mt-2 break-all font-mono text-xs font-semibold">{bmcReferralCode}</p>
                <Button type="button" size="sm" variant="outline" className="mt-3 w-full" onClick={() => void copyBmcReferralLink()}>
                  <Copy className="mr-2 h-4 w-4" /> Copy link
                </Button>
              </div>
            </div>
          ) : (
            <p className="mt-4 rounded-lg bg-muted/40 p-3 text-sm text-muted-foreground">
              {loading ? 'Loading your BMC referral identity…' : 'Your unified BMC referral link is not available yet. Refresh after your BMC identity referral code has been provisioned.'}
            </p>
          )}

          {applications.some((application) => application.division === 'homes' && application.application_status === 'legacy_existing') && profile?.is_pbo && referralCode && (
            <div className="mt-5 rounded-xl border border-dashed border-border p-4">
              <p className="text-sm font-semibold text-foreground">Existing BH-Realtors referral code</p>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">This is your separate historical BH-Realtors referral identity. It is not part of the new unified BMC code and remains valid for referrals already using that code.</p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <code className="min-w-0 flex-1 break-all rounded-lg bg-muted/50 p-2 text-sm text-foreground">{referralCode}</code>
                <Button type="button" size="sm" variant="outline" onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(`${window.location.origin}/bridgefort-realtors-login?ref=${encodeURIComponent(referralCode)}`);
                    toast({ title: 'Existing BH-Realtors link copied' });
                  } catch {
                    toast({ title: 'Unable to copy existing referral link', description: 'Please copy it manually.', variant: 'destructive' });
                  }
                }}><Copy className="mr-2 h-4 w-4" /> Copy existing referral link</Button>
              </div>
            </div>
          )}
        </section>

        <section id="bmc-network" className="scroll-mt-24 space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-semibold text-foreground">BMC Network</h2><p className="mt-1 text-sm text-muted-foreground">View your network structure and return to the BMC overview at any time.</p></div><Link to="/bmc"><Button variant="outline">BMC Network Overview</Button></Link></div>
          <BMCNetworkTree />
        </section>

        <BMCEngagementCenter />

        <section className="grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <h2 className="text-lg font-semibold text-foreground">Sales Commission</h2>
            <p className="mt-1 text-sm text-muted-foreground">Direct customer sales commissions from approved Homes, Travels and Agrovest referrals.</p>
            <p className="mt-3 text-2xl font-bold text-foreground">{commissionRows.filter((row) => row.status !== 'reversed').reduce((sum, row) => sum + Number(row.commission_amount || 0), 0).toLocaleString('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 2 })}</p>
            <p className="mt-1 text-xs text-muted-foreground">{commissionRows.length} recorded sales commission entries. Full payout details are below.</p>
          </div>
          <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <h2 className="text-lg font-semibold text-foreground">Recruitment Commission</h2>
            <p className="mt-1 text-sm text-muted-foreground">Earn 5% of the Admin-set price for each qualifying Associate, Gold or Bronze package purchased by a directly recruited BMC.</p>
            <p className="mt-3 text-2xl font-bold text-foreground">{recruitmentReferrals.toLocaleString('en-NG')} direct recruits</p>
            <p className="mt-1 text-xs text-muted-foreground">Recruitment earnings are unlimited. They remain locked while your own BMC membership is Free and become withdrawable when you upgrade to Associate or higher. Recruitment payouts are kept separate from Sales Commission.</p>
          </div>
        </section>

        <section id="bmc-commissions" className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
          <div className="flex items-center gap-3">
            <span className="rounded-xl bg-estate-blue/10 p-3 text-estate-blue"><Coins className="h-5 w-5" /></span>
            <div>
              <h2 className="text-xl font-semibold text-foreground">Sales commission history</h2>
              <p className="mt-1 text-sm text-muted-foreground">BMC Homes land sales earn 15% and house sales 5%; Agrovest and Travels earn 10% of cleared customer payments. BMC commissions are direct-only and remain on hold until central identity KYC and the relevant division are approved. Applicable WHT and approved administrative fees are deducted from commission payable.</p>
            </div>
          </div>
          {commissionRows.length === 0 ? (
            <p className="mt-4 rounded-lg bg-muted/40 p-3 text-sm text-muted-foreground">No BMC commission entries are available yet. A referral or enquiry alone does not earn commission; the qualifying customer payment must be confirmed and cleared, and central KYC plus the relevant division approval must be complete.</p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead><tr className="border-b border-border text-left text-xs uppercase text-muted-foreground"><th className="p-3">Division</th><th className="p-3">Customer payment</th><th className="p-3">Rate</th><th className="p-3">Gross commission</th><th className="p-3">Payout breakdown</th><th className="p-3">Payment reference</th><th className="p-3">Status</th><th className="p-3">Date</th></tr></thead>
                <tbody>
                  {commissionRows.map((commission) => (
                    <tr key={commission.commission_id} className="border-b border-border/60">
                      <td className="p-3 font-medium text-foreground">{divisionDetails[commission.division].title}</td>
                      <td className="p-3 text-foreground">{Number(commission.gross_customer_payment).toLocaleString('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 2 })}</td>
                      <td className="p-3 text-foreground">{commission.commission_rate}%</td>
                      <td className="p-3 font-semibold text-foreground">{Number(commission.commission_amount).toLocaleString('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 2 })}</td>
                      <td className="p-3 text-xs text-muted-foreground">
                        {commission.status === 'paid' && commission.net_payable_amount !== null ? (
                          <div className="space-y-1">
                            <p>WHT: {Number(commission.withholding_tax_amount || 0).toLocaleString('en-NG', { style: 'currency', currency: 'NGN' })}</p>
                            <p>Admin fee: {Number(commission.administrative_fee_amount || 0).toLocaleString('en-NG', { style: 'currency', currency: 'NGN' })}</p>
                            <p className="font-semibold text-foreground">Net payable: {Number(commission.net_payable_amount).toLocaleString('en-NG', { style: 'currency', currency: 'NGN' })}</p>
                            {commission.deduction_note && <p>Disclosure: {commission.deduction_note}</p>}
                            {commission.admin_fee_approval_reference && <p>Fee approval: {commission.admin_fee_approval_reference}</p>}
                          </div>
                        ) : commission.status === 'paid' ? 'Historical payout; breakdown not captured' : 'Net payable amount will be recorded when payout is prepared.'}
                      </td>
                      <td className="p-3 font-mono text-xs text-muted-foreground">{commission.payment_reference || '—'}</td>
                      <td className="p-3"><Badge variant="outline">{commission.status === 'held' ? 'On hold · division approval pending' : commission.status === 'earned' ? 'Earned · awaiting payout' : commission.status === 'paid' ? 'Paid' : 'Reversed'}</Badge></td>
                      <td className="p-3 text-muted-foreground">{new Date(commission.created_at).toLocaleDateString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section id="bmc-bonus-points" className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><h2 className="text-xl font-semibold text-foreground">BMC Bonus Points</h2><p className="mt-1 text-sm text-muted-foreground">Share approved Bridgefort marketing materials. Each verified public share earns 1 point worth ₦0.25 (4 points = ₦1).</p></div>
            <div className="rounded-xl border border-border bg-muted/30 px-4 py-3 text-right">
              <p className="text-xs text-muted-foreground">Available points</p>
              <p className="text-2xl font-bold text-foreground">{bonusSummary.points_balance.toLocaleString('en-NG')}</p>
              <p className="text-xs font-semibold text-primary">{bonusSummary.naira_value.toLocaleString('en-NG', { style: 'currency', currency: 'NGN', minimumFractionDigits: 2 })}</p>
            </div>
          </div>
          {shareProducts.length > 0 ? (
            <div className="grid gap-3 md:grid-cols-[1fr_180px]">
              <div className="space-y-2">
                <label className="block text-sm font-medium text-foreground" htmlFor="bmc-share-product">Approved marketing material</label>
                <select id="bmc-share-product" value={shareProductId} onChange={(event) => setShareProductId(event.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground">
                  <option value="">Choose a material to share</option>
                  {shareProducts.map((product) => <option key={product.product_id} value={product.product_id}>{product.division.toUpperCase()} · {product.title}</option>)}
                </select>
                {shareProductId && (() => {
                  const product = shareProducts.find((item) => item.product_id === shareProductId);
                  if (!product) return null;
                  return <div className="rounded-lg border border-border bg-muted/20 p-3">
                    <p className="font-semibold text-foreground">{product.title}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{product.description || 'Approved Bridgefort marketing material.'}</p>
                    {product.destination_url && <a href={product.destination_url.startsWith('http') ? product.destination_url : window.location.origin + product.destination_url} target="_blank" rel="noreferrer" className="mt-2 inline-flex text-sm text-primary underline">Open campaign material</a>}
                  </div>;
                })()}
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-foreground" htmlFor="bmc-share-platform">Platform</label>
                <select id="bmc-share-platform" value={sharePlatform} onChange={(event) => setSharePlatform(event.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground">
                  {['facebook','instagram','tiktok','x','linkedin','whatsapp','youtube'].map((platform) => <option key={platform} value={platform}>{platform.charAt(0).toUpperCase()+platform.slice(1)}</option>)}
                </select>
                <label className="block text-sm font-medium text-foreground" htmlFor="bmc-share-post-url">Public post URL</label>
                <input id="bmc-share-post-url" value={sharePostUrl} onChange={(event) => setSharePostUrl(event.target.value)} placeholder="https://..." maxLength={1000} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground" />
                <Button type="button" className="w-full" onClick={() => void submitMarketingShare()} disabled={submittingShare || !shareProductId || !sharePostUrl.trim()}>{submittingShare ? 'Submitting…' : 'Submit share for verification'}</Button>
              </div>
            </div>
          ) : <p className="rounded-lg bg-muted/40 p-3 text-sm text-muted-foreground">No approved marketing materials are currently available for your approved BMC divisions.</p>}
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg bg-muted/30 p-3"><p className="text-xs text-muted-foreground">Verified shares</p><p className="text-xl font-bold text-foreground">{bonusSummary.approved_shares}</p></div>
            <div className="rounded-lg bg-muted/30 p-3"><p className="text-xs text-muted-foreground">Awaiting review</p><p className="text-xl font-bold text-foreground">{bonusSummary.pending_shares}</p></div>
            <div className="rounded-lg bg-muted/30 p-3"><p className="text-xs text-muted-foreground">Point conversion</p><p className="text-xl font-bold text-foreground">4 = ₦1.00</p></div>
          </div>
          {shareSubmissions.length > 0 && <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full min-w-[620px] text-sm">
              <thead className="bg-muted/50 text-xs uppercase text-muted-foreground"><tr><th className="p-3 text-left">Material</th><th className="p-3 text-left">Platform</th><th className="p-3 text-left">Post</th><th className="p-3 text-left">Status</th><th className="p-3 text-left">Submitted</th></tr></thead>
              <tbody>{shareSubmissions.map((share) => <tr key={share.submission_id} className="border-t border-border">
                <td className="p-3 text-foreground">{share.product_title}</td><td className="p-3 capitalize text-foreground">{share.platform}</td>
                <td className="p-3"><a href={share.post_url} target="_blank" rel="noreferrer" className="text-primary underline">View post</a></td>
                <td className="p-3"><Badge variant="outline">{share.status.replace('_',' ')}</Badge>{share.review_note && <p className="mt-1 text-xs text-muted-foreground">{share.review_note}</p>}</td>
                <td className="p-3 text-muted-foreground">{new Date(share.created_at).toLocaleDateString()}</td>
              </tr>)}</tbody>
            </table>
          </div>}
        </section>

        {!unavailable && availableDivisions.length > 0 && (Boolean(profile?.is_pbo) || applications.length > 0) && (
          <section className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
            <h2 className="text-xl font-semibold text-foreground">Apply for additional divisions</h2>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">Your existing BMC identity can request access to other Bridgefort businesses. Every selected division is reviewed independently. Your current approval and referral history will not be changed.</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              {availableDivisions.map((division) => {
                const details = divisionDetails[division];
                return (
                  <label key={division} className="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-3">
                    <input type="checkbox" checked={selectedAdditionalDivisions.includes(division)} onChange={(event) => setSelectedAdditionalDivisions((current) => event.target.checked ? [...current, division] : current.filter((item) => item !== division))} className="mt-1 h-4 w-4 rounded border-gray-300 text-estate-blue focus:ring-estate-blue" />
                    <span className="min-w-0">
                      <span className="flex items-center gap-2 text-sm font-semibold text-foreground">{details.icon}{details.title}</span>
                      <span className="mt-1 block text-xs text-muted-foreground">{details.description}</span>
                    </span>
                  </label>
                );
              })}
            </div>
            <div className="mt-5 space-y-3 border-t border-border pt-4">
              <label className="flex items-start gap-3 text-sm text-foreground">
                <input type="checkbox" checked={agreedToBmcTerms} onChange={(event) => setAgreedToBmcTerms(event.target.checked)} className="mt-1 h-4 w-4 rounded border-gray-300 text-estate-blue focus:ring-estate-blue" />
                <span>I have read and agree to the separate <Link to="/bmc-partner-agreement" target="_blank" className="font-semibold text-estate-blue hover:underline">BMC Partner Agreement</Link>.</span>
              </label>
              <label className="flex items-start gap-3 text-sm text-foreground">
                <input type="checkbox" checked={acknowledgedBmcPrivacy} onChange={(event) => setAcknowledgedBmcPrivacy(event.target.checked)} className="mt-1 h-4 w-4 rounded border-gray-300 text-estate-blue focus:ring-estate-blue" />
                <span>I acknowledge that I have read the separate <Link to="/bmc-privacy-notice" target="_blank" className="font-semibold text-estate-blue hover:underline">BMC Privacy Notice</Link>.</span>
              </label>
              <label className="flex items-start gap-3 text-sm text-muted-foreground">
                <input type="checkbox" checked={marketingConsent} onChange={(event) => setMarketingConsent(event.target.checked)} className="mt-1 h-4 w-4 rounded border-gray-300 text-estate-blue focus:ring-estate-blue" />
                <span>I would like to receive optional Bridgefort marketing communications. This choice is not required for partner applications.</span>
              </label>
              <Button onClick={() => void submitAdditionalApplications()} disabled={submittingApplications || selectedAdditionalDivisions.length === 0 || !agreedToBmcTerms || !acknowledgedBmcPrivacy}>
                {submittingApplications ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} Submit division application(s)
              </Button>
            </div>
          </section>
        )}

        {profile?.is_pbo && (
          <section id="existing-bh-membership" className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <div className="mb-4">
              <h2 className="text-xl font-semibold text-foreground">BH-Realtors membership and sales history</h2>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">Your existing BH-Realtors membership, package, downline, sales, wallet, commission history and withdrawal workflow are retained here. These historical records remain separate from BMC division applications and BMC commission eligibility.</p>
            </div>
            <div className="rounded-xl border border-border">
              <div className="px-4 py-3 text-sm font-semibold text-estate-blue">Membership, sales, wallet and network workspace</div>
              <div className="border-t border-border p-2 sm:p-4">
                <BHRealtors embedded />
              </div>
            </div>
          </section>
        )}

        <section className="flex flex-wrap gap-3">
          {profile?.is_pbo && <a href="#existing-bh-membership" className="inline-flex items-center rounded-md border px-4 py-2 text-sm font-medium hover:bg-muted">Existing BH-Realtors membership</a>}
          <Link to="/bmc"><Button variant="outline">BMC Network Overview</Button></Link>
          <Link to="/bmc-partner-agreement"><Button variant="outline">BMC Partner Agreement</Button></Link>
          <Link to="/bmc-privacy-notice"><Button variant="outline">BMC Privacy Notice</Button></Link>
        </section>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}