import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/auth';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import KYCUploadField from '@/components/profile/KYCUploadField';
import { toast } from '@/hooks/use-toast';
import { uploadStorageFileWithProgress } from '@/lib/storageUpload';
import { clearBmcKycDraft, loadBmcKycDraft, saveBmcKycDraft } from '@/lib/bmcKycDraft';
import { Loader2, ShieldCheck, Clock, AlertCircle } from 'lucide-react';

type KycStatus = 'NOT_STARTED' | 'PENDING' | 'UNDER_REVIEW' | 'REQUIRES_CORRECTION' | 'VERIFIED' | 'REJECTED';
type DocumentRef = { path: string; name: string; type: string };

const normalizeKycDocumentPath = (value: string | undefined, userId: string): string | null => {
  if (!value) return null;
  let candidate = value.trim();
  try {
    if (candidate.startsWith('http://') || candidate.startsWith('https://')) {
      const url = new URL(candidate);
      const marker = '/object/';
      const markerIndex = url.pathname.indexOf(marker);
      if (markerIndex < 0) return null;
      const objectParts = url.pathname.slice(markerIndex + marker.length).split('/');
      if (['sign', 'public', 'authenticated'].includes(objectParts[0])) objectParts.shift();
      if (objectParts.shift() !== 'kyc-documents') return null;
      candidate = decodeURIComponent(objectParts.join('/'));
    }
  } catch { return null; }
  if (candidate.startsWith('kyc-documents/')) candidate = candidate.slice('kyc-documents/'.length);
  while (candidate.startsWith('/')) candidate = candidate.slice(1);
  return candidate.startsWith(userId + '/') && !candidate.split('/').includes('..') ? candidate : null;
};

const statusLabel: Record<KycStatus, string> = {
  NOT_STARTED: 'Not submitted',
  PENDING: 'Awaiting review',
  UNDER_REVIEW: 'Under review',
  REQUIRES_CORRECTION: 'Correction required',
  VERIFIED: 'Identity verified',
  REJECTED: 'Not approved',
};

