import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/contexts/auth';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { toast } from '@/hooks/use-toast';
import { Headset, Phone, Ticket, RefreshCw, MessageSquare, Clock3, CheckCircle2, AlertTriangle, Lightbulb } from 'lucide-react';
import { format } from 'date-fns';

type SupportTicket = { id: string; ticket_number: string; subject: string; category: string; description: string; priority: string; status: string; created_at: string; updated_at: string; assigned_to: string | null };
const db = supabase as any;
const statusLabel: Record<string,string> = { open: 'Open', in_progress: 'In progress', waiting_on_user: 'Waiting for you', resolved: 'Resolved', closed: 'Closed' };
const AdminITSupport: React.FC = () => {
  const { user, profile, roles, userRole } = useAuth();
  const isSupportAdmin = roles?.some(role => ['admin_it', 'admin_dir', 'super_admin', 'admin'].includes(role)) || ['admin_it', 'admin_dir', 'super_admin', 'admin'].includes(userRole || '');
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [migrationReady, setMigrationReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('help');
  const [priority, setPriority] = useState('normal');
  const [description, setDescription] = useState('');
  const [filter, setFilter] = useState('all');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [messages, setMessages] = useState<Record<string, Array<{ id: string; body: string; author_id: string; created_at: string }>>>({});
  const load = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    let query = db.from('support_tickets').select('id,ticket_number,subject,category,description,priority,status,created_at,updated_at,assigned_to').order('created_at', { ascending: false }).limit(100);
    if (filter !== 'all') query = query.eq('status', filter);
    const { data, error } = await query;
    setMigrationReady(!error);
    if (error) toast({ title: 'Ticket tracking is not enabled yet', description: 'The support-ticket database migration must be reviewed and applied before tickets can be tracked.', variant: 'destructive' });
    setTickets((data || []) as SupportTicket[]);
    setLoading(false);
  }, [user?.id, filter]);
  useEffect(() => { void load(); }, [load]);
  const updateStatus = async (ticket: SupportTicket, status: string) => {
    const { error } = await db.from('support_tickets').update({ status, assigned_to: ticket.assigned_to || user?.id }).eq('id', ticket.id);
    if (error) { toast({ title: 'Ticket status could not be updated', description: error.message, variant: 'destructive' }); return; }
    toast({ title: 'Ticket status updated' });
    await load();
  };
  const loadMessages = async (ticketId: string) => {
    const { data, error } = await db.from('support_ticket_messages').select('id,body,author_id,created_at').eq('ticket_id', ticketId).order('created_at', { ascending: true });
    if (error) { toast({ title: 'Ticket conversation could not load', description: error.message, variant: 'destructive' }); return; }
    setMessages(current => ({ ...current, [ticketId]: data || [] }));
  };
  const sendReply = async (ticketId: string) => {
    if (!user?.id || !replyText.trim()) return;
    const { error } = await db.from('support_ticket_messages').insert({ ticket_id: ticketId, author_id: user.id, body: replyText.trim(), is_internal: false });
    if (error) { toast({ title: 'Reply could not be sent', description: error.message, variant: 'destructive' }); return; }
    setReplyText(''); await loadMessages(ticketId); toast({ title: 'Reply added to ticket' });
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!migrationReady || !user?.id || !subject.trim() || !description.trim()) return;
    setSaving(true);
    const { data: createdTicket, error } = await db.from('support_tickets').insert({ requester_id: user.id, subject: subject.trim(), category, priority, description: description.trim() }).select('ticket_number').single();
    setSaving(false);
    if (error) { toast({ title: 'Ticket could not be submitted', description: error.message, variant: 'destructive' }); return; }
    setSubject(''); setDescription(''); setCategory('help'); setPriority('normal');
    toast({ title: 'Support ticket submitted', description: 'Reference: ' + (createdTicket?.ticket_number || 'pending') + '. Keep this reference for follow-up.' });
    await load();
  };
  const name = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ') || user?.email || 'Administrator';
  return <div className="space-y-6">
    <div><h2 className="text-2xl font-bold">IT & Support Centre</h2><p className="mt-1 text-sm text-muted-foreground">Get technical assistance, report an issue, or send an improvement suggestion. Track every request from submission to resolution.</p></div>
    <div className="grid gap-4 md:grid-cols-3">
      <Card><CardContent className="flex items-center gap-3 p-5"><span className="rounded-xl bg-violet-100 p-3 text-violet-800"><Headset className="h-5 w-5"/></span><div><p className="text-xs text-muted-foreground">IT Support Desk</p><p className="font-semibold">Bridgefort IT</p></div></CardContent></Card>
      <Card><CardContent className="flex items-center gap-3 p-5"><span className="rounded-xl bg-emerald-100 p-3 text-emerald-800"><Phone className="h-5 w-5"/></span><div><p className="text-xs text-muted-foreground">Call IT Support</p><a className="font-semibold underline" href="tel:07067318720">07067318720</a></div></CardContent></Card>
      <Card><CardContent className="flex items-center gap-3 p-5"><span className="rounded-xl bg-amber-100 p-3 text-amber-800"><Clock3 className="h-5 w-5"/></span><div><p className="text-xs text-muted-foreground">Ticket tracking</p><p className="font-semibold">Reference & status updates</p></div></CardContent></Card>
    </div>
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <Card><CardHeader><CardTitle className="flex items-center gap-2"><Ticket className="h-5 w-5"/> Submit a support ticket</CardTitle><CardDescription>Requests are linked to your signed-in account: {name}.</CardDescription>{!migrationReady&&<p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">Ticket tracking will activate after the database migration passes review and is safely enabled. You can call IT Support on 07067318720 in the meantime.</p>}</CardHeader><CardContent><form className="space-y-4" onSubmit={submit}>
        <div><Label htmlFor="support-subject">Subject</Label><Input id="support-subject" value={subject} onChange={e=>setSubject(e.target.value)} required maxLength={160} placeholder="Briefly describe the issue"/></div>
        <div className="grid gap-3 sm:grid-cols-2"><div><Label>Request type</Label><Select value={category} onValueChange={setCategory}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent><SelectItem value="inquiry">Inquiry</SelectItem><SelectItem value="complaint">Complaint</SelectItem><SelectItem value="help">Help / technical assistance</SelectItem><SelectItem value="suggestion">Suggestion</SelectItem></SelectContent></Select></div><div><Label>Priority</Label><Select value={priority} onValueChange={setPriority}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent><SelectItem value="low">Low</SelectItem><SelectItem value="normal">Normal</SelectItem><SelectItem value="high">High</SelectItem><SelectItem value="urgent">Urgent</SelectItem></SelectContent></Select></div></div>
        <div><Label htmlFor="support-description">Details</Label><Textarea id="support-description" value={description} onChange={e=>setDescription(e.target.value)} required minLength={10} maxLength={8000} rows={6} placeholder="Describe what happened, what you expected, the affected page/device, and any steps already tried."/></div>
        <Button type="submit" disabled={!migrationReady || saving || !subject.trim() || description.trim().length<10} className="w-full">{!migrationReady ? 'Ticket tracking awaiting activation' : saving ? 'Submitting…' : 'Submit support ticket'}</Button>
      </form></CardContent></Card>
      <Card><CardHeader><div className="flex flex-wrap items-center justify-between gap-2"><div><CardTitle className="flex items-center gap-2"><MessageSquare className="h-5 w-5"/> {isSupportAdmin ? 'Support ticket queue' : 'My support tickets'}</CardTitle><CardDescription>{isSupportAdmin ? 'Review incoming requests, respond and manage resolution status.' : 'Track your requests and their current status.'}</CardDescription></div><Button variant="outline" size="sm" onClick={()=>void load()} disabled={loading}><RefreshCw className="mr-2 h-4 w-4"/> Refresh</Button></div></CardHeader><CardContent className="space-y-3">
        <Select value={filter} onValueChange={setFilter}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">All statuses</SelectItem><SelectItem value="open">Open</SelectItem><SelectItem value="in_progress">In progress</SelectItem><SelectItem value="waiting_on_user">Waiting for you</SelectItem><SelectItem value="resolved">Resolved</SelectItem><SelectItem value="closed">Closed</SelectItem></SelectContent></Select>
        {loading ? <p className="py-8 text-center text-sm text-muted-foreground">Loading tickets…</p> : tickets.length === 0 ? <div className="rounded-xl border border-dashed p-8 text-center"><Lightbulb className="mx-auto mb-2 h-8 w-8 text-muted-foreground"/><p className="font-medium">No tickets to display</p><p className="mt-1 text-xs text-muted-foreground">Once the ticket database is enabled, submitted requests will appear here.</p></div> : tickets.map(ticket=><div key={ticket.id} className="rounded-xl border p-4"><div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-semibold">{ticket.subject}</p><p className="mt-1 text-xs text-muted-foreground">{ticket.ticket_number} · {format(new Date(ticket.created_at),'dd MMM yyyy, h:mm a')}</p></div><Badge variant={ticket.status==='resolved'?'default':'outline'}>{statusLabel[ticket.status] || ticket.status}</Badge></div><div className="mt-2 flex flex-wrap gap-2 text-xs text-muted-foreground"><span className="capitalize">{ticket.category}</span><span>•</span><span className="capitalize">{ticket.priority} priority</span></div><button type="button" className="mt-3 text-sm font-semibold text-primary underline" onClick={()=>{const next=expanded===ticket.id?null:ticket.id;setExpanded(next);setReplyText('');if(next)void loadMessages(ticket.id);}}>{expanded===ticket.id?'Hide conversation':'View conversation'}</button>{expanded===ticket.id&&<div className="mt-3 space-y-3"><p className="whitespace-pre-wrap rounded-lg bg-muted/50 p-3 text-sm">{ticket.description}</p>{isSupportAdmin&&<div className="flex flex-wrap items-center gap-2"><span className="text-xs font-semibold text-muted-foreground">Manage status</span><Select value={ticket.status} onValueChange={value=>void updateStatus(ticket,value)}><SelectTrigger className="w-44"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="open">Open</SelectItem><SelectItem value="in_progress">In progress</SelectItem><SelectItem value="waiting_on_user">Waiting for user</SelectItem><SelectItem value="resolved">Resolved</SelectItem><SelectItem value="closed">Closed</SelectItem></SelectContent></Select></div>}<div className="space-y-2"><p className="text-xs font-semibold">Conversation</p>{(messages[ticket.id] || []).map(message=><div key={message.id} className="rounded-lg border bg-background p-3 text-sm"><p className="whitespace-pre-wrap">{message.body}</p><p className="mt-1 text-[11px] text-muted-foreground">{message.author_id===user?.id?'You':'Support team'} · {format(new Date(message.created_at),'dd MMM yyyy, h:mm a')}</p></div>)}<div className="space-y-2"><Textarea value={expanded===ticket.id?replyText:''} onChange={e=>setReplyText(e.target.value)} rows={2} maxLength={8000} placeholder="Add a reply or provide the requested information…"/><Button size="sm" onClick={()=>void sendReply(ticket.id)} disabled={!replyText.trim()}>Send reply</Button></div></div></div>}</div>)}
      </CardContent></Card>
    </div>
    <Card><CardHeader><CardTitle className="flex items-center gap-2"><CheckCircle2 className="h-5 w-5"/> What to expect</CardTitle></CardHeader><CardContent className="grid gap-4 text-sm sm:grid-cols-2"><div><p className="font-semibold">1. Acknowledge</p><p className="text-muted-foreground">Your request receives a unique ticket reference and is queued for review.</p></div><div><p className="font-semibold">2. Assigned</p><p className="text-muted-foreground">IT Support reviews the request, sets priority and records progress.</p></div><div><p className="font-semibold">3. Updates</p><p className="text-muted-foreground">Status and support responses are recorded against the ticket.</p></div><div><p className="font-semibold">4. Resolution</p><p className="text-muted-foreground">The ticket is marked resolved or closed after the issue is addressed.</p></div></CardContent></Card>
    <Card><CardHeader><CardTitle className="flex items-center gap-2"><AlertTriangle className="h-5 w-5"/> Before submitting a ticket</CardTitle><CardDescription>These checks can help resolve common workplace technology issues faster.</CardDescription></CardHeader><CardContent className="grid gap-4 text-sm sm:grid-cols-2"><div><p className="font-semibold">Sign-in and access</p><p className="text-muted-foreground">Confirm your account email, check your connection, and record the exact error shown. Never share your password or one-time code.</p></div><div><p className="font-semibold">Uploads and documents</p><p className="text-muted-foreground">Check the file type and size, keep the page open during upload, and note whether the issue happens on mobile or desktop.</p></div><div><p className="font-semibold">Menus and display</p><p className="text-muted-foreground">Refresh once, confirm your browser is current, and include the page name and the menu item that did not respond.</p></div><div><p className="font-semibold">Network and performance</p><p className="text-muted-foreground">Try a stable connection and include the approximate time, device type and browser when reporting slow or interrupted service.</p></div></CardContent></Card>
  </div>;
};
export default AdminITSupport;
