import React, { useEffect, useMemo, useState } from 'react';
import { Mail, Pencil, Plus, Trash2, RefreshCw, ShieldCheck, Users, CheckCircle2, Search, X, ChevronDown } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { toast } from '@/hooks/use-toast';

type AdminUser = { id: string; email: string; legacy_role: string | null; rbac_roles: string[] };
type Mailbox = { id: string; user_id: string; mailbox_email: string; mailbox_provider: string; provider_account_id: string | null; is_primary: boolean; access_level: string; status: string };
type DepartmentMailboxScope = { name: string; role_name: string; mailboxes: string[] };
const PROVIDERS = ['gmail', 'resend'];
const normalizeAccounts = (value: string | null | undefined) => [...new Set((value || '').split(/[,\n;]+/).map(v => v.trim().toLowerCase()).filter(Boolean))];

const AdminMailboxManagement = () => {
  const [users, setUsers] = useState<AdminUser[]>([]); const [mailboxes, setMailboxes] = useState<Mailbox[]>([]); const [departmentScopes, setDepartmentScopes] = useState<DepartmentMailboxScope[]>([]); const [editing, setEditing] = useState<Mailbox | null>(null);
  const [userId, setUserId] = useState(''); const [email, setEmail] = useState(''); const [provider, setProvider] = useState('gmail'); const [googleAccounts, setGoogleAccounts] = useState('');
  const [accessLevel, setAccessLevel] = useState('full'); const [isPrimary, setIsPrimary] = useState(false); const [active, setActive] = useState(true); const [loading, setLoading] = useState(true); const [saving, setSaving] = useState(false); const [search, setSearch] = useState('');
  const load = async () => {
    setLoading(true);
    const [managerResult, mailboxResult, departmentResult, roleAccessResult, defaultMailboxResult] = await Promise.all([
      supabase.rpc('list_privileged_mailbox_managers'),
      supabase.from('admin_mailboxes').select('*').order('mailbox_email'),
      supabase.from('admin_departments').select('name,role_name,is_active').eq('is_active', true).order('name'),
      supabase.from('admin_role_mailbox_access').select('role_name,mailbox_email'),
      supabase.from('role_default_mailboxes').select('role_name,mailbox_email'),
    ]);
    if (managerResult.error) toast({ title: 'Unable to load authorized administrators', description: managerResult.error.message, variant: 'destructive' }); else setUsers((managerResult.data || []) as AdminUser[]);
    if (mailboxResult.error) toast({ title: 'Unable to load mailboxes', description: mailboxResult.error.message, variant: 'destructive' }); else setMailboxes((mailboxResult.data || []) as Mailbox[]);
    if (departmentResult.data) {
      const accessRows = [...(roleAccessResult.data || []), ...(defaultMailboxResult.data || [])] as { role_name: string; mailbox_email: string }[];
      setDepartmentScopes((departmentResult.data || []).map((department: any) => ({
        name: department.name, role_name: department.role_name,
        mailboxes: [...new Set(accessRows.filter(row => row.role_name === department.role_name).map(row => row.mailbox_email))],
      })));
    }
    setLoading(false);
  };
  useEffect(() => { load(); }, []);
  const reset = () => { setEditing(null); setUserId(''); setEmail(''); setProvider('gmail'); setGoogleAccounts(''); setAccessLevel('full'); setIsPrimary(false); setActive(true); };
  const edit = (mailbox: Mailbox) => { setEditing(mailbox); setUserId(mailbox.user_id); setEmail(mailbox.mailbox_email); setProvider(mailbox.mailbox_provider); setGoogleAccounts(mailbox.mailbox_provider === 'gmail' ? (mailbox.provider_account_id || '') : ''); setAccessLevel(mailbox.access_level); setIsPrimary(mailbox.is_primary); setActive(mailbox.status === 'active'); };
  const save = async (event: React.FormEvent) => {
    event.preventDefault(); if (!userId || !email.trim()) return;
    if (!users.some(u => u.id === userId)) { toast({ title: 'Administrator not authorized', description: 'This account is not authorized to manage mailbox assignments.', variant: 'destructive' }); return; }
    setSaving(true);
    const assignedAccounts = provider === 'gmail' ? normalizeAccounts(googleAccounts) : [];
    const payload = { user_id: userId, mailbox_email: email.trim().toLowerCase(), mailbox_provider: provider, provider_account_id: assignedAccounts.join(',') || null, is_primary: isPrimary, access_level: accessLevel, status: active ? 'active' : 'inactive' };
    const result = editing ? await supabase.from('admin_mailboxes').update(payload).eq('id', editing.id) : await supabase.from('admin_mailboxes').upsert(payload, { onConflict: 'user_id,mailbox_email,mailbox_provider' });
    if (result.error) toast({ title: 'Mailbox assignment failed', description: result.error.message, variant: 'destructive' }); else { toast({ title: editing ? 'Mailbox assignment updated' : 'Mailbox assigned' }); reset(); await load(); }
    setSaving(false);
  };
  const remove = async (mailbox: Mailbox) => { if (!window.confirm(`Remove ${mailbox.mailbox_email} from this administrator?`)) return; const { error } = await supabase.from('admin_mailboxes').delete().eq('id', mailbox.id); if (error) toast({ title: 'Mailbox could not be removed', description: error.message, variant: 'destructive' }); else { toast({ title: 'Mailbox assignment removed' }); await load(); } };
  const filtered = useMemo(() => { const q = search.trim().toLowerCase(); if (!q) return mailboxes; return mailboxes.filter(m => `${m.mailbox_email} ${m.mailbox_provider} ${m.provider_account_id || ''} ${users.find(u => u.id === m.user_id)?.email || ''}`.toLowerCase().includes(q)); }, [mailboxes, users, search]);
  const totalGoogleAssignments = useMemo(() => new Set(mailboxes.flatMap(m => m.mailbox_provider === 'gmail' ? normalizeAccounts(m.provider_account_id) : [])).size, [mailboxes]);
  return (
    <section className="admin-mailbox-management admin-skeuo-panel relative overflow-hidden rounded-3xl border border-white/20 bg-white/55 p-5 shadow-[0_20px_70px_-30px_rgba(15,23,42,.45)] backdrop-blur-2xl dark:border-white/10 dark:bg-slate-950/45 md:p-7">
      <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-primary/20 blur-3xl" /><div className="pointer-events-none absolute -bottom-24 -left-20 h-56 w-56 rounded-full bg-sky-400/10 blur-3xl" />
      <div className="relative space-y-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between"><div className="flex items-start gap-4"><div className="rounded-2xl border border-white/30 bg-white/60 p-3 shadow-lg backdrop-blur-xl dark:bg-white/10"><Mail className="h-6 w-6 text-primary" /></div><div><div className="flex flex-wrap items-center gap-2"><h3 className="text-xl font-bold tracking-tight">Department Mailbox & Access</h3><span className="rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">RBAC protected</span></div><p className="mt-1 max-w-3xl text-sm text-muted-foreground">Assign company and department mailboxes to authorized administrators. Department roles set the maximum permitted mailbox scope; they do not grant access automatically. Every mailbox still requires an active individual assignment. Gmail uses approved Google identities; Resend uses the configured Bridgefort sending domain.</p></div></div><Button variant="outline" size="sm" onClick={load} disabled={loading} className="bg-white/50 backdrop-blur-xl dark:bg-white/5"><RefreshCw className={`mr-2 h-4 w-4 ${loading ? 'animate-spin' : ''}`} />Refresh</Button></div>
        <div className="grid gap-3 sm:grid-cols-3"><div className="rounded-2xl border border-white/25 bg-white/45 p-4 backdrop-blur-xl dark:bg-white/5"><div className="flex items-center justify-between"><span className="text-xs text-muted-foreground">Mailbox assignments</span><Mail className="h-4 w-4 text-primary" /></div><div className="mt-2 text-2xl font-bold">{mailboxes.length}</div></div><div className="rounded-2xl border border-white/25 bg-white/45 p-4 backdrop-blur-xl dark:bg-white/5"><div className="flex items-center justify-between"><span className="text-xs text-muted-foreground">Active</span><CheckCircle2 className="h-4 w-4 text-emerald-500" /></div><div className="mt-2 text-2xl font-bold">{mailboxes.filter(m => m.status === 'active').length}</div></div><div className="rounded-2xl border border-white/25 bg-white/45 p-4 backdrop-blur-xl dark:bg-white/5"><div className="flex items-center justify-between"><span className="text-xs text-muted-foreground">Assigned Google identities</span><ShieldCheck className="h-4 w-4 text-sky-500" /></div><div className="mt-2 text-2xl font-bold">{totalGoogleAssignments}</div></div></div>
        <section className="rounded-2xl border border-white/25 bg-white/45 p-4 backdrop-blur-xl dark:bg-white/5">
          <div className="mb-3"><h4 className="font-semibold">Department mailbox scope</h4><p className="mt-1 text-xs leading-5 text-muted-foreground">Role rules define the maximum mailbox scope. They do not replace an active, individually approved staff assignment.</p></div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {departmentScopes.map((department) => <div key={department.role_name} className="rounded-xl border border-white/20 bg-white/45 p-3 dark:bg-white/5">
              <p className="text-sm font-semibold">{department.name}</p>
              <p className="mt-1 text-[11px] text-muted-foreground">{department.role_name}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">{department.mailboxes.length ? department.mailboxes.map((mailbox) => <span key={mailbox} className="rounded-full border px-2 py-1 text-[11px]">{mailbox}</span>) : <span className="text-xs text-muted-foreground">No role mailbox scope configured</span>}</div>
            </div>)}
          </div>
        </section>
        {!editing && <form onSubmit={save} className="rounded-2xl border border-white/25 bg-white/45 p-5 shadow-inner backdrop-blur-xl dark:bg-white/5"><div className="mb-5 flex items-center justify-between gap-3"><div><h4 className="font-semibold">{editing ? 'Edit mailbox assignment' : 'Assign a company mailbox'}</h4><p className="text-xs text-muted-foreground">Gmail uses approved Google identities. Resend uses Bridgefort’s verified sending domain and server-side delivery tracking.</p></div>{editing && <Button type="button" variant="ghost" onClick={reset}>Cancel</Button>}</div>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3"><div className="space-y-2"><Label>Administrator</Label><select className="h-10 w-full rounded-xl border bg-background/60 px-3 text-sm backdrop-blur" value={userId} onChange={e => setUserId(e.target.value)} required><option value="">Select administrator</option>{users.map(u => <option key={u.id} value={u.id}>{u.email}</option>)}</select></div><div className="space-y-2"><Label>Company mailbox</Label><Input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="support@bridgeforthomes.com" className="rounded-xl bg-background/60" required /></div><div className="space-y-2"><Label>Provider</Label><select className="h-10 w-full rounded-xl border bg-background/60 px-3 text-sm backdrop-blur" value={provider} onChange={e => setProvider(e.target.value)}>{PROVIDERS.map(p => <option key={p} value={p}>{p}</option>)}</select></div>{provider === 'gmail' && <div className="space-y-2 md:col-span-2 xl:col-span-3"><Label>Assigned Google accounts</Label><Input value={googleAccounts} onChange={e => setGoogleAccounts(e.target.value)} placeholder="support@bridgeforthomes.com, delegated@gmail.com" className="rounded-xl bg-background/60" /><p className="text-xs text-muted-foreground">Separate multiple accounts with commas. Only these Google identities can connect and operate this mailbox.</p></div>}<div className="space-y-2"><Label>Access level</Label><select className="h-10 w-full rounded-xl border bg-background/60 px-3 text-sm" value={accessLevel} onChange={e => setAccessLevel(e.target.value)}><option value="full">Full</option><option value="read">Read</option><option value="send">Send</option><option value="read_write">Read &amp; Write (existing)</option></select></div><div className="flex items-center gap-6 pt-7"><label className="flex items-center gap-2 text-sm"><Switch checked={isPrimary} onCheckedChange={setIsPrimary} />Primary</label><label className="flex items-center gap-2 text-sm"><Switch checked={active} onCheckedChange={setActive} />Active</label></div><div className="flex gap-2 pt-6"><Button type="submit" disabled={saving}>{editing ? <Pencil className="mr-2 h-4 w-4" /> : <Plus className="mr-2 h-4 w-4" />}{saving ? 'Saving...' : editing ? 'Update assignment' : 'Assign mailbox'}</Button>{editing && <Button type="button" variant="outline" onClick={reset}>Cancel</Button>}</div></div>
        </form>}
        <div className="rounded-2xl border border-white/25 bg-white/35 backdrop-blur-xl dark:bg-white/5">
          <div className="flex flex-col gap-3 border-b border-white/20 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div><h4 className="font-semibold">Current assignments</h4><p className="text-xs text-muted-foreground">Administrators are grouped by account. Expand an account to view every mailbox assigned to it and its approved Google identities.</p></div>
            <div className="relative w-full sm:max-w-sm"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search mailbox, admin or Google account" className="rounded-xl bg-background/50 pl-9" />{search && <button type="button" onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2" aria-label="Clear search"><X className="h-4 w-4 text-muted-foreground" /></button>}</div>
          </div>
          {loading ? <div className="p-8 text-center text-sm text-muted-foreground">Loading assignments...</div> : filtered.length === 0 ? <div className="p-8 text-center"><Users className="mx-auto mb-3 h-8 w-8 text-muted-foreground/40" /><p className="font-medium">No assignments found</p></div> : (
            <div className="space-y-2 p-3">
              {Array.from(new Set(filtered.map(mailbox => mailbox.user_id))).map(assignedUserId => {
                const admin = users.find(user => user.id === assignedUserId);
                const assignedMailboxes = filtered.filter(mailbox => mailbox.user_id === assignedUserId);
                const googleAccountsForAdmin = [...new Set(assignedMailboxes.filter(mailbox => mailbox.mailbox_provider === 'gmail').flatMap(mailbox => normalizeAccounts(mailbox.provider_account_id)))];
                return <details key={assignedUserId} open className="group overflow-hidden rounded-xl border border-white/30 bg-white/55 shadow-sm dark:border-white/10 dark:bg-slate-900/45">
                  <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-3 transition-colors hover:bg-white/40 dark:hover:bg-white/5 [&::-webkit-details-marker]:hidden">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-primary/20 bg-primary/10 text-primary"><Users className="h-4 w-4" /></div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-primary dark:text-sky-300">{admin?.email || assignedUserId}</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">{assignedMailboxes.length} mailbox{assignedMailboxes.length === 1 ? '' : 'es'} assigned</p>
                      {googleAccountsForAdmin.length > 0 && <div className="mt-1 flex flex-wrap gap-1.5">{googleAccountsForAdmin.map(account => <span key={account} className="rounded-md border border-sky-500/20 bg-sky-500/10 px-2 py-0.5 text-[10px] font-semibold text-sky-700 dark:text-sky-300">Gmail · {account}</span>)}</div>}
                    </div>
                    <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
                  </summary>
                  <div className="border-t border-white/20 p-2 dark:border-white/10">
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[620px] border-collapse text-left text-xs">
                        <thead><tr className="text-[10px] uppercase tracking-wide text-muted-foreground"><th className="px-3 py-2 font-semibold">Company mailbox</th><th className="px-3 py-2 font-semibold">Provider / access</th><th className="px-3 py-2 font-semibold">Status</th><th className="px-3 py-2 text-right font-semibold">Actions</th></tr></thead>
                        <tbody className="divide-y divide-border/60">
                          {assignedMailboxes.map(mailbox => {
                            const accounts = normalizeAccounts(mailbox.provider_account_id);
                            return <React.Fragment key={mailbox.id}>
                              <tr className={editing?.id === mailbox.id ? 'bg-primary/5' : 'transition-colors hover:bg-muted/40'}>
                                <td className="px-3 py-2.5"><div className="font-semibold text-foreground">{mailbox.mailbox_email}</div>{mailbox.is_primary && <span className="mt-1 inline-flex rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">Primary</span>}</td>
                                <td className="px-3 py-2.5"><span className="font-medium capitalize">{mailbox.mailbox_provider}</span><span className="text-muted-foreground"> · {mailbox.access_level}</span>{mailbox.mailbox_provider === 'gmail' && <div className="mt-1 space-y-0.5">{accounts.length ? accounts.map(account => <p key={account} className="break-all text-[10px] font-medium text-sky-700 dark:text-sky-300">Google account: {account}</p>) : <p className="text-[10px] font-medium text-amber-700 dark:text-amber-300">No Google account assigned</p>}</div>}</td>
                                <td className="px-3 py-2.5"><span className={`inline-flex rounded-full px-2 py-1 text-[10px] font-semibold ${mailbox.status === 'active' ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'bg-muted text-muted-foreground'}`}>{mailbox.status}</span></td>
                                <td className="px-3 py-2.5"><div className="flex justify-end gap-1.5"><Button type="button" variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={() => edit(mailbox)}><Pencil className="mr-1 h-3 w-3" />Edit</Button><Button type="button" variant="ghost" size="sm" className="h-7 w-7 p-0 text-destructive" onClick={() => remove(mailbox)} aria-label={`Delete ${mailbox.mailbox_email}`}><Trash2 className="h-3.5 w-3.5" /></Button></div></td>
                              </tr>
                              {editing?.id === mailbox.id && <tr className="bg-primary/[0.04]"><td colSpan={4} className="border-y border-primary/20 p-3">
                                <form onSubmit={save} className="rounded-xl border border-primary/20 bg-background/70 p-3 shadow-inner dark:bg-slate-950/60">
                                  <div className="mb-3 flex items-start justify-between gap-3"><div><p className="text-sm font-bold">Edit assignment</p><p className="text-[11px] text-muted-foreground">Changes apply only to this administrator and mailbox assignment.</p></div><Button type="button" variant="ghost" size="icon" className="h-7 w-7 shrink-0" onClick={reset} aria-label="Close editor"><X className="h-4 w-4" /></Button></div>
                                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                                    <div className="space-y-1"><Label className="text-xs">Administrator</Label><select className="h-9 w-full rounded-lg border bg-background px-2 text-xs" value={userId} onChange={event => setUserId(event.target.value)} required><option value="">Select administrator</option>{users.map(user => <option key={user.id} value={user.id}>{user.email}</option>)}</select></div>
                                    <div className="space-y-1"><Label className="text-xs">Company mailbox</Label><Input type="email" value={email} onChange={event => setEmail(event.target.value)} className="h-9 rounded-lg text-xs" required /></div>
                                    <div className="space-y-1"><Label className="text-xs">Provider</Label><select className="h-9 w-full rounded-lg border bg-background px-2 text-xs" value={provider} onChange={event => setProvider(event.target.value)}>{PROVIDERS.map(item => <option key={item} value={item}>{item}</option>)}</select></div>
                                    {provider === 'gmail' && <div className="space-y-1 sm:col-span-2 xl:col-span-3"><Label className="text-xs">Assigned Google accounts</Label><Input value={googleAccounts} onChange={event => setGoogleAccounts(event.target.value)} placeholder="account@gmail.com" className="h-9 rounded-lg text-xs" /><p className="text-[10px] text-muted-foreground">Separate multiple approved Google identities with commas.</p></div>}
                                    <div className="space-y-1"><Label className="text-xs">Access level</Label><select className="h-9 w-full rounded-lg border bg-background px-2 text-xs" value={accessLevel} onChange={event => setAccessLevel(event.target.value)}><option value="full">Full</option><option value="read">Read</option><option value="send">Send</option><option value="read_write">Read &amp; Write (existing)</option></select></div>
                                    <div className="flex items-center gap-5 pt-5"><label className="flex items-center gap-2 text-xs"><Switch checked={isPrimary} onCheckedChange={setIsPrimary} />Primary</label><label className="flex items-center gap-2 text-xs"><Switch checked={active} onCheckedChange={setActive} />Active</label></div>
                                    <div className="flex items-center gap-2 pt-4"><Button type="submit" size="sm" disabled={saving} className="h-8">{saving ? 'Saving...' : 'Save changes'}</Button><Button type="button" variant="outline" size="sm" className="h-8" onClick={reset}>Cancel</Button></div>
                                  </div>
                                </form>
                              </td></tr>}
                            </React.Fragment>;
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </details>;
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};

export default AdminMailboxManagement;
