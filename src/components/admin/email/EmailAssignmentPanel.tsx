import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/auth';
import { useIsGlobalAdmin } from '@/hooks/useIsGlobalAdmin';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { Clock3, UserRound, History, RefreshCw, ChevronDown } from 'lucide-react';

type Assignment = {
  id: string; mailbox_email: string; message_source: string; message_id: string;
  assigned_to: string | null; assigned_by: string; status: 'Open'|'In Progress'|'Waiting for Client'|'Resolved';
  assigned_at: string; updated_at: string; assigned_to_name: string | null; assigned_by_name: string | null;
};
type Staff = { user_id: string; first_name: string | null; last_name: string | null };
type HistoryEntry = {
  id: string; action: string; previous_assignee: string | null; new_assignee: string | null;
  previous_status: string | null; new_status: string | null; changed_by: string; changed_at: string; previous_assignee_name: string | null; new_assignee_name: string | null; changed_by_name: string | null;
};

const statuses = ['Open','In Progress','Waiting for Client','Resolved'] as const;
const staffName = (staff: Staff | undefined, id?: string | null) => {
  if (!id) return 'Unassigned';
  if (!staff) return 'Staff member';
  return [staff.first_name, staff.last_name].filter(Boolean).join(' ') || 'Staff member';
};

