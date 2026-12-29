import React, { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Settings2, Eye, Save } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

const DEFAULT_SUBJECT = 'We have received your message';
const DEFAULT_MESSAGE = 'Thank you for contacting Bridgefort Homes Development Ltd.\n\nWe appreciate your message and confirm that it has been received. Our team is currently reviewing your enquiry and will get back to you within 24 hours.\n\nKind regards,\nBridgefort Homes Development Ltd';

export default function GmailAutoAckSettings({ mailboxEmail }: { mailboxEmail: string }) {
  const [open, setOpen] = useState(false);
  const [subject, setSubject] = useState(DEFAULT_SUBJECT);
  const [message, setMessage] = useState(DEFAULT_MESSAGE);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!open || !mailboxEmail) return;
    let live = true;
    setLoading(true);
    supabase.functions.invoke('gmail-auto-ack-settings', { body: { mailboxEmail } })
      .then(({ data, error }) => {
        if (!live) return;
        if (error || !data?.success) throw new Error(data?.error || error?.message || 'Could not load responder settings');
        setSubject(data.subject || DEFAULT_SUBJECT);
        setMessage(data.message || DEFAULT_MESSAGE);
      })
      .catch((error: any) => toast.error(error.message || 'Could not load responder settings'))
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [open, mailboxEmail]);
  const save = async () => {
    setSaving(true);
    try {
      const { data, error } = await supabase.functions.invoke('gmail-auto-ack-settings', { body: { mailboxEmail, subject, message } });
      if (error || !data?.success) throw new Error(data?.error || error?.message || 'Could not save responder settings');
      toast.success('Gmail acknowledgement message saved. Sending status was not changed.');
      setOpen(false);
    } catch (error: any) {
      toast.error(error.message || 'Could not save responder settings');
    } finally { setSaving(false); }
  };
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild><Button size="sm" variant="outline" className="h-8 rounded-lg px-2.5 text-xs"><Settings2 className="mr-1 h-3.5 w-3.5" />Reply settings</Button></DialogTrigger>
    <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
      <DialogHeader>
        <DialogTitle>Gmail automatic acknowledgement</DialogTitle>
        <DialogDescription>Configure the reply for {mailboxEmail}. Saving this message does not enable automatic sending.</DialogDescription>
      </DialogHeader>
      {loading ? <p className="py-8 text-center text-sm text-muted-foreground">Loading settings…</p> : <div className="space-y-4">
        <div className="space-y-2"><label className="text-sm font-medium">Reply subject</label><Input value={subject} maxLength={180} onChange={event => setSubject(event.target.value)} /><p className="text-xs text-muted-foreground">Up to 180 characters.</p></div>
        <div className="space-y-2"><label className="text-sm font-medium">Reply message</label><Textarea value={message} onChange={event => setMessage(event.target.value)} rows={8} maxLength={5000} className="min-h-40" /><p className="text-xs text-muted-foreground">{message.length}/5000 characters. Line breaks are preserved in the branded email.</p></div>
        <div className="rounded-xl border bg-muted/40 p-4"><div className="mb-2 flex items-center gap-2 text-sm font-semibold"><Eye className="h-4 w-4" />Preview</div><p className="mb-3 text-sm font-semibold">{subject || 'Subject preview'}</p><p className="whitespace-pre-wrap text-sm leading-6">{message || 'Your message preview will appear here.'}</p><p className="mt-4 text-xs text-muted-foreground">The sent email will use Bridgefort’s branded email layout and “Explore Our Properties” button.</p></div>
        <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button onClick={save} disabled={saving || !subject.trim() || !message.trim()}><Save className="mr-2 h-4 w-4" />{saving ? 'Saving…' : 'Save message'}</Button></div>
      </div>}
    </DialogContent>
  </Dialog>;
}
