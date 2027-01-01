import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useIsGlobalAdmin } from '@/hooks/useIsGlobalAdmin';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/hooks/use-toast';
import { CheckCircle2, ChevronDown, ChevronRight, ExternalLink, FileText, Loader2, RefreshCw, ShieldCheck, XCircle } from 'lucide-react';

type Application = {
  id: string; applicant_name: string; email: string; phone: string; position_applied: string;
  employment_preference: string; availability_date: string | null; application_data: Record<string, any>;
  status: 'pending_review' | 'approved' | 'rejected' | 'withdrawn'; review_note: string | null;
  assigned_department: string | null; assigned_job_title: string | null; employee_code: string | null;
  assigned_admin_role: string | null; submitted_at: string; reviewed_at: string | null;
};
type Document = { id: string; application_id: string; document_type: string; storage_path: string; original_filename: string; mime_type: string; size_bytes: number };
type Assignment = { department: string; job_title: string; employee_code: string; admin_role: string; confirm_admin_access: boolean; review_note: string };

const fieldClass = 'w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground';
const labelClass = 'mb-1 block text-xs font-semibold text-muted-foreground';
const emptyAssignment = (): Assignment => ({ department: '', job_title: '', employee_code: '', admin_role: '', confirm_admin_access: false, review_note: '' });

