import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { useAuth } from '@/contexts/auth';
import { supabase } from '@/integrations/supabase/client';
import { toast } from '@/hooks/use-toast';
import { notifyProfileUpdated } from '@/lib/profileEvents';
import { ChevronLeft, ChevronRight, Check, Loader2, Save, ShieldCheck, Search, UserCheck, UserX, Lock } from 'lucide-react';
import KYCUploadField from './KYCUploadField';

const allSteps = [
  { key: 'personal', label: 'Personal', description: 'Your basic information' },
  { key: 'identity', label: 'Identity', description: 'Identification & KYC' },
  { key: 'employment', label: 'Employment', description: 'Work & organisation' },
  { key: 'financial', label: 'Financial', description: 'Income & banking' },
  { key: 'aml', label: 'AML / CFT', description: 'Compliance information' },
  { key: 'referrer', label: 'BH-Realtor', description: 'Legacy Realtor referral' },
  { key: 'bmc-referral', label: 'BMC Referral', description: 'Business partner attribution' },
  { key: 'review', label: 'Review', description: 'Confirm & submit' },
] as const;

type StepKey = typeof allSteps[number]['key'];
type FormState = Record<string, any>;

const initialForm: FormState = {
  firstName: '', lastName: '', dateOfBirth: '', gender: '', maritalStatus: '', spouseName: '', spousePhone: '', spouseEmail: '', spouseAddress: '', isJointPurchase: false, jointPurchaserName: '', jointPurchaserPhone: '', jointPurchaserEmail: '', jointPurchaserRelationship: '', nationality: '', languagesSpoken: [], phoneNumber: '', stateOfOrigin: '', localGovernment: '', address: '', currentResidence: '',
  occupation: '', employerName: '', employerAddress: '', employmentStatus: '', employerCountry: '', employmentRole: '', natureOfBusiness: '',
  isOrganization: false, companyName: '', companyAddress: '', companyRegistrationNumber: '', incorporationCountry: '', incorporationDate: '', natureOfCorporateBusiness: '', salesStatus: '',
  nextOfKinName: '', nextOfKinRelationship: '', nextOfKinAddress: '', nextOfKinPhone: '', nextOfKinEmail: '',
  sourceOfIncome: '', annualIncome: '', tinNumber: '', ninNumber: '', bankName: '', accountNumber: '', accountName: '', isForeigner: false, residencePermit: '', visaStatus: '',
  isPoliticallyExposed: false, politicalExposureDetails: '', hasFinancialCrimesHistory: false, financialCrimesDetails: '', referrerCode: '', referrerName: '', referrerPhone: '', referrerEmail: '', bmcReferralCode: '',
  idType: '', idNumber: '', idCountryOfIssue: '', idDateOfIssue: '', idExpiry: '', idIssuingAuthority: '',
};

const PROFILE_DRAFT_TTL_MS = 4 * 60 * 60 * 1000;

const isMissingHouseholdDetailsTable = (error: any) =>
  error?.code === 'PGRST205' || error?.code === '42P01' ||
  /profile_household_details.*(not found|does not exist)/i.test(String(error?.message || ''));

type ProfileDraft = {
  savedAt: number;
  form: FormState;
  kycDocs: Record<string, { url: string; name: string; type: string }>;
  activeStep: StepKey;
  termsAccepted: boolean;
};

const profileDraftKey = (userId: string) => `bridgefort:profile-draft:v1:${userId}`;

function readProfileDraft(userId: string): ProfileDraft | null {
  try {
    const raw = window.sessionStorage.getItem(profileDraftKey(userId));
    if (!raw) return null;
    const draft = JSON.parse(raw) as ProfileDraft;
    if (!draft.savedAt || Date.now() - draft.savedAt > PROFILE_DRAFT_TTL_MS) {
      window.sessionStorage.removeItem(profileDraftKey(userId));
      return null;
    }
    return draft;
  } catch {
    return null;
  }
}

const incomeValue = (value: string) => ({ 'Below ₦1M': 500000, '₦1M - ₦5M': 3000000, '₦6M - ₦20M': 13000000, 'Above ₦20M': 25000000 }[value] ?? null);

