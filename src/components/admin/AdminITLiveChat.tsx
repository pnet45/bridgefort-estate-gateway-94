import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/auth';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Badge } from '@/components/ui/badge';
import { MessageCircle, Send, ShieldCheck, Headset, RefreshCw } from 'lucide-react';
import { toast } from '@/hooks/use-toast';
import { format } from 'date-fns';

type Conversation = { id: string; requester_id: string; subject: string; status: string; assigned_to: string | null; created_at: string; updated_at: string };
type LiveMessage = { id: string; conversation_id: string; sender_id: string; body: string; created_at: string };
const db = supabase as any;

const AdminITLiveChat: React.FC = () => {
  const { user } = useAuth();
  const [isSupportAgent, setIsSupportAgent] = useState(false);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<LiveMessage[]>([]);
  const [message, setMessage] = useState('');
  const [subject, setSubject] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  const loadConversations = useCallback(async () => {
    if (!user?.id) return;
    const { data, error } = await db.from('support_live_conversations')
      .select('id,requester_id,subject,status,assigned_to,created_at,updated_at')
      .order('updated_at', { ascending: false }).limit(100);
    if (error) { toast({ title: 'Live chat is not enabled yet', description: 'The private live-chat migration must be reviewed and activated first.', variant: 'destructive' }); setConversations([]); return; }
    setConversations((data || []) as Conversation[]);
    setSelectedId(current => current && (data || []).some((item: Conversation) => item.id === current) ? current : ((data || [])[0]?.id ?? null));
  }, [user?.id]);

  useEffect(() => {
    let active = true;
    if (!user?.id) return;
    (async () => {
      const { data, error } = await supabase.rpc('is_live_chat_support_agent', { _user_id: user.id });
      if (!active) return;
      setIsSupportAgent(!error && data === true);
      await loadConversations();
      if (active) setLoading(false);
    })();
    return () => { active = false; };
  }, [user?.id, loadConversations]);

  useEffect(() => {
    if (!user?.id) return;
    const channel = supabase.channel('bridgefort-it-live-chat-' + user.id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'support_live_conversations' }, () => { void loadConversations(); })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'support_live_messages' }, payload => {
        const incoming = payload.new as LiveMessage;
        if (incoming.conversation_id === selectedId) {
          setMessages(current => current.some(item => item.id === incoming.id) ? current : [...current, incoming]);
        }
        void loadConversations();
      }).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [user?.id, selectedId, loadConversations]);

  useEffect(() => {
    let active = true;
    if (!selectedId) { setMessages([]); return; }
    (async () => {
      const { data, error } = await db.from('support_live_messages').select('id,conversation_id,sender_id,body,created_at')
        .eq('conversation_id', selectedId).order('created_at', { ascending: true }).limit(300);
      if (!active) return;
      if (error) { toast({ title: 'Chat messages could not load', description: error.message, variant: 'destructive' }); return; }
      setMessages((data || []) as LiveMessage[]);
    })();
    return () => { active = false; };
  }, [selectedId]);

  const startChat = async () => {
    if (!user?.id || !subject.trim()) return;
    const { data, error } = await db.from('support_live_conversations').insert({ requester_id: user.id, subject: subject.trim() })
      .select('id,requester_id,subject,status,assigned_to,created_at,updated_at').single();
    if (error) { toast({ title: 'Could not start live chat', description: error.message, variant: 'destructive' }); return; }
    setSubject('');
    setSelectedId(data.id);
    await loadConversations();
  };

  const sendMessage = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user?.id || !selectedId || !message.trim()) return;
    setSending(true);
    const body = message.trim();
    const { error } = await db.from('support_live_messages').insert({ conversation_id: selectedId, sender_id: user.id, body });
    setSending(false);
    if (error) { toast({ title: 'Message not sent', description: error.message, variant: 'destructive' }); return; }
    setMessage('');
  };

  const selected = conversations.find(item => item.id === selectedId);
  return <Card className="overflow-hidden border-violet-200 shadow-lg shadow-violet-950/5">
    <CardHeader className="border-b bg-violet-50/70 dark:bg-violet-950/20">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><CardTitle className="flex items-center gap-2"><MessageCircle className="h-5 w-5"/> Private IT Live Chat</CardTitle><CardDescription>One-to-one support routed only to the IT Support department and Global Admin.</CardDescription></div><Badge variant="outline" className="gap-1"><ShieldCheck className="h-3.5 w-3.5"/> Restricted access</Badge></div>
    </CardHeader>
    <CardContent className="grid gap-0 p-0 md:grid-cols-[minmax(13rem,.7fr)_minmax(0,1.3fr)]">
      <div className="border-b p-4 md:border-b-0 md:border-r">
        {isSupportAgent ? <><p className="mb-3 flex items-center gap-2 text-sm font-semibold"><Headset className="h-4 w-4"/> IT Support queue</p>{conversations.length ? <div className="max-h-64 space-y-2 overflow-y-auto">{conversations.map(item => <button type="button" key={item.id} onClick={() => setSelectedId(item.id)} className={'w-full rounded-xl border p-3 text-left text-sm ' + (selectedId === item.id ? 'border-violet-500 bg-violet-50 dark:bg-violet-950/40' : 'hover:bg-muted/50')}><span className="block font-semibold">{item.subject}</span><span className="mt-1 block text-xs text-muted-foreground">{item.status.replace('_',' ')} · {format(new Date(item.updated_at), 'dd MMM, h:mm a')}</span></button>)}</div> : <p className="text-sm text-muted-foreground">No live conversations yet.</p>}</> : <><p className="mb-2 text-sm font-semibold">Start a conversation</p><p className="mb-3 text-xs text-muted-foreground">Your messages are private to your account and the authorised support team.</p><Input value={subject} onChange={event => setSubject(event.target.value)} placeholder="What do you need help with?" maxLength={160}/><Button className="mt-3 w-full" onClick={() => void startChat()} disabled={!subject.trim()}>Start live chat</Button></>}
      </div>
      <div className="flex min-h-[22rem] flex-col p-4">
        <div className="mb-3 flex items-center justify-between gap-2"><p className="text-sm font-semibold">{selected ? selected.subject : 'No conversation selected'}</p><Button type="button" variant="ghost" size="icon" onClick={() => void loadConversations()} aria-label="Refresh chat queue"><RefreshCw className="h-4 w-4"/></Button></div>
        {loading ? <p className="py-8 text-center text-sm text-muted-foreground">Connecting to IT Support…</p> : selected ? <><ScrollArea className="mb-3 h-64 rounded-xl border p-3"><div className="space-y-3">{messages.map(item => <div key={item.id} className={'max-w-[88%] rounded-xl px-3 py-2 text-sm ' + (item.sender_id === user?.id ? 'ml-auto bg-primary text-primary-foreground' : 'bg-muted')}><p className="whitespace-pre-wrap break-words">{item.body}</p><p className="mt-1 text-[10px] opacity-70">{item.sender_id === user?.id ? 'You' : isSupportAgent ? 'Requester / Support' : 'IT Support'} · {format(new Date(item.created_at), 'h:mm a')}</p></div>)}</div></ScrollArea><form onSubmit={sendMessage} className="flex gap-2"><Input value={message} onChange={event => setMessage(event.target.value)} placeholder="Write a message…" maxLength={8000}/><Button type="submit" size="icon" disabled={!message.trim() || sending} aria-label="Send live chat message"><Send className="h-4 w-4"/></Button></form></> : <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed p-6 text-center"><MessageCircle className="mb-2 h-8 w-8 text-muted-foreground"/><p className="text-sm font-medium">{isSupportAgent ? 'Select a conversation' : 'No active chat'}</p><p className="mt-1 text-xs text-muted-foreground">{isSupportAgent ? 'Incoming requests from staff appear in your restricted queue.' : 'Start a new live chat to connect with IT Support.'}</p></div>}
      </div>
    </CardContent>
  </Card>;
};
export default AdminITLiveChat;