export default function AdminStaffApplications() {
  const { isGlobalAdmin, loading: permissionLoading } = useIsGlobalAdmin();
  const [rows, setRows] = useState<Application[]>([]);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [assignments, setAssignments] = useState<Record<string, Assignment>>({});
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!isGlobalAdmin) { setLoading(false); return; }
    setLoading(true);
    const { data, error } = await (supabase as any).from('hr_staff_applications').select('*').order('submitted_at', { ascending: false });
    if (error) {
      toast({ title: 'Staff applications could not load', description: error.message, variant: 'destructive' });
      setRows([]);
      setDocuments([]);
    } else {
      const applications = (Array.isArray(data) ? data : []) as Application[];
      setRows(applications);
      const ids = applications.map((item) => item.id);
      if (ids.length) {
        const { data: docs, error: docsError } = await (supabase as any).from('hr_staff_application_documents').select('*').in('application_id', ids);
        if (docsError) toast({ title: 'Supporting document list could not load', description: docsError.message, variant: 'destructive' });
        setDocuments(Array.isArray(docs) ? docs : []);
      } else setDocuments([]);
      setAssignments((current) => {
        const next = { ...current };
        for (const item of applications) if (!next[item.id]) next[item.id] = emptyAssignment();
        return next;
      });
    }
    setLoading(false);
  }, [isGlobalAdmin]);

  useEffect(() => { if (!permissionLoading) void load(); }, [load, permissionLoading]);

  const updateAssignment = (id: string, patch: Partial<Assignment>) =>
    setAssignments((current) => ({ ...current, [id]: { ...(current[id] || emptyAssignment()), ...patch } }));

  const openDocument = async (doc: Document) => {
    const { data, error } = await supabase.storage.from('staff-applications').createSignedUrl(doc.storage_path, 300);
    if (error || !data?.signedUrl) {
      toast({ title: 'Document could not be opened', description: error?.message || 'Access denied.', variant: 'destructive' });
      return;
    }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  };

  const review = async (application: Application, decision: 'approved' | 'rejected') => {
    const form = assignments[application.id] || emptyAssignment();
    if (decision === 'approved') {
      if (!form.department.trim() || !form.job_title.trim() || !form.employee_code.trim()) {
        toast({ title: 'Staff assignment details required', description: 'Enter department, job title and staff ID before approval.', variant: 'destructive' });
        return;
      }
      if (form.admin_role && !form.confirm_admin_access) {
        toast({ title: 'Explicit admin access confirmation required', description: 'Confirm that you intentionally want to grant the selected administrator role and its configured permissions.', variant: 'destructive' });
        return;
      }
    }
    if (decision === 'rejected' && form.review_note.trim().length < 5) {
      toast({ title: 'Review reason required', description: 'Record a clear reason before rejecting the application.', variant: 'destructive' });
      return;
    }
    setSavingId(application.id);
    const { error } = await (supabase as any).rpc('admin_review_hr_staff_application', {
      _application_id: application.id,
      _decision: decision,
      _review_note: form.review_note.trim() || null,
      _department: decision === 'approved' ? form.department.trim() : null,
      _job_title: decision === 'approved' ? form.job_title.trim() : null,
      _employee_code: decision === 'approved' ? form.employee_code.trim() : null,
      _admin_role_name: decision === 'approved' && form.admin_role ? form.admin_role : null,
      _confirm_admin_role: decision === 'approved' && Boolean(form.admin_role) && form.confirm_admin_access,
    });
    setSavingId(null);
    if (error) {
      toast({ title: 'Application review failed', description: error.message, variant: 'destructive' });
      return;
    }
    toast({ title: decision === 'approved' ? 'Applicant approved' : 'Application rejected', description: decision === 'approved' ? 'Staff directory record created or linked. Decision email queued.' : 'Decision email queued.' });
    await load();
  };

  if (permissionLoading) return <div className="flex justify-center p-8"><Loader2 className="h-6 w-6 animate-spin" /></div>;
  if (!isGlobalAdmin) return null;
  const pending = rows.filter((row) => row.status === 'pending_review').length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-xl font-bold text-foreground">Staff Applications</h2><p className="text-sm text-muted-foreground">Private applicant records and supporting documents. Only Global Admin can review or approve.</p></div>
        <div className="flex items-center gap-2"><Badge variant="outline">{pending} pending review</Badge><Button size="sm" variant="outline" onClick={() => void load()} disabled={loading}><RefreshCw className={loading ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} /></Button></div>
      </div>
      {loading ? <div className="flex justify-center p-10"><Loader2 className="h-7 w-7 animate-spin" /></div> : rows.length === 0 ? (
        <Card><CardContent className="p-6 text-sm text-muted-foreground">No staff applications have been submitted yet.</CardContent></Card>
      ) : rows.map((application) => {
        const expanded = expandedId === application.id;
        const form = assignments[application.id] || emptyAssignment();
        const data = application.application_data || {};
        const appDocs = documents.filter((doc) => doc.application_id === application.id);
        return <Card key={application.id} className="overflow-hidden border-border bg-card">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <button type="button" className="flex items-center gap-2 text-left" onClick={() => setExpandedId(expanded ? null : application.id)}>
                  {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                  <CardTitle className="text-base text-foreground">{application.applicant_name}</CardTitle>
                </button>
                <p className="mt-1 pl-6 text-sm text-muted-foreground">{application.position_applied} · {application.email} · {application.phone}</p>
                <p className="mt-1 pl-6 text-xs text-muted-foreground">Submitted {new Date(application.submitted_at).toLocaleString()}</p>
              </div>
              <Badge variant="outline">{application.status.replace('_', ' ')}</Badge>
            </div>
          </CardHeader>
          {expanded && <CardContent className="space-y-5 border-t border-border pt-5">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div><p className={labelClass}>Employment preference</p><p className="text-sm text-foreground">{application.employment_preference.replace('_',' ')}</p></div>
              <div><p className={labelClass}>Availability date</p><p className="text-sm text-foreground">{application.availability_date || 'Not provided'}</p></div>
              <div><p className={labelClass}>Date of birth</p><p className="text-sm text-foreground">{data.date_of_birth || 'Not provided'}</p></div>
              <div><p className={labelClass}>Gender / Nationality</p><p className="text-sm text-foreground">{[data.gender,data.nationality].filter(Boolean).join(' · ') || 'Not provided'}</p></div>
              <div><p className={labelClass}>Marital status / State of origin</p><p className="text-sm text-foreground">{[data.marital_status,data.state_of_origin].filter(Boolean).join(' · ') || 'Not provided'}</p></div>
              <div><p className={labelClass}>Current employment / Notice</p><p className="text-sm text-foreground">{[data.currently_employed,data.notice_period].filter(Boolean).join(' · ') || 'Not provided'}</p></div>
              <div className="sm:col-span-2"><p className={labelClass}>Residential address</p><p className="text-sm text-foreground">{data.residential_address || 'Not provided'}</p></div>
              <div><p className={labelClass}>Emergency contact</p><p className="text-sm text-foreground">{data.emergency_contact?.name || '—'} · {data.emergency_contact?.phone || '—'}</p><p className="text-xs text-muted-foreground">{data.emergency_contact?.relationship || ''}</p></div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-border p-3"><h3 className="mb-2 font-semibold text-foreground">Education</h3>{(data.education || []).map((item: any,index: number)=><div key={index} className="mb-2 text-sm"><p className="font-medium text-foreground">{item.qualification || 'Qualification not stated'} · {item.course || ''}</p><p className="text-muted-foreground">{item.institution || ''} {item.year ? '· '+item.year : ''}</p></div>)}</div>
              <div className="rounded-xl border border-border p-3"><h3 className="mb-2 font-semibold text-foreground">Work history</h3>{(data.work_history || []).map((item: any,index: number)=><div key={index} className="mb-2 text-sm"><p className="font-medium text-foreground">{item.position || 'Position not stated'} · {item.employer || ''}</p><p className="text-muted-foreground">{item.start_date || ''} – {item.end_date || 'Present'}</p><p className="mt-1 text-muted-foreground">{item.duties || ''}</p></div>)}</div>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-border p-3"><h3 className="mb-2 font-semibold text-foreground">Interview readiness</h3><p className="text-sm text-foreground">Available: {data.interview_readiness?.available_for_interview ? 'Yes' : 'No / Not confirmed'}</p><p className="mt-1 text-sm text-muted-foreground">Mode: {data.interview_readiness?.preferred_interview_mode || 'Not stated'}</p><p className="mt-1 text-sm text-muted-foreground">Preferred time: {data.interview_readiness?.preferred_interview_time || 'Not stated'}</p></div>
              <div className="rounded-xl border border-border p-3"><h3 className="mb-2 font-semibold text-foreground">Applicant declaration</h3><p className="text-sm text-foreground">{data.applicant_declaration?.accepted ? 'Accepted' : 'Not recorded'}</p><p className="mt-1 text-xs text-muted-foreground">{data.applicant_declaration?.accepted_at ? new Date(data.applicant_declaration.accepted_at).toLocaleString() : ''}</p></div>
            </div>
            <div className="rounded-xl border border-border p-3"><h3 className="mb-2 font-semibold text-foreground">Referees</h3><div className="grid gap-3 sm:grid-cols-2">{(data.referees || []).map((item: any,index: number)=><div key={index} className="text-sm"><p className="font-medium text-foreground">Referee {index+1}: {item.name}</p><p className="text-muted-foreground">{item.relationship} · {item.organization}</p><p className="text-muted-foreground">{item.phone} · {item.email}</p></div>)}</div></div>

            <div className="rounded-xl border border-border p-3"><h3 className="mb-2 font-semibold text-foreground">Supporting documents</h3>{appDocs.length ? <div className="flex flex-wrap gap-2">{appDocs.map((doc)=><Button key={doc.id} type="button" size="sm" variant="outline" onClick={()=>void openDocument(doc)}><FileText className="mr-2 h-4 w-4"/>{doc.original_filename}<ExternalLink className="ml-2 h-3 w-3"/></Button>)}</div> : <p className="text-sm text-muted-foreground">No supporting documents attached.</p>}</div>

            {application.status === 'pending_review' ? <div className="space-y-4 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4">
              <h3 className="flex items-center gap-2 font-semibold text-foreground"><ShieldCheck className="h-4 w-4"/> HR / Office Use — Global Admin Decision</h3>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <label><span className={labelClass}>Assign department *</span><Input value={form.department} onChange={(event)=>updateAssignment(application.id,{department:event.target.value})} placeholder="e.g. Finance, IT Support"/></label>
                <label><span className={labelClass}>Assign job title *</span><Input value={form.job_title} onChange={(event)=>updateAssignment(application.id,{job_title:event.target.value})} placeholder="e.g. IT Support Officer"/></label>
                <label><span className={labelClass}>Staff ID *</span><Input value={form.employee_code} onChange={(event)=>updateAssignment(application.id,{employee_code:event.target.value})} placeholder="e.g. BFH-STAFF-001"/></label>
                <label className="sm:col-span-2 lg:col-span-3"><span className={labelClass}>Optional administrator role (none by default)</span><select value={form.admin_role} onChange={(event)=>updateAssignment(application.id,{admin_role:event.target.value,confirm_admin_access:false})} className={fieldClass}><option value="">No administrator access</option><option value="admin_adm">Admin & Operations</option><option value="admin_acct">Manager Admin</option><option value="admin_sales">Sales Admin</option><option value="admin_cs">Customer Service Admin</option><option value="admin_legal">Legal Admin</option><option value="admin_it">IT Admin</option><option value="manager">Manager</option><option value="team_leader">Team Leader</option><option value="associate">Associate</option></select></label>
              </div>
              {form.admin_role && <label className="flex items-start gap-2 text-sm text-foreground"><input type="checkbox" checked={form.confirm_admin_access} onChange={(event)=>updateAssignment(application.id,{confirm_admin_access:event.target.checked})} className="mt-1 h-4 w-4"/><span>I explicitly approve granting this administrator role and its currently configured permissions to the applicant's existing Bridgefort login account. This is separate from approving employment.</span></label>}
              <label className="block"><span className={labelClass}>HR review note / rejection reason</span><Textarea value={form.review_note} onChange={(event)=>updateAssignment(application.id,{review_note:event.target.value})} rows={2} maxLength={1000} placeholder="Record decision context or reason for rejection."/></label>
              <div className="flex flex-wrap gap-2"><Button type="button" onClick={()=>void review(application,'approved')} disabled={savingId===application.id}>{savingId===application.id?<Loader2 className="mr-2 h-4 w-4 animate-spin"/>:<CheckCircle2 className="mr-2 h-4 w-4"/>}Approve and create staff record</Button><Button type="button" variant="destructive" onClick={()=>void review(application,'rejected')} disabled={savingId===application.id}><XCircle className="mr-2 h-4 w-4"/>Reject application</Button></div>
            </div> : <div className="rounded-lg bg-muted/30 p-3 text-sm text-muted-foreground">Reviewed {application.reviewed_at ? new Date(application.reviewed_at).toLocaleString() : ''}. {application.assigned_department || ''} {application.assigned_job_title || ''} {application.employee_code ? '· Staff ID '+application.employee_code : ''} {application.assigned_admin_role ? '· Admin role '+application.assigned_admin_role : '· No administrator role assigned'}{application.review_note ? <p className="mt-1">Note: {application.review_note}</p> : null}</div>}
          </CardContent>}
        </Card>;
      })}
    </div>
  );
}