const NewProfileForm = () => {
  const { user, profile, loading: authLoading } = useAuth();
  // Keep the last authenticated identity while the auth provider is briefly
  // hydrating a resumed mobile session. This prevents the KYC form from
  // switching to its loading state and unmounting the native file input.
  const lastAuthenticatedUserRef = useRef(user ?? null);
  if (user) lastAuthenticatedUserRef.current = user;
  const stableUser = user ?? (authLoading ? lastAuthenticatedUserRef.current : null);
  const userId = stableUser?.id ?? null;
  const [isBmcPartner, setIsBmcPartner] = useState(Boolean(profile?.is_pbo));
  // New BMC accounts are not BH-Realtors (is_pbo) accounts. Detect their
  // central partner identity from the division registry instead.
  useEffect(() => {
    if (profile?.is_pbo) { setIsBmcPartner(true); return; }
    if (!userId) { setIsBmcPartner(false); return; }
    let active = true;
    void (supabase as any).from('bmc_partner_divisions').select('id').eq('user_id', userId).limit(1).maybeSingle()
      .then(({ data, error }) => { if (active) setIsBmcPartner(!error && Boolean(data)); });
    return () => { active = false; };
  }, [userId, profile?.is_pbo]);
  // BMC identity verification is managed centrally in the BMC Partner Hub.
  // Keep the client KYC flow, but do not expose it to any BMC account.
  const steps = isBmcPartner ? allSteps.filter(step => step.key !== 'identity' && step.key !== 'referrer') : allSteps;
  const [form, setForm] = useState<FormState>(initialForm);
  const [kycDocs, setKycDocs] = useState<Record<string, { url: string; name: string; type: string }>>({});
  const [activeStep, setActiveStep] = useState<StepKey>('personal');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedStep, setSavedStep] = useState<StepKey | null>(null);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [referralLookupLoading, setReferralLookupLoading] = useState(false);
  const [referralLookup, setReferralLookup] = useState<{ realtor_id: string; first_name: string; last_initial: string; package: string; code: string } | null>(null);
  const [existingReferralId, setExistingReferralId] = useState<string | null>(null);
  const [referralCodeLocked, setReferralCodeLocked] = useState(false);
  const [bmcReferralCodeLocked, setBmcReferralCodeLocked] = useState(false);
  const formRef = useRef<FormState>(initialForm);
  formRef.current = form;
  const kycDocsRef = useRef(kycDocs);
  kycDocsRef.current = kycDocs;
  const index = steps.findIndex(s => s.key === activeStep);
  const isLast = index === steps.length - 1;
  const progress = Math.round(((index + 1) / steps.length) * 100);
  const persistDraft = useCallback((nextForm: FormState, nextKycDocs: Record<string, { url: string; name: string; type: string }>) => {
    if (!userId) return;
    try {
      window.sessionStorage.setItem(profileDraftKey(userId), JSON.stringify({
        savedAt: Date.now(),
        form: nextForm,
        kycDocs: nextKycDocs,
        activeStep,
        termsAccepted,
      } satisfies ProfileDraft));
    } catch (error) {
      console.warn('Unable to preserve profile draft in this browser session.', error);
    }
  }, [userId, activeStep, termsAccepted]);

  const saveKycDocument = useCallback((docKey: string, url: string, name: string, type: string) => {
    const next = { ...kycDocsRef.current, [docKey]: { url, name, type } };
    kycDocsRef.current = next;
    setKycDocs(next);
    persistDraft(formRef.current, next);
  }, [persistDraft]);

  const update = useCallback((field: string, value: any) => {
    const next = { ...formRef.current, [field]: value };
    formRef.current = next;
    setForm(next);
    persistDraft(next, kycDocsRef.current);
  }, [persistDraft]);

  useEffect(() => {
    const load = async () => {
      if (!userId) { setLoading(false); return; }
      setLoading(true);
      try {
        const draft = readProfileDraft(userId);
        const metadataReferralCode = String(stableUser?.user_metadata?.referred_by_code || '').trim().toUpperCase();
        const metadataBmcReferralCode = String(stableUser?.user_metadata?.bmc_referral_code || '').trim().toUpperCase();
        if (metadataBmcReferralCode) { setBmcReferralCodeLocked(true); setForm(prev => ({ ...prev, bmcReferralCode: metadataBmcReferralCode })); }
        if (metadataReferralCode) {
          setReferralCodeLocked(stableUser?.user_metadata?.referral_link === true);
          setForm(prev => ({ ...prev, referrerCode: metadataReferralCode }));
        }
        // Restore the current tab draft immediately, even if the database
        // request below fails while the device is coming back from file storage.
        if (draft) {
          setForm(prev => ({ ...prev, ...draft.form, ...(stableUser?.user_metadata?.referral_link === true && metadataReferralCode ? { referrerCode: metadataReferralCode } : {}) }));
          setKycDocs(draft.kycDocs || {});
          setTermsAccepted(draft.termsAccepted);
          setActiveStep(isBmcPartner && (draft.activeStep === 'identity' || draft.activeStep === 'referrer') ? 'personal' : draft.activeStep || 'personal');
        }
        const { data: householdDetails, error: householdError } = await (supabase as any).from('profile_household_details').select('*').eq('user_id', userId).maybeSingle();
        if (householdError && !isMissingHouseholdDetailsTable(householdError)) throw householdError;
        if (householdError) console.warn('Private household-details migration is pending; profile data will still load.', householdError);
        const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle();
        if (error) throw error;
        if (data) {
          const signupReferralCode = String(stableUser?.user_metadata?.referred_by_code || '').trim().toUpperCase();
          const savedReferralCode = String(data.referred_by_code || signupReferralCode || '').trim().toUpperCase();
          setExistingReferralId(data.referred_by_id || null);
          setReferralCodeLocked(Boolean((data.referred_by_id && data.referred_by_code) || (stableUser?.user_metadata?.referral_link === true && signupReferralCode)));
          const savedBmcReferralCode = String(data.bmc_referred_by_code || metadataBmcReferralCode || '').trim().toUpperCase();
          setBmcReferralCodeLocked(Boolean(savedBmcReferralCode));
          if (savedReferralCode) {
            setForm(prev => ({ ...prev, referrerCode: savedReferralCode }));
          }
          // A browser file picker can suspend/recreate the page. A locally saved draft
          // is newer than the last database save, so never overwrite it with stale DB data.
          if (draft) return;
          const banking = (data.banking_details || '').split(' - ');
          setForm(prev => ({ ...prev,
            firstName: data.first_name || '', lastName: data.last_name || '', dateOfBirth: data.date_of_birth || '', gender: data.gender || '', maritalStatus: data.marital_status || '', spouseName: householdDetails?.spouse_name || '', spousePhone: householdDetails?.spouse_phone || '', spouseEmail: householdDetails?.spouse_email || '', spouseAddress: householdDetails?.spouse_address || '', isJointPurchase: !!householdDetails?.is_joint_purchase, jointPurchaserName: householdDetails?.joint_purchaser_name || '', jointPurchaserPhone: householdDetails?.joint_purchaser_phone || '', jointPurchaserEmail: householdDetails?.joint_purchaser_email || '', jointPurchaserRelationship: householdDetails?.joint_purchaser_relationship || '', bmcReferralCode: data.bmc_referred_by_code || metadataBmcReferralCode || '', nationality: data.nationality || '', languagesSpoken: data.languages_spoken || [], phoneNumber: data.phone_number || '', stateOfOrigin: data.state_of_origin || '', localGovernment: data.local_government || '', address: data.address || '', currentResidence: data.current_residence || '',
            occupation: data.occupation || '', employerName: data.employer_name || '', employerAddress: data.employer_address || '', employmentStatus: data.employment_status || '', employerCountry: data.employer_country || '', employmentRole: data.employment_role || '', natureOfBusiness: data.nature_of_business || '', isOrganization: !!data.is_organization, companyName: data.company_name || '', companyAddress: data.company_address || '', companyRegistrationNumber: data.company_registration_number || '', incorporationCountry: data.incorporation_country || '', incorporationDate: data.incorporation_date || '', natureOfCorporateBusiness: data.nature_of_corporate_business || '', salesStatus: data.sales_status || '',
            nextOfKinName: data.next_of_kin_name || '', nextOfKinRelationship: data.next_of_kin_relationship || '', nextOfKinAddress: data.next_of_kin_address || '', nextOfKinPhone: data.next_of_kin_phone || '', nextOfKinEmail: data.next_of_kin_email || '', sourceOfIncome: data.source_of_income || '', bankName: banking[0] || '', accountNumber: banking[1] || '', accountName: banking.slice(2).join(' - ') || '', isForeigner: !!data.is_foreigner, residencePermit: data.residence_permit || '', visaStatus: data.visa_status || '', isPoliticallyExposed: !!data.is_politically_exposed, politicalExposureDetails: data.political_exposure_details || '', hasFinancialCrimesHistory: !!data.has_financial_crimes_history, financialCrimesDetails: data.financial_crimes_details || '', referrerCode: data.referred_by_code || '', referrerName: data.referrer_name || '', referrerPhone: data.referrer_phone || '', referrerEmail: data.referrer_email || '', idType: data.id_type || '', idNumber: data.id_number || '', idCountryOfIssue: data.id_country_of_issue || '', idDateOfIssue: data.id_date_of_issue || '', idExpiry: data.id_expiry || '', idIssuingAuthority: data.id_issuing_authority || '', annualIncome: data.monthly_income ? (data.monthly_income <= 500000 ? 'Below ₦1M' : data.monthly_income <= 5000000 ? '₦1M - ₦5M' : data.monthly_income <= 20000000 ? '₦6M - ₦20M' : 'Above ₦20M') : '',
          }));
          setKycDocs((data.kyc_docs as any) || {}); setTermsAccepted(!!data.terms_accepted);
        }
      } catch (error) { console.error('Profile load error:', error); toast({ title: 'Could not load profile', description: 'Your saved browser draft is still available. Please retry the database load.', variant: 'destructive' }); }
      finally { setLoading(false); }
    };
    load();
  }, [userId, stableUser?.user_metadata?.referred_by_code, isBmcPartner]);

  // Flush the latest values before a mobile browser backgrounds or restores
  // this page around the native Android/iOS document picker.
  useEffect(() => {
    if (!userId || loading) return;
    const saveBeforePageSuspend = () => {
      try {
        window.sessionStorage.setItem(profileDraftKey(userId), JSON.stringify({
          savedAt: Date.now(),
          form: formRef.current,
          kycDocs: kycDocsRef.current,
          activeStep,
          termsAccepted,
        } satisfies ProfileDraft));
      } catch (error) {
        console.warn('Unable to preserve profile draft before page suspension.', error);
      }
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') saveBeforePageSuspend();
    };
    window.addEventListener('pagehide', saveBeforePageSuspend);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', saveBeforePageSuspend);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [userId, loading, activeStep, termsAccepted]);

  // Preserve an in-progress profile if a mobile browser reloads after the
  // device file picker backgrounds or reclaims the page. Drafts stay in this
  // tab's session storage, are user-scoped, and expire after four hours.
  useEffect(() => {
    if (!userId || loading) return;
    try {
      const draft: ProfileDraft = {
        savedAt: Date.now(),
        form,
        kycDocs,
        activeStep,
        termsAccepted,
      };
      window.sessionStorage.setItem(profileDraftKey(userId), JSON.stringify(draft));
    } catch (error) {
      console.warn('Unable to preserve profile draft in this browser session.', error);
    }
  }, [userId, loading, form, kycDocs, activeStep, termsAccepted]);

  const payload = useMemo(() => ({
    id: userId || '', ...(isBmcPartner ? {} : { referred_by_id: referralLookup?.realtor_id || null, referred_by_code: form.referrerCode ? String(form.referrerCode).trim().toUpperCase() : null }), first_name: form.firstName || null, last_name: form.lastName || null, date_of_birth: form.dateOfBirth || null, gender: form.gender || null, marital_status: form.maritalStatus || null,  nationality: form.nationality || null, languages_spoken: form.languagesSpoken || [], phone_number: form.phoneNumber || null, state_of_origin: form.stateOfOrigin || null, local_government: form.localGovernment || null, address: form.address || null, current_residence: form.currentResidence || null,
    occupation: form.occupation || null, employer_name: form.employerName || null, employer_address: form.employerAddress || null, employment_status: form.employmentStatus || null, employer_country: form.employerCountry || null, employment_role: form.employmentRole || null, nature_of_business: form.natureOfBusiness || null, is_organization: !!form.isOrganization, company_name: form.companyName || null, company_address: form.companyAddress || null, company_registration_number: form.companyRegistrationNumber || null, incorporation_country: form.incorporationCountry || null, incorporation_date: form.incorporationDate || null, nature_of_corporate_business: form.natureOfCorporateBusiness || null, sales_status: form.salesStatus || null,
    next_of_kin_name: form.nextOfKinName || null, next_of_kin_relationship: form.nextOfKinRelationship || null, next_of_kin_address: form.nextOfKinAddress || null, next_of_kin_phone: form.nextOfKinPhone || null, next_of_kin_email: form.nextOfKinEmail || null, source_of_income: form.sourceOfIncome || null, monthly_income: incomeValue(form.annualIncome), banking_details: form.bankName ? `${form.bankName} - ${form.accountNumber} - ${form.accountName}` : null, is_foreigner: !!form.isForeigner, residence_permit: form.residencePermit || null, visa_status: form.visaStatus || null, is_politically_exposed: !!form.isPoliticallyExposed, political_exposure_details: form.politicalExposureDetails || null, has_financial_crimes_history: !!form.hasFinancialCrimesHistory, financial_crimes_details: form.financialCrimesDetails || null, referrer_name: form.referrerName || null, referrer_phone: form.referrerPhone || null, referrer_email: form.referrerEmail || null, ...(isBmcPartner ? {} : { id_type: form.idType || null, id_number: form.idNumber || null, id_country_of_issue: form.idCountryOfIssue || null, id_date_of_issue: form.idDateOfIssue || null, id_expiry: form.idExpiry || null, id_issuing_authority: form.idIssuingAuthority || null, kyc_docs: kycDocs }), terms_accepted: termsAccepted, profile_status: 'IN_PROGRESS', updated_at: new Date().toISOString(),
  }), [form, kycDocs, termsAccepted, userId, referralLookup?.realtor_id, isBmcPartner]);

  const validateStep = (step: StepKey) => {
    const required: Record<StepKey, string[]> = { personal: ['firstName', 'lastName', 'dateOfBirth', 'gender', 'phoneNumber'], identity: ['idType', 'idNumber'], employment: ['occupation'], financial: ['sourceOfIncome', 'annualIncome'], aml: [], referrer: [], 'bmc-referral': [], review: [] };
    const missing = required[step].filter(key => !String(form[key] ?? '').trim());
    if (missing.length) { toast({ title: 'Complete this section', description: 'Please provide all required fields before continuing.', variant: 'destructive' }); return false; }
    if (step === 'review' && !termsAccepted) { toast({ title: 'Terms required', description: 'Please accept the declaration before submitting your profile.', variant: 'destructive' }); return false; }
    return true;
  };

  // Resolve a typed BH Referral Code automatically so the profile form shows
  // the matching, verified Realtor without requiring a separate lookup click.
  useEffect(() => {
    const code = String(form.referrerCode || '').trim().toUpperCase();
    if (!code) {
      setReferralLookup(null);
      setReferralLookupLoading(false);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setReferralLookupLoading(true);
      try {
        const { data, error } = await supabase.rpc('lookup_bhrealtor_referral' as any, { _code: code });
        if (cancelled) return;
        if (error) throw error;
        const match = Array.isArray(data) ? data[0] : data;
        if (!match) {
          setReferralLookup(null);
          return;
        }
        if (String(match.realtor_id) === userId) {
          setReferralLookup(null);
          toast({ title: 'Self-referral is not allowed', description: 'You cannot use your own BHRealtor referral code.', variant: 'destructive' });
          return;
        }
        setReferralLookup({
          realtor_id: String(match.realtor_id),
          code,
          first_name: String(match.first_name || ''),
          last_initial: String(match.last_initial || ''),
          package: String(match.package || 'associate'),
        });
      } catch (error) {
        if (!cancelled) {
          console.warn('BH Referral Code lookup failed:', error);
          setReferralLookup(null);
        }
      } finally {
        if (!cancelled) setReferralLookupLoading(false);
      }
    }, 450);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [form.referrerCode, userId]);

  const resolveReferralBeforeSave = useCallback(async () => {
    const code = String(form.referrerCode || '').trim().toUpperCase();
    if (!code) { setReferralLookup(null); return null; }
    if (referralLookup && referralLookup.realtor_id && referralLookup.code === code) return referralLookup.realtor_id;
    setReferralLookupLoading(true);
    try {
      const { data, error } = await supabase.rpc('lookup_bhrealtor_referral' as any, { _code: code });
      if (error) throw error;
      const match = Array.isArray(data) ? data[0] : data;
      if (!match) throw new Error('That referral code does not belong to a BHRealtor.');
      if (String(match.realtor_id) === userId) throw new Error('You cannot use your own BHRealtor referral code.');
      setReferralLookup({ realtor_id: String(match.realtor_id), code, first_name: String(match.first_name || ''), last_initial: String(match.last_initial || ''), package: String(match.package || 'associate') });
      return match.realtor_id as string;
    } catch (error: any) {
      toast({ title: 'Invalid Realtor referral code', description: error?.message || 'Verify the code before saving.', variant: 'destructive' });
      return null;
    } finally {
      setReferralLookupLoading(false);
    }
  }, [form.referrerCode, referralLookup, userId]);
  // Once a referral-link code has been verified for the signed-in account,
  // persist the sponsor relationship immediately instead of waiting for the
  // user to reach or save the Referrer step.
  useEffect(() => {
    const code = String(form.referrerCode || '').trim().toUpperCase();
    if (!userId || !referralCodeLocked || !code || existingReferralId || !referralLookup || referralLookup.code !== code) return;
    let cancelled = false;
    const attachReferral = async () => {
      try {
        const { data: updatedProfile, error } = await supabase
          .from('profiles')
          .upsert(
            { id: userId, referred_by_id: referralLookup.realtor_id, referred_by_code: code },
            { onConflict: 'id' },
          )
          .select('id')
          .maybeSingle();
        if (error) throw error;
        if (!updatedProfile) throw new Error('The profile referral update was not confirmed by the database.');
        if (!cancelled) {
          setExistingReferralId(referralLookup.realtor_id);
          notifyProfileUpdated();
        }
      } catch (error) {
        if (!cancelled) {
          console.error('Automatic referral attribution failed:', error);
          toast({ title: 'Referral link saved for verification', description: 'Your account is registered. We could not finish linking the referrer automatically, so please save the Referrer section or contact support.', variant: 'destructive' });
        }
      }
    };
    void attachReferral();
    return () => { cancelled = true; };
  }, [userId, referralCodeLocked, form.referrerCode, existingReferralId, referralLookup]);

  const saveCurrentStep = async () => {
    if (!userId || saving || !validateStep(activeStep)) return;
    setSaving(true); setSavedStep(null);
    try {
      const referralId = isBmcPartner ? existingReferralId : referralCodeLocked && existingReferralId ? existingReferralId : form.referrerCode ? await resolveReferralBeforeSave() : (activeStep === 'referrer' ? null : existingReferralId || referralLookup?.realtor_id || null);
      if (!isBmcPartner && form.referrerCode && !referralId) { setSaving(false); return; }
      const { error } = await supabase.from('profiles').upsert({ ...payload, id: userId, ...(isBmcPartner ? {} : { referred_by_id: referralId, referred_by_code: form.referrerCode ? String(form.referrerCode).trim().toUpperCase() : null }) }, { onConflict: 'id' });
      if (error) throw error;
      const { error: householdSaveError } = await (supabase as any).from('profile_household_details').upsert({ user_id: userId, spouse_name: form.spouseName || null, spouse_phone: form.spousePhone || null, spouse_email: form.spouseEmail || null, spouse_address: form.spouseAddress || null, is_joint_purchase: !!form.isJointPurchase, joint_purchaser_name: form.isJointPurchase ? (form.jointPurchaserName || null) : null, joint_purchaser_phone: form.isJointPurchase ? (form.jointPurchaserPhone || null) : null, joint_purchaser_email: form.isJointPurchase ? (form.jointPurchaserEmail || null) : null, joint_purchaser_relationship: form.isJointPurchase ? (form.jointPurchaserRelationship || null) : null, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
      if (householdSaveError && !isMissingHouseholdDetailsTable(householdSaveError)) throw householdSaveError;
      if (householdSaveError) toast({ title: 'Profile saved; household details pending', description: 'Your main profile was saved. Spouse and joint-purchaser details will be saved once the privacy database update is applied.', variant: 'destructive' });
      if (form.referrerCode) setExistingReferralId(referralId); else if (activeStep === 'referrer') setExistingReferralId(null);
      setSavedStep(activeStep); notifyProfileUpdated(); toast({ title: 'Saved successfully', description: `${steps[index].label} information has been saved.` });
      if (!isLast) setActiveStep(steps[index + 1].key);
    } catch (error: any) { console.error('Profile save error:', error); toast({ title: 'Save failed', description: error?.message || 'Your information was not saved. Please try again.', variant: 'destructive' }); }
    finally { setSaving(false); }
  };

  const submitProfile = async () => {
    if (!termsAccepted || !userId || saving || !validateStep('review')) return;
    setSaving(true);
    try { const bmcCode = String(form.bmcReferralCode || stableUser?.user_metadata?.bmc_referral_code || '').trim().toUpperCase(); if (bmcCode) { const { error: bmcReferralError } = await supabase.rpc('attach_my_bmc_referral_code' as never, { _code: bmcCode } as never); if (bmcReferralError) throw bmcReferralError; } const referralId = isBmcPartner ? existingReferralId : referralCodeLocked && existingReferralId ? existingReferralId : form.referrerCode ? await resolveReferralBeforeSave() : existingReferralId || referralLookup?.realtor_id || null; if (!isBmcPartner && form.referrerCode && !referralId) { setSaving(false); return; } const { error } = await supabase.from('profiles').upsert({ ...payload, id: userId, ...(isBmcPartner ? {} : { referred_by_id: referralId, referred_by_code: form.referrerCode ? String(form.referrerCode).trim().toUpperCase() : null }), profile_status: 'IN_PROGRESS', terms_accepted: true }, { onConflict: 'id' }); if (error) throw error; const { error: householdSaveError } = await (supabase as any).from('profile_household_details').upsert({ user_id: userId, spouse_name: form.spouseName || null, spouse_phone: form.spousePhone || null, spouse_email: form.spouseEmail || null, spouse_address: form.spouseAddress || null, is_joint_purchase: !!form.isJointPurchase, joint_purchaser_name: form.isJointPurchase ? (form.jointPurchaserName || null) : null, joint_purchaser_phone: form.isJointPurchase ? (form.jointPurchaserPhone || null) : null, joint_purchaser_email: form.isJointPurchase ? (form.jointPurchaserEmail || null) : null, joint_purchaser_relationship: form.isJointPurchase ? (form.jointPurchaserRelationship || null) : null, updated_at: new Date().toISOString() }, { onConflict: 'user_id' }); if (householdSaveError && !isMissingHouseholdDetailsTable(householdSaveError)) throw householdSaveError; if (householdSaveError) toast({ title: 'Profile saved; household details pending', description: 'Your main profile was saved. Spouse and joint-purchaser details will be saved once the privacy database update is applied.', variant: 'destructive' }); notifyProfileUpdated(); toast({ title: 'Profile submitted', description: isBmcPartner ? 'Your BMC partner profile has been securely saved. Submit central KYC from the BMC Partner Hub.' : 'Your profile and KYC information have been securely saved.' }); window.sessionStorage.removeItem(profileDraftKey(userId)); }
    catch (error: any) { console.error('Profile submission error:', error); toast({ title: 'Submission failed', description: error?.message || 'Please try again.', variant: 'destructive' }); }
    finally { setSaving(false); }
  };

  const Field = useCallback(({ label, name, type = 'text', placeholder, required = false }: { label: string; name: string; type?: string; placeholder?: string; required?: boolean }) => <div className="space-y-2"><Label htmlFor={name}>{label}{required && <span className="text-destructive"> *</span>}</Label><Input id={name} type={type} value={formRef.current[name] || ''} placeholder={placeholder} onChange={e => update(name, e.target.value)} className="h-11" /></div>, [update]);
  const SelectField = useCallback(({ label, name, options, required = false }: { label: string; name: string; options: string[]; required?: boolean }) => <div className="space-y-2"><Label htmlFor={name}>{label}{required && <span className="text-destructive"> *</span>}</Label><select id={name} value={formRef.current[name] || ''} onChange={e => update(name, e.target.value)} className="h-11 w-full rounded-md border bg-background px-3 text-sm"><option value="">Select {label}</option>{options.map(o => <option key={o} value={o}>{o}</option>)}</select></div>, [update]);
  const TextAreaField = useCallback(({ label, name, placeholder }: { label: string; name: string; placeholder?: string }) => <div className="space-y-2 md:col-span-2"><Label htmlFor={name}>{label}</Label><Textarea id={name} value={formRef.current[name] || ''} placeholder={placeholder} onChange={e => update(name, e.target.value)} rows={3} /></div>, [update]);

  const section = () => {
    switch (activeStep) {
      case 'personal': return <div className="grid gap-5 md:grid-cols-2"><Field label="First name" name="firstName" required /><Field label="Last name" name="lastName" required /><Field label="Date of birth" name="dateOfBirth" type="date" required /><SelectField label="Gender" name="gender" options={['Male', 'Female', 'Other']} required /><SelectField label="Marital status" name="maritalStatus" options={['Single', 'Married', 'Divorced', 'Widowed']} /><Field label="Spouse name" name="spouseName" /><Field label="Spouse phone" name="spousePhone" type="tel" /><Field label="Spouse email" name="spouseEmail" type="email" /><TextAreaField label="Spouse address" name="spouseAddress" /><div className="md:col-span-2 space-y-4 rounded-xl border p-4"><div className="flex items-center gap-3"><Checkbox checked={!!form.isJointPurchase} onCheckedChange={v => update('isJointPurchase', !!v)} /><Label>This purchase / subscription will be jointly owned</Label></div>{form.isJointPurchase && <div className="grid gap-4 md:grid-cols-2"><Field label="Joint purchaser full name" name="jointPurchaserName" required /><Field label="Joint purchaser phone" name="jointPurchaserPhone" type="tel" required /><Field label="Joint purchaser email" name="jointPurchaserEmail" type="email" /><Field label="Relationship to primary purchaser" name="jointPurchaserRelationship" required /></div>}</div><Field label="Nationality" name="nationality" /><Field label="Phone number" name="phoneNumber" required /><Field label="State of origin" name="stateOfOrigin" /><Field label="Local government" name="localGovernment" /><TextAreaField label="Residential address" name="address" /><TextAreaField label="Current residence" name="currentResidence" /></div>;
      case 'identity': return <div className="grid gap-5 md:grid-cols-2"><SelectField label="ID type" name="idType" options={['International Passport', 'National ID Card', 'NIN Slip', "Voter's Card", "Driver's Licence", 'Work Permit', 'Resident Permit', 'Others']} required /><Field label="ID number" name="idNumber" required /><Field label="Country of issue" name="idCountryOfIssue" /><Field label="Date of issue" name="idDateOfIssue" type="date" /><Field label="Expiry date" name="idExpiry" type="date" /><Field label="Issuing authority" name="idIssuingAuthority" /><div className="md:col-span-2 grid gap-4 md:grid-cols-2"><KYCUploadField label="Passport photograph" bucket="kyc-documents" userId={userId || ''} docKey="passport_photo" existingUrl={kycDocs.passport_photo?.url} existingName={kycDocs.passport_photo?.name} existingType={kycDocs.passport_photo?.type} onUploaded={(url, name, type) => saveKycDocument('passport_photo', url, name, type)} /><KYCUploadField label="Identification document" bucket="kyc-documents" userId={userId || ''} docKey="identity_document" existingUrl={kycDocs.identity_document?.url} existingName={kycDocs.identity_document?.name} existingType={kycDocs.identity_document?.type} onUploaded={(url, name, type) => saveKycDocument('identity_document', url, name, type)} /></div></div>;
      case 'employment': return <div className="grid gap-5 md:grid-cols-2"><Field label="Occupation" name="occupation" required /><SelectField label="Employment status" name="employmentStatus" options={['Employed', 'Self-employed', 'Business owner', 'Student', 'Retired', 'Unemployed']} /><Field label="Employer / business name" name="employerName" /><Field label="Role / position" name="employmentRole" /><Field label="Employer country" name="employerCountry" /><TextAreaField label="Employer / business address" name="employerAddress" /><TextAreaField label="Nature of business" name="natureOfBusiness" /><div className="md:col-span-2 flex items-center gap-3 rounded-lg border p-4"><Checkbox checked={!!form.isOrganization} onCheckedChange={v => update('isOrganization', !!v)} /><Label>Buying / registering as an organisation</Label></div>{form.isOrganization && <><Field label="Company name" name="companyName" /><Field label="Company registration number" name="companyRegistrationNumber" /><TextAreaField label="Company address" name="companyAddress" /><Field label="Country of incorporation" name="incorporationCountry" /><Field label="Date of incorporation" name="incorporationDate" type="date" /><TextAreaField label="Nature of corporate business" name="natureOfCorporateBusiness" /><Field label="Sales status" name="salesStatus" /></>}<div className="md:col-span-2 border-t pt-5"><h3 className="font-semibold mb-4">Next of kin</h3><div className="grid gap-5 md:grid-cols-2"><Field label="Full name" name="nextOfKinName" /><Field label="Relationship" name="nextOfKinRelationship" /><Field label="Phone" name="nextOfKinPhone" /><Field label="Email" name="nextOfKinEmail" /><TextAreaField label="Address" name="nextOfKinAddress" /></div></div></div>;
      case 'financial': return <div className="grid gap-5 md:grid-cols-2"><SelectField label="Source of income / funds" name="sourceOfIncome" options={['Salary', 'Business Income', 'Gift', 'Bank Loan', 'Other Loan', 'Inheritance', 'Investment Return', 'Others']} required /><SelectField label="Annual income range" name="annualIncome" options={['Below ₦1M', '₦1M - ₦5M', '₦6M - ₦20M', 'Above ₦20M']} required /><Field label="TIN number" name="tinNumber" /><Field label="NIN number" name="ninNumber" /><Field label="Bank name" name="bankName" /><Field label="Account number" name="accountNumber" /><Field label="Account name" name="accountName" /><div className="md:col-span-2 flex items-center gap-3 rounded-lg border p-4"><Checkbox checked={!!form.isForeigner} onCheckedChange={v => update('isForeigner', !!v)} /><Label>I am a foreign national</Label></div>{form.isForeigner && <><Field label="Residence permit" name="residencePermit" /><Field label="Visa status" name="visaStatus" /></>}</div>;
      case 'aml': return <div className="space-y-5"><div className="rounded-xl border p-5 space-y-4"><div className="flex items-center gap-3"><ShieldCheck className="h-5 w-5" /><div><h3 className="font-semibold">AML / CFT declaration</h3><p className="text-sm text-muted-foreground">Provide accurate compliance information.</p></div></div><div className="flex items-center gap-3"><Checkbox checked={!!form.isPoliticallyExposed} onCheckedChange={v => update('isPoliticallyExposed', !!v)} /><Label>I am a politically exposed person (PEP)</Label></div>{form.isPoliticallyExposed && <TextAreaField label="PEP details" name="politicalExposureDetails" placeholder="Provide relevant position, country and relationship details." />}<div className="flex items-center gap-3"><Checkbox checked={!!form.hasFinancialCrimesHistory} onCheckedChange={v => update('hasFinancialCrimesHistory', !!v)} /><Label>I have a financial crimes history</Label></div>{form.hasFinancialCrimesHistory && <TextAreaField label="Financial crimes details" name="financialCrimesDetails" />}</div></div>;
      case 'bmc-referral': return <div className="space-y-5"><div className="rounded-2xl border border-estate-blue/20 bg-estate-blue/5 p-4"><p className="font-semibold">Were you introduced to Bridgefort by a BMC partner?</p><p className="mt-1 text-sm text-muted-foreground">Enter the BMC referral code shared with you. A verified code is securely linked to your account and used to attribute eligible future purchases across Bridgefort Homes and other supported divisions. This is separate from legacy BH-Realtors referrals.</p></div><div className="space-y-2"><Label htmlFor="bmcReferralCode">BMC referral code {bmcReferralCodeLocked && <span className="ml-2 text-xs text-emerald-700">Linked and locked</span>}</Label><Input id="bmcReferralCode" value={form.bmcReferralCode || ''} onChange={e => update('bmcReferralCode', e.target.value.toUpperCase())} readOnly={bmcReferralCodeLocked} placeholder="e.g. BMC-XXXXXXXXXXXX" className="h-11 font-mono uppercase" /></div>{bmcReferralCodeLocked ? <p className="text-xs text-emerald-700 dark:text-emerald-300">Your BMC referral attribution has been retained and cannot be changed.</p> : <Button type="button" variant="outline" disabled={!String(form.bmcReferralCode || '').trim() || saving} onClick={async () => { setSaving(true); try { const { data, error } = await supabase.rpc('attach_my_bmc_referral_code' as never, { _code: String(form.bmcReferralCode).trim().toUpperCase() } as never) as unknown as { data: { status?: string; referrer_name?: string | null } | null; error: { message: string } | null }; if (error) throw error; setBmcReferralCodeLocked(true); notifyProfileUpdated(); toast({ title: 'BMC referral linked', description: `Verified and linked to ${data?.referrer_name || 'a BMC partner'}.` }); } catch (error: any) { toast({ title: 'BMC referral could not be verified', description: error?.message || 'Check the code and try again.', variant: 'destructive' }); } finally { setSaving(false); } }}>Verify and link BMC referral</Button>}</div>;
      case 'referrer': return <div className="space-y-5">
        <div className="rounded-2xl border border-estate-purple/20 bg-estate-purple/5 p-4"><div className="flex items-start gap-3"><Search className="mt-0.5 h-5 w-5 shrink-0 text-estate-purple" /><div><p className="font-semibold">Link a Bridgefort Realtor</p><p className="mt-1 text-sm text-muted-foreground">If a BHRealtor referred you, their unique code is linked to your account. Referral-link codes are locked to protect attribution; otherwise, you can enter a code and verify it.</p></div></div></div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end"><div className="flex-1 space-y-2"><Label htmlFor="referrerCode" className="flex items-center gap-2">Realtor referral code {referralCodeLocked && <><Lock className="h-3.5 w-3.5" /><span className="text-xs text-emerald-700 dark:text-emerald-300">Locked from referral link</span></>}</Label><Input id="referrerCode" value={form.referrerCode || ''} onChange={e => { update('referrerCode', e.target.value.toUpperCase()); setReferralLookup(null); }} readOnly={referralCodeLocked} aria-readonly={referralCodeLocked} placeholder="e.g. BHXXXXXXXX" className={`h-11 font-mono uppercase ${referralCodeLocked ? 'cursor-not-allowed bg-muted' : ''}`} /></div><Button type="button" variant="outline" onClick={async () => {
          const code = String(form.referrerCode || '').trim().toUpperCase();
          if (!code) { setReferralLookup(null); toast({ title: 'Enter a referral code', description: 'Type the code given to you by the Realtor.' }); return; }
          setReferralLookupLoading(true);
          const { data, error } = await supabase.rpc('lookup_bhrealtor_referral' as any, { _code: code });
          setReferralLookupLoading(false);
          if (error) { console.error('Referral lookup error:', error); toast({ title: 'Could not verify code', description: error.message, variant: 'destructive' }); return; }
          const match = Array.isArray(data) ? data[0] : data;
          if (!match) { setReferralLookup(null); toast({ title: 'Referral code not found', description: 'Check the code and try again.', variant: 'destructive' }); return; }
          setReferralLookup({ realtor_id: String(match.realtor_id), code, first_name: String(match.first_name || ''), last_initial: String(match.last_initial || ''), package: String(match.package || 'associate') }); toast({ title: 'Realtor verified', description: 'Your profile will be linked to this Realtor when you save.' });
        }} disabled={referralLookupLoading || !String(form.referrerCode || '').trim()} className="h-11 shrink-0">{referralLookupLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}{referralLookupLoading ? 'Checking…' : 'Verify code'}</Button></div>
        {referralLookupLoading && <p className="text-sm text-slate-600 dark:text-slate-300">Checking this BH Referral Code against active Realtor records…</p>}
         {referralCodeLocked && <p className="text-xs text-emerald-700 dark:text-emerald-300">This referral code was captured when you registered through a referral link and cannot be changed.</p>}{referralLookup && <div className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/20 dark:text-emerald-200"><UserCheck className="h-5 w-5 shrink-0" /><div><p className="font-semibold">{referralLookup.first_name}{referralLookup.last_initial ? ' ' + referralLookup.last_initial + '.' : ''}</p><p className="text-sm opacity-80">Verified BHRealtor • {referralLookup.package === 'classic_gold' ? 'Classic Gold' : referralLookup.package === 'gold' ? 'Gold' : 'Associate'}</p></div></div>}
        {form.referrerCode && !referralLookup && <div className="flex items-start gap-2 text-sm text-amber-700 dark:text-amber-300"><UserX className="mt-0.5 h-4 w-4 shrink-0" />Verify the code before saving this section.</div>}
        <div className="grid gap-5 md:grid-cols-2"><Field label="Referrer name" name="referrerName" /><Field label="Referrer phone" name="referrerPhone" /><Field label="Referrer email" name="referrerEmail" /></div>
      </div>;
      case 'review': return <div className="space-y-5"><div className="rounded-xl bg-muted/50 p-5"><h3 className="font-semibold mb-4">Profile summary</h3><div className="grid gap-3 md:grid-cols-2 text-sm"><p><span className="text-muted-foreground">Name:</span> {form.firstName} {form.lastName}</p><p><span className="text-muted-foreground">Phone:</span> {form.phoneNumber || '—'}</p><p><span className="text-muted-foreground">Occupation:</span> {form.occupation || '—'}</p>{!isBmcPartner && <p><span className="text-muted-foreground">ID:</span> {form.idType ? `${form.idType} • ${form.idNumber}` : '—'}</p>}<p><span className="text-muted-foreground">Income:</span> {form.annualIncome || '—'}</p><p><span className="text-muted-foreground">Source:</span> {form.sourceOfIncome || '—'}</p></div></div><div className="flex items-start gap-3 rounded-xl border p-5"><Checkbox id="terms" checked={termsAccepted} onCheckedChange={v => setTermsAccepted(!!v)} /><Label htmlFor="terms" className="leading-6">I confirm that the information supplied is accurate and complete, and I agree to Bridgefort's applicable subscription, KYC and compliance requirements.</Label></div></div>;
    }
  };

  if (loading) return <div className="max-w-5xl mx-auto p-6"><Card><CardContent className="py-16 flex items-center justify-center gap-3"><Loader2 className="h-6 w-6 animate-spin" /> Loading your profile…</CardContent></Card></div>;
  return <div className="mx-auto max-w-5xl p-4 md:p-6"><Card className="overflow-hidden shadow-sm"><CardHeader className="border-b bg-muted/20 p-5 md:p-7"><div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between"><div><CardTitle className="text-xl md:text-2xl">{isBmcPartner ? 'BMC Partner Profile' : 'Property Subscription / KYC Profile'}</CardTitle><p className="mt-1 text-sm text-muted-foreground">{isBmcPartner ? 'Manage your partner profile here. Complete your one-time central identity verification in the BMC Partner Hub.' : 'Save each section as you go. Your information is retained when you return later.'}</p></div><div className="text-right"><div className="text-2xl font-bold">{progress}%</div><div className="text-xs text-muted-foreground">Step {index + 1} of {steps.length}</div></div></div><div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-estate-blue transition-all" style={{ width: `${progress}%` }} /></div><div className="grid grid-cols-2 gap-2 pt-2 sm:grid-cols-4 lg:grid-cols-7">{steps.map((s, i) => <button key={s.key} type="button" onClick={() => i <= index ? setActiveStep(s.key) : undefined} className={`rounded-lg px-2 py-2 text-left text-xs transition ${s.key === activeStep ? 'bg-estate-blue text-white' : i < index ? 'bg-muted text-foreground' : 'text-muted-foreground'} ${i <= index ? 'cursor-pointer' : 'cursor-default'}`}><div className="font-medium">{i + 1}. {s.label}</div><div className="hidden opacity-80 sm:block">{s.description}</div></button>)}</div></CardHeader><CardContent className="p-5 md:p-7"><div className="mb-6"><h2 className="text-lg font-semibold">{steps[index].label}</h2><p className="text-sm text-muted-foreground">{steps[index].description}</p></div>{section()}<div className="mt-8 flex flex-col-reverse gap-3 border-t pt-5 sm:flex-row sm:items-center sm:justify-between"><Button type="button" variant="outline" onClick={() => index > 0 && setActiveStep(steps[index - 1].key)} disabled={index === 0 || saving} className="h-11"> <ChevronLeft className="mr-2 h-4 w-4" />Previous</Button><div className="flex flex-col gap-2 sm:flex-row">{savedStep === activeStep && <div className="flex items-center justify-center gap-2 px-3 text-sm text-emerald-600"><Check className="h-4 w-4" />Saved</div>}{!isLast ? <Button type="button" onClick={saveCurrentStep} disabled={saving} className="h-11 min-w-52 bg-estate-blue hover:bg-estate-darkBlue text-white font-semibold shadow-sm"><Save className="mr-2 h-4 w-4" />{saving ? 'Saving…' : 'Save and Continue'}<ChevronRight className="ml-2 h-4 w-4" /></Button> : <Button type="button" onClick={submitProfile} disabled={saving || !termsAccepted} className="h-11 min-w-52 bg-estate-blue hover:bg-estate-darkBlue text-white font-semibold">{saving ? 'Submitting…' : 'Submit Profile & KYC'}</Button>}</div></div></CardContent></Card></div>;
};

export default NewProfileForm;