export default function EmailAssignmentPanel({ mailboxEmail, provider, messageSource, messageId, onUpdated }: {
  mailboxEmail: string; provider: 'gmail'|'resend'; messageSource: string; messageId: string; onUpdated: () => void;
}) {
  const { user, hasPermission } = useAuth();
  const { isGlobalAdmin } = useIsGlobalAdmin();
  const [assignment, setAssignment] = useState<Assignment | null>(null);
  const [directory, setDirectory] = useState<Staff[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [selectedAssignee, setSelectedAssignee] = useState('');
  const [status, setStatus] = useState<(typeof statuses)[number]>('Open');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [historyExpanded, setHistoryExpanded] = useState(false);

  useEffect(() => {
    const media = window.matchMedia('(min-width: 768px)');
    setExpanded(media.matches);
    const sync = (event: MediaQueryListEvent) => setExpanded(event.matches);
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);
  const canManage = isGlobalAdmin || hasPermission('admin:manage_mailboxes') || hasPermission('admin:assign_email') || hasPermission('admin:all');

  const load = useCallback(async () => {
    setLoading(true);
    const [assignmentResult, directoryResult] = await Promise.all([
      (supabase.rpc as any)('get_email_message_assignments', { _mailbox_email: mailboxEmail }),
      canManage ? (supabase.rpc as any)('get_email_assignment_staff', { _mailbox_email: mailboxEmail, _provider: provider }) : Promise.resolve({ data: [], error: null })
    ]);
    if (assignmentResult.error) toast.error(assignmentResult.error.message);
    const found = (assignmentResult.data || []).find((item: Assignment) =>
      item.message_source === messageSource && item.message_id === messageId) as Assignment | undefined;
    setAssignment(found || null);
    setSelectedAssignee(found?.assigned_to || '');
    setStatus(found?.status || 'Open');
    setDirectory((directoryResult.data || []) as Staff[]);
    if (found?.id) {
      const { data, error } = await (supabase.rpc as any)('get_email_message_assignment_history', { _assignment_id: found.id });
      if (!error) setHistory((data || []) as HistoryEntry[]);
      else setHistory([]);
    } else setHistory([]);
    setLoading(false);
  }, [mailboxEmail, provider, messageSource, messageId, canManage]);

  useEffect(() => { load(); }, [load]);

  const saveAssignment = async () => {
    if (!canManage) return;
    setSaving(true);
    const { data, error } = await (supabase.rpc as any)('set_email_message_assignment', {
      _mailbox_email: mailboxEmail, _provider: provider, _message_source: messageSource,
      _message_id: messageId, _assignee: selectedAssignee || null, _status: status
    });
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success(selectedAssignee ? 'Message assignment saved' : 'Message unassigned');
    setAssignment(data as Assignment | null);
    await load();
    onUpdated();
  };

  const changeStatus = async (nextStatus: string) => {
    if (!assignment?.id || !statuses.includes(nextStatus as any)) return;
    setSaving(true);
    const { error } = await (supabase.rpc as any)('update_email_message_assignment_status', {
      _assignment_id: assignment.id, _status: nextStatus
    });
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success('Message status updated');
    await load();
    onUpdated();
  };

  const people = useMemo(() => new Map(directory.map(person => [person.user_id, person])), [directory]);

  return <section className="email-assignment-panel admin-skeuo-panel mx-3 my-2 shrink-0 overflow-y-auto overscroll-contain rounded-2xl border p-3 shadow-sm md:mx-4 md:my-3 md:p-4">
    <div className="flex items-center justify-between gap-2">
      <button type="button" onClick={() => setExpanded(value => !value)} aria-expanded={expanded} className="flex min-w-0 flex-1 items-center gap-2 rounded-lg text-left text-sm font-semibold">
        <UserRound className="h-4 w-4 shrink-0"/> <span>Staff assignment</span>
        <Badge variant="outline" className="ml-1 shrink-0">{assignment?.status || 'Not assigned'}</Badge>
      </button>
      <button type="button" onClick={() => setExpanded(value => !value)} aria-label={expanded ? 'Collapse assignment panel' : 'Expand assignment panel'} className="rounded-lg p-1.5 hover:bg-black/5 dark:hover:bg-white/10">
        <ChevronDown className={`h-4 w-4 transition-transform ${expanded ? 'rotate-180' : ''}`}/>
      </button>
    </div>
    {!expanded ? <p className="mt-1 truncate text-xs text-muted-foreground">{assignment?.assigned_to_name ? `Assigned to ${assignment.assigned_to_name}` : 'No staff member assigned'} · Tap to manage</p> : loading ? <p className="py-3 text-xs text-muted-foreground">Loading assignment…</p> : <>
      {canManage ? <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
        <label className="text-xs text-slate-600 dark:text-slate-300">Assign to
          <select value={selectedAssignee} onChange={e=>setSelectedAssignee(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900">
            <option value="">Unassigned</option>
            {directory.map(person=><option key={person.user_id} value={person.user_id}>{[person.first_name,person.last_name].filter(Boolean).join(' ') || 'Staff member'}</option>)}
          </select>
        </label>
        <label className="text-xs text-slate-600 dark:text-slate-300">Status
          <select value={status} onChange={e=>setStatus(e.target.value as any)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900">
            {statuses.map(item=><option key={item}>{item}</option>)}
          </select>
        </label>
        <Button className="self-end" size="sm" onClick={saveAssignment} disabled={saving || (selectedAssignee === (assignment?.assigned_to || '') && status === (assignment?.status || 'Open'))}>{saving?'Saving…':'Save'}</Button>
      </div> : <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-slate-700 dark:text-slate-200">Assigned to: <strong>{assignment?.assigned_to_name || staffName(people.get(assignment?.assigned_to || ''), assignment?.assigned_to)}</strong></p>
        {assignment && <label className="text-xs text-slate-600 dark:text-slate-300">Update status
          <select value={assignment.status} disabled={saving || assignment.assigned_to !== user?.id} onChange={e=>changeStatus(e.target.value)} className="ml-2 h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900 disabled:opacity-50">
            {statuses.map(item=><option key={item}>{item}</option>)}
          </select>
        </label>}
      </div>}
      {assignment && <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-slate-500"><Clock3 className="h-3.5 w-3.5"/> Assigned {new Date(assignment.assigned_at).toLocaleString()} · Assigned by {assignment.assigned_by_name || 'Authorised manager'} · Last updated {new Date(assignment.updated_at).toLocaleString()}</div>}
      <div className="mt-3 border-t border-current/10 pt-2">
        <button type="button" onClick={() => setHistoryExpanded(value => !value)} aria-expanded={historyExpanded} className="flex w-full items-center gap-2 text-xs font-semibold">
          <History className="h-3.5 w-3.5"/> Assignment history <span className="text-muted-foreground">({history.length})</span>
          <ChevronDown className={`ml-auto h-3.5 w-3.5 transition-transform ${historyExpanded ? 'rotate-180' : ''}`}/>
        </button>
        {historyExpanded && (history.length ? <ol className="mt-2 max-h-32 space-y-2 overflow-y-auto pr-1">{history.map(entry=><li key={entry.id} className="text-xs text-foreground"><span className="font-medium capitalize">{entry.action.replace('_',' ')}</span> · {entry.previous_status && entry.new_status && entry.previous_status !== entry.new_status ? entry.previous_status+' → '+entry.new_status : ''} {entry.previous_assignee !== entry.new_assignee ? ' · '+(entry.previous_assignee_name || staffName(people.get(entry.previous_assignee || ''),entry.previous_assignee))+' → '+(entry.new_assignee_name || staffName(people.get(entry.new_assignee || ''),entry.new_assignee)) : ''}<span className="block text-[10px] text-muted-foreground">By {entry.changed_by_name || 'Authorised user'} · {new Date(entry.changed_at).toLocaleString()}</span></li>)}</ol> : <p className="mt-2 text-xs text-muted-foreground">No assignment history yet.</p>)}
      </div>
      <button type="button" onClick={load} className="mt-2 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><RefreshCw className="h-3 w-3"/> Refresh assignment</button>
    </>}
  </section>;
}
