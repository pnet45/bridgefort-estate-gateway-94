import React, { useCallback, useEffect, useState } from 'react';
import { format } from 'date-fns';
import { Headset, MessageSquare, RefreshCw, Send, Ticket } from 'lucide-react';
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

type TicketRow = {
  id: string;
  ticket_number: string;
  subject: string;
  category: string;
  description: string;
  priority: string;
  status: string;
  created_at: string;
  updated_at: string;
};
type TicketMessage = { id: string; body: string; author_id: string; created_at: string; is_internal: boolean };
const db = supabase as any;
const statusLabel: Record<string, string> = {
  open: 'Open',
  in_progress: 'In progress',
  waiting_on_user: 'Waiting for your response',
  resolved: 'Resolved',
  closed: 'Closed',
};

const CustomerSupportTab: React.FC = () => {
  const { user } = useAuth();
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [messages, setMessages] = useState<Record<string, TicketMessage[]>>({});
  const [expanded, setExpanded] = useState<string | null>(null);
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('inquiry');
  const [priority, setPriority] = useState('normal');
  const [description, setDescription] = useState('');
  const [replyText, setReplyText] = useState('');
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [available, setAvailable] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadTickets = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    let query = db.from('support_tickets')
      .select('id,ticket_number,subject,category,description,priority,status,created_at,updated_at')
      .eq('requester_id', user.id)
      .order('created_at', { ascending: false })
      .limit(100);
    if (filter !== 'all') query = query.eq('status', filter);
    const { data, error } = await query;
    setAvailable(!error);
    if (error) {
      setTickets([]);
      toast({ title: 'Support is temporarily unavailable', description: 'Please try again later or contact Bridgefort through the Contact page.', variant: 'destructive' });
    } else {
      setTickets((data || []) as TicketRow[]);
    }
    setLoading(false);
  }, [user?.id, filter]);

  useEffect(() => { void loadTickets(); }, [loadTickets]);

  const loadMessages = async (ticketId: string) => {
    const { data, error } = await db.from('support_ticket_messages')
      .select('id,body,author_id,created_at,is_internal')
      .eq('ticket_id', ticketId)
      .order('created_at', { ascending: true });
    if (error) {
      toast({ title: 'Conversation could not be loaded', description: error.message, variant: 'destructive' });
      return;
    }
    setMessages(current => ({ ...current, [ticketId]: (data || []) as TicketMessage[] }));
  };

  const submitTicket = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user?.id || !subject.trim() || description.trim().length < 10) return;
    setSaving(true);
    const { data, error } = await db.from('support_tickets')
      .insert({ requester_id: user.id, subject: subject.trim(), category, priority, description: description.trim() })
      .select('ticket_number')
      .single();
    setSaving(false);
    if (error) {
      toast({ title: 'Your request could not be submitted', description: error.message, variant: 'destructive' });
      return;
    }
    setSubject('');
    setDescription('');
    setCategory('inquiry');
    setPriority('normal');
    toast({ title: 'Support request submitted', description: `Reference: ${data?.ticket_number || 'pending'}` });
    await loadTickets();
  };

  const sendReply = async (ticketId: string) => {
    if (!user?.id || !replyText.trim()) return;
    const { error } = await db.from('support_ticket_messages')
      .insert({ ticket_id: ticketId, author_id: user.id, body: replyText.trim(), is_internal: false });
    if (error) {
      toast({ title: 'Reply could not be sent', description: error.message, variant: 'destructive' });
      return;
    }
    setReplyText('');
    await loadMessages(ticketId);
    toast({ title: 'Reply sent' });
  };

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-violet-200 bg-white p-5 shadow-sm dark:border-violet-900 dark:bg-slate-950 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="rounded-xl bg-violet-100 p-3 text-violet-800 dark:bg-violet-950 dark:text-violet-200"><Headset className="h-6 w-6" /></span>
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">Bridgefort Customer Support</h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Send an enquiry, report a concern or request assistance. Your requests and replies stay linked to your Bridgefort account.</p>
          </div>
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Ticket className="h-5 w-5" /> Submit a request</CardTitle>
            <CardDescription>Include enough detail for the right team to help you.</CardDescription>
          </CardHeader>
          <CardContent>
            {!available && <p className="mb-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100">Online ticketing is not available at the moment. Please use the Contact page while we restore the service.</p>}
            <form className="space-y-4" onSubmit={submitTicket}>
              <div className="space-y-1.5">
                <Label htmlFor="customer-support-subject">Subject</Label>
                <Input id="customer-support-subject" value={subject} onChange={event => setSubject(event.target.value)} maxLength={160} required placeholder="What do you need help with?" />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Request type</Label>
                  <Select value={category} onValueChange={setCategory}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="inquiry">Enquiry</SelectItem>
                      <SelectItem value="complaint">Complaint</SelectItem>
                      <SelectItem value="help">Technical help</SelectItem>
                      <SelectItem value="suggestion">Suggestion</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Priority</Label>
                  <Select value={priority} onValueChange={setPriority}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="low">Low</SelectItem>
                      <SelectItem value="normal">Normal</SelectItem>
                      <SelectItem value="high">High</SelectItem>
                      <SelectItem value="urgent">Urgent</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="customer-support-description">Details</Label>
                <Textarea id="customer-support-description" value={description} onChange={event => setDescription(event.target.value)} rows={6} minLength={10} maxLength={8000} required placeholder="Tell us what happened, which property, booking or service it concerns, and how we can help." />
              </div>
              <Button type="submit" className="w-full" disabled={!available || saving || !subject.trim() || description.trim().length < 10}>
                {saving ? 'Submitting…' : 'Submit support request'}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2"><MessageSquare className="h-5 w-5" /> My support requests</CardTitle>
                <CardDescription>Track progress and reply to the support team.</CardDescription>
              </div>
              <Button variant="outline" size="sm" onClick={() => void loadTickets()} disabled={loading}><RefreshCw className="mr-2 h-4 w-4" /> Refresh</Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <Select value={filter} onValueChange={setFilter}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All requests</SelectItem>
                <SelectItem value="open">Open</SelectItem>
                <SelectItem value="in_progress">In progress</SelectItem>
                <SelectItem value="waiting_on_user">Waiting for my response</SelectItem>
                <SelectItem value="resolved">Resolved</SelectItem>
                <SelectItem value="closed">Closed</SelectItem>
              </SelectContent>
            </Select>
            {loading ? <p className="py-8 text-center text-sm text-muted-foreground">Loading your requests…</p> :
              tickets.length === 0 ? <div className="rounded-xl border border-dashed p-8 text-center"><Ticket className="mx-auto mb-2 h-8 w-8 text-muted-foreground" /><p className="font-medium">No support requests yet</p><p className="mt-1 text-xs text-muted-foreground">Requests you submit will appear here with a reference and status.</p></div> :
              tickets.map(ticket => (
                <article key={ticket.id} className="rounded-xl border border-border p-3 sm:p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground">{ticket.subject}</p>
                      <p className="mt-1 text-xs text-muted-foreground">{ticket.ticket_number} · {format(new Date(ticket.created_at), 'dd MMM yyyy, h:mm a')}</p>
                    </div>
                    <Badge variant={ticket.status === 'resolved' ? 'default' : 'outline'}>{statusLabel[ticket.status] || ticket.status}</Badge>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground"><span className="capitalize">{ticket.category}</span> · <span className="capitalize">{ticket.priority} priority</span></p>
                  <button type="button" className="mt-3 min-h-9 text-sm font-semibold text-primary underline" onClick={() => { const next = expanded === ticket.id ? null : ticket.id; setExpanded(next); setReplyText(''); if (next) void loadMessages(ticket.id); }}>
                    {expanded === ticket.id ? 'Hide conversation' : 'View conversation'}
                  </button>
                  {expanded === ticket.id && (
                    <div className="mt-3 space-y-3">
                      <p className="whitespace-pre-wrap rounded-lg bg-muted/50 p-3 text-sm">{ticket.description}</p>
                      <div className="space-y-2">
                        {(messages[ticket.id] || []).map(message => (
                          <div key={message.id} className="rounded-lg border border-border bg-background p-3 text-sm">
                            <p className="whitespace-pre-wrap">{message.body}</p>
                            <p className="mt-1 text-[11px] text-muted-foreground">{message.author_id === user?.id ? 'You' : 'Bridgefort Support'} · {format(new Date(message.created_at), 'dd MMM yyyy, h:mm a')}</p>
                          </div>
                        ))}
                        <Textarea value={replyText} onChange={event => setReplyText(event.target.value)} rows={2} maxLength={8000} placeholder="Add information or reply to the support team…" />
                        <Button size="sm" onClick={() => void sendReply(ticket.id)} disabled={!replyText.trim()}><Send className="mr-2 h-4 w-4" /> Send reply</Button>
                      </div>
                    </div>
                  )}
                </article>
              ))
            }
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default CustomerSupportTab;