export default function BMCIdentityKYC() {
  const { user, profile } = useAuth();
  const [status, setStatus] = useState<KycStatus>('NOT_STARTED');
  const [reviewNote, setReviewNote] = useState('');
  const [documents, setDocuments] = useState<Record<string, DocumentRef>>({});
  const [form, setForm] = useState({
    first_name: '', last_name: '', date_of_birth: '', nationality: '',
    phone_number: '', address: '', id_type: '', id_number: '',
    id_country_of_issue: '', id_date_of_issue: '', id_expiry: '',
    id_issuing_authority: '',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<Record<string, File>>({});
  const [draftReady, setDraftReady] = useState(false);
  const [draftError, setDraftError] = useState('');
  const [uploadProgress, setUploadProgress] = useState<{ label: string; percent: number } | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const draft = await loadBmcKycDraft(user.id).catch(error => {
      console.warn('Could not restore local BMC KYC draft:', error);
      setDraftError('Your browser could not restore the saved draft. Keep this page open while completing KYC.');
      return null;
    });
    const [{ data: statusData, error: statusError }, { data: existing, error: existingError }] = await Promise.all([
      supabase.rpc('get_my_bmc_identity_kyc_status' as never, {} as never) as unknown as Promise<{ data: Array<{ status: KycStatus; review_note: string | null }> | null; error: { message: string } | null }>,
      (supabase as any).from('bmc_identity_kyc').select('identity_data,documents').eq('user_id', user.id).maybeSingle(),
    ]);
    if (statusError) {
      console.warn('Central BMC KYC status is unavailable:', statusError.message);
      toast({ title: 'KYC service is not available yet', description: 'The central BMC KYC database migration must be applied before submitting.', variant: 'destructive' });
    } else {
      const row = Array.isArray(statusData) ? statusData[0] : null;
      setStatus(row?.status || 'NOT_STARTED');
      setReviewNote(row?.review_note || '');
    }
    if (!existingError && existing) {
      setForm(current => ({ ...current, ...(existing.identity_data || {}) }));
      const saved = existing.documents || {};
      setDocuments(Object.fromEntries(Object.entries(saved).map(([key, value]) => {
        const item = value && typeof value === 'object' ? value as Record<string, unknown> : {};
        const path = typeof item.path === 'string' ? item.path : typeof item.url === 'string' ? item.url : typeof value === 'string' ? value : '';
        return [key, { path, name: typeof item.name === 'string' ? item.name : key, type: typeof item.type === 'string' ? item.type : '' }];
      })));
    } else {
      setForm(current => ({
        ...current,
        first_name: current.first_name || profile?.first_name || '',
        last_name: current.last_name || profile?.last_name || '',
        date_of_birth: current.date_of_birth || profile?.date_of_birth || '',
        nationality: current.nationality || profile?.nationality || '',
        phone_number: current.phone_number || profile?.phone_number || '',
        address: current.address || profile?.current_residence || profile?.address || '',
        id_type: current.id_type || profile?.id_type || '',
        id_number: current.id_number || profile?.id_number || '',
        id_country_of_issue: current.id_country_of_issue || profile?.id_country_of_issue || '',
        id_date_of_issue: current.id_date_of_issue || profile?.id_date_of_issue || '',
        id_expiry: current.id_expiry || profile?.id_expiry || '',
        id_issuing_authority: current.id_issuing_authority || profile?.id_issuing_authority || '',
      }));
    }
    if (draft) {
      setForm(current => ({ ...current, ...draft.form }));
      setDocuments(current => ({ ...current, ...draft.documents }));
      setSelectedFiles(draft.files || {});
    }
    setDraftReady(true);
    setLoading(false);
  }, [user, profile]);

  useEffect(() => { void load(); }, [load]);

  const setField = (key: string, value: string) => {
    const nextForm = { ...form, [key]: value };
    setForm(nextForm);
    if (user && draftReady) {
      void saveBmcKycDraft(user.id, { form: nextForm, documents, files: selectedFiles, savedAt: Date.now() }).catch(() => setDraftError('Draft autosave is unavailable in this browser. Keep this page open until submission finishes.'));
    }
  };
  const selectFile = (key: string) => (file: File, fileName: string, mimeType: string) => {
    const normalizedFile = file.type === mimeType ? file : new File([file], fileName, { type: mimeType, lastModified: file.lastModified });
    const nextFiles = { ...selectedFiles, [key]: normalizedFile };
    setSelectedFiles(nextFiles);
    if (user) {
      void saveBmcKycDraft(user.id, { form, documents, files: nextFiles, savedAt: Date.now() }).catch(() => setDraftError('Your selected file could not be saved for recovery. Keep this page open until submission finishes.'));
    }
  };
  const removeSelectedFile = (key: string) => () => {
    setSelectedFiles(current => {
      const next = { ...current };
      delete next[key];
      return next;
    });
  };

  useEffect(() => {
    if (!user || !draftReady) return;
    void saveBmcKycDraft(user.id, { form, documents, files: selectedFiles, savedAt: Date.now() })
      .then(() => setDraftError(''))
      .catch(error => {
        console.warn('Could not save BMC KYC draft:', error);
        setDraftError('Draft autosave is unavailable in this browser. Keep this page open until submission finishes.');
      });
  }, [user, draftReady, form, documents, selectedFiles]);

  const submit = async () => {
    if (!user || saving) return;
    if (!(selectedFiles.passport_photo || documents.passport_photo?.path) || !(selectedFiles.identity_document || documents.identity_document?.path)) {
      toast({ title: 'Identity documents required', description: 'Select both your passport photograph and a valid government-issued identity document.', variant: 'destructive' });
      return;
    }
    setSaving(true);
    setUploadProgress(null);
    let nextDocuments = { ...documents };
    try {
      for (const key of ['passport_photo', 'identity_document']) {
        const file = selectedFiles[key];
        if (!file) continue;
        const label = key === 'passport_photo' ? 'Passport photograph' : 'Government ID';
        setUploadProgress({ label, percent: 0 });
        const extension = file.name.includes('.') ? file.name.split('.').pop()?.toLowerCase() : 'bin';
        const uniqueId = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const path = `${user.id}/${key}_${uniqueId}.${extension || 'bin'}`;
        await uploadStorageFileWithProgress('kyc-documents', path, file, { contentType: file.type || 'application/octet-stream', upsert: false }, percent => setUploadProgress({ label, percent }));
        nextDocuments = { ...nextDocuments, [key]: { path, name: file.name, type: file.type || '' } };
        setDocuments(nextDocuments);
        setSelectedFiles(current => {
          const next = { ...current };
          delete next[key];
          return next;
        });
      }
      const normalizedDocuments: Record<string, DocumentRef> = {};
      for (const key of ['passport_photo', 'identity_document']) {
        const document = nextDocuments[key];
        const path = normalizeKycDocumentPath(document?.path, user.id);
        if (!path) throw new Error('The saved ' + (key === 'passport_photo' ? 'passport photograph' : 'identity document') + ' reference is not in your private KYC folder. Please select that file again and resubmit.');
        normalizedDocuments[key] = { ...document, path };
      }
      setDocuments(normalizedDocuments);
      setUploadProgress({ label: 'Submitting KYC', percent: 100 });
      const { error } = await supabase.rpc('submit_my_bmc_identity_kyc' as never, {
        _identity_data: form,
        _documents: normalizedDocuments,
      } as never);
      if (error) throw error;
      await clearBmcKycDraft(user.id);
      setSelectedFiles({});
      toast({ title: 'BMC identity submitted successfully', description: 'Your documents were uploaded securely and your KYC is now awaiting administrator review.' });
      await load();
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : error && typeof error === 'object' && 'message' in error ? String((error as { message: unknown }).message) : 'Please check your connection and try again.';
      toast({ title: 'KYC submission failed', description: message, variant: 'destructive' });
    } finally {
      setSaving(false);
      setUploadProgress(null);
    }
  };

  if (loading) return <Card><CardContent className="flex items-center gap-3 p-6 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading central identity verification…</CardContent></Card>;

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2"><ShieldCheck className="h-5 w-5" /> Central BMC Identity Verification</CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">Verify once for Bridgefort Homes, Travels and Agrovest. You do not need a separate BH-Realtors KYC submission.</p>
          </div>
          <Badge variant="outline">{statusLabel[status]}</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        {draftError && <p role="status" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-100">{draftError}</p>}
        {status === 'VERIFIED' ? (
          <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-900 dark:border-emerald-400/30 dark:bg-emerald-400/10 dark:text-emerald-100">
            <p className="flex items-center gap-2 font-semibold"><ShieldCheck className="h-4 w-4" /> Your BMC identity is verified.</p>
            <p className="mt-1">This verification is shared across Bridgefort Homes, Bridgefort Travels and Bridgefort Agrovest, subject to each business’s separate participation and commission rules.</p>
          </div>
        ) : (
          <>
            {status === 'PENDING' || status === 'UNDER_REVIEW' ? (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-100"><Clock className="mr-2 inline h-4 w-4" /> Your documents have been submitted and are awaiting review.</div>
            ) : status === 'REQUIRES_CORRECTION' || status === 'REJECTED' ? (
              <div className="rounded-xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-900 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-100"><AlertCircle className="mr-2 inline h-4 w-4" /> {reviewNote || 'Please review your information and resubmit.'}</div>
            ) : null}
            <div className="grid gap-4 sm:grid-cols-2">
              {([
                ['first_name','First name','text'],['last_name','Last name','text'],['date_of_birth','Date of birth','date'],
                ['nationality','Nationality','text'],['phone_number','Phone number','tel'],['address','Residential address','text'],
                ['id_type','ID type','text'],['id_number','ID number','text'],['id_country_of_issue','Country of issue','text'],
                ['id_date_of_issue','Date of issue','date'],['id_expiry','Expiry date','date'],['id_issuing_authority','Issuing authority','text'],
              ] as const).map(([key,label,type]) => (
                <div key={key} className="space-y-2">
                  <Label htmlFor={key}>{label}</Label>
                  <Input id={key} type={type} value={form[key]} onChange={event => setField(key,event.target.value)} />
                </div>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <KYCUploadField label="Passport photograph" bucket="kyc-documents" userId={user?.id || ''} docKey="passport_photo" existingUrl={documents.passport_photo?.path} existingName={documents.passport_photo?.name} existingType={documents.passport_photo?.type} onUploaded={() => undefined} deferUpload selectedFile={selectedFiles.passport_photo} onSelected={(file, name, type) => selectFile('passport_photo')(file, name, type)} onRemoveSelected={removeSelectedFile('passport_photo')} />
              <KYCUploadField label="Government-issued identity document" bucket="kyc-documents" userId={user?.id || ''} docKey="identity_document" existingUrl={documents.identity_document?.path} existingName={documents.identity_document?.name} existingType={documents.identity_document?.type} onUploaded={() => undefined} deferUpload selectedFile={selectedFiles.identity_document} onSelected={(file, name, type) => selectFile('identity_document')(file, name, type)} onRemoveSelected={removeSelectedFile('identity_document')} />
            </div>
            {uploadProgress && (
              <div className="space-y-2 rounded-md border p-3" role="status" aria-live="polite">
                <div className="flex items-center justify-between gap-3 text-sm"><span>{uploadProgress.label}</span><span>{uploadProgress.percent}%</span></div>
                <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={`${uploadProgress.label} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={uploadProgress.percent}><div className="h-full rounded-full bg-estate-blue transition-[width] duration-200" style={{ width: `${uploadProgress.percent}%` }} /></div>
              </div>
            )}
            <div className="flex justify-end">
              <Button onClick={() => void submit()} disabled={saving || status === 'PENDING' || status === 'UNDER_REVIEW'}>
                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ShieldCheck className="mr-2 h-4 w-4" />}
                {saving ? 'Uploading and submitting…' : 'Submit BMC KYC for review'}
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
