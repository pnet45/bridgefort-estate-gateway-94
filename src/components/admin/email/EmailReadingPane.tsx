import React, { useState } from 'react';
import DOMPurify from 'dompurify';

const SANITIZE_CONFIG = {
  ALLOWED_TAGS: ['p','h1','h2','h3','h4','h5','h6','ul','ol','li','strong','em','a','img','span','br','div','table','thead','tbody','tr','td','th','blockquote','code','pre','hr'],
  ALLOWED_ATTR: ['href','src','alt','title','class','style','target','rel'],
  FORBID_TAGS: ['script','style','iframe','object','embed','form','input'],
  FORBID_ATTR: ['onerror','onload','onclick','onmouseover'],
};

const sanitizeHtml = (dirty: string) => DOMPurify.sanitize(dirty || '', SANITIZE_CONFIG);
const escapeHtml = (s: string) => String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
import { format } from 'date-fns';
import { Button } from '@/components/ui/button';
import RichTextEditor from '@/components/editor/RichTextEditor';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { toast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import {
  Reply, ReplyAll, Forward, Star, Archive, Trash2, ArrowLeft,
  Clock, Paperclip, User, Send, RefreshCw, MailOpen, Download,
  Maximize2, Minimize2, Printer, MoreVertical, Eye, Share2
} from 'lucide-react';
import { UnifiedEmail } from './EmailListItem';

interface EmailReadingPaneProps {
  email: UnifiedEmail | null;
  threadEmails?: UnifiedEmail[];
  onBack: () => void;
  onReply: (email: UnifiedEmail, subject: string, body: string) => Promise<{ success: boolean; error?: string }>;
  onForward: (email: UnifiedEmail, to: string, subject: string, body: string) => Promise<{ success: boolean; error?: string }>;
  onStar: (email: UnifiedEmail) => void;
  onArchive: (email: UnifiedEmail) => void;
  onDelete: (email: UnifiedEmail) => void;
  onMarkRead: (email: UnifiedEmail) => void;
  sending: boolean;
  isFullView?: boolean;
  onToggleFullView?: () => void;
  currentUserId?: string;
  readOnly?: boolean;
}

type ReplyMode = null | 'reply' | 'reply-all' | 'forward';

const SOURCE_LABELS: Record<string, string> = {
  gmail: 'Gmail account',
  resend: 'Department mailbox',
  contact_form: 'Website enquiry',
  email_log: 'My account mail',
  draft: 'Saved draft',
  travel_booking: 'Travel booking',
  compose: 'Sent from Email Center',
};
const sourceLabel = (source: string) => SOURCE_LABELS[source] || source.replace(/_/g, ' ');

const EmailReadingPane: React.FC<EmailReadingPaneProps> = ({
  email, threadEmails, onBack, onReply, onForward, onStar, onArchive, onDelete, onMarkRead, sending,
  isFullView, onToggleFullView, currentUserId, readOnly = false
}) => {
  const [mode, setMode] = useState<ReplyMode>(null);
  const [replyBody, setReplyBody] = useState('');
  const isReplyBodyEmpty = replyBody.replace(/<[^>]*>/g, '').trim().length === 0;
  const [forwardTo, setForwardTo] = useState('');
  const [replySubject, setReplySubject] = useState('');
  const [previewAttachment, setPreviewAttachment] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareTargets, setShareTargets] = useState<Array<{ user_id: string; display_name: string; email: string }>>([]);
  const [sharedWith, setSharedWith] = useState<string[]>([]);
  const [originalSharedWith, setOriginalSharedWith] = useState<string[]>([]);
  const [shareLoading, setShareLoading] = useState(false);
  const [shareSaving, setShareSaving] = useState(false);

  if (!email) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-muted-foreground">
        <MailOpen className="h-16 w-16 mb-4 opacity-30" />
        <p className="text-lg">Select an email to read</p>
      </div>
    );
  }

  const openShareDialog = async () => {
    const emailId = email._original?.id;
    if (!emailId || email._original?.gmail_owner_user_id !== currentUserId) {
      toast({ title: 'Only the Gmail message owner can manage sharing', variant: 'destructive' } as any);
      return;
    }
    setShareLoading(true);
    setShareOpen(true);
    try {
      const [{ data: targets, error: targetError }, { data: shares, error: shareError }] = await Promise.all([
        (supabase.rpc as any)('get_admin_email_share_targets', { _email_id: emailId }),
        (supabase.from as any)('admin_email_shares').select('shared_with_user_id').eq('email_id', emailId),
      ]);
      if (targetError) throw targetError;
      if (shareError) throw shareError;
      const ids = (shares || []).map((row: any) => String(row.shared_with_user_id));
      setShareTargets((targets || []) as Array<{ user_id: string; display_name: string; email: string }>);
      setSharedWith(ids);
      setOriginalSharedWith(ids);
    } catch (error: any) {
      toast({ title: error.message || 'Could not load sharing permissions', variant: 'destructive' } as any);
      setShareOpen(false);
    } finally {
      setShareLoading(false);
    }
  };

  const saveShareChanges = async () => {
    const emailId = email._original?.id;
    const ownerUserId = email._original?.gmail_owner_user_id;
    if (!emailId || !ownerUserId || ownerUserId !== currentUserId) return;
    setShareSaving(true);
    try {
      const additions = sharedWith.filter(id => !originalSharedWith.includes(id));
      const removals = originalSharedWith.filter(id => !sharedWith.includes(id));
      if (additions.length) {
        const { error } = await (supabase.from as any)('admin_email_shares').insert(
          additions.map(shared_with_user_id => ({ email_id: emailId, owner_user_id: ownerUserId, shared_with_user_id }))
        );
        if (error) throw error;
      }
      if (removals.length) {
        const { error } = await (supabase.from as any)('admin_email_shares').delete()
          .eq('email_id', emailId).in('shared_with_user_id', removals);
        if (error) throw error;
      }
      setOriginalSharedWith(sharedWith);
      toast({ title: 'Gmail sharing permissions updated' } as any);
      setShareOpen(false);
    } catch (error: any) {
      toast({ title: error.message || 'Could not update sharing permissions', variant: 'destructive' } as any);
    } finally {
      setShareSaving(false);
    }
  };

  const handleReply = () => {
    setMode('reply');
    setReplySubject(`Re: ${email.subject}`);
    setReplyBody('');
  };
  const handleReplyAll = () => {
    setMode('reply-all');
    setReplySubject(`Re: ${email.subject}`);
    setReplyBody('');
  };
  const handleForward = () => {
    setMode('forward');
    setReplySubject(`Fwd: ${email.subject}`);
    setReplyBody(`\n\n---------- Forwarded message ----------\nFrom: ${email.from_name || email.from_email}\nDate: ${format(new Date(email.created_at), 'PPp')}\nSubject: ${email.subject}\n\n${email.body}`);
    setForwardTo('');
  };

  const handleSend = async () => {
    if (mode === 'reply' || mode === 'reply-all') {
      const result = await onReply(email, replySubject, replyBody);
      if (result.success) { setMode(null); setReplyBody(''); }
    } else if (mode === 'forward') {
      const result = await onForward(email, forwardTo, replySubject, replyBody);
      if (result.success) { setMode(null); setReplyBody(''); setForwardTo(''); }
    }
  };

  const handlePrint = () => {
    const printWindow = window.open('', '_blank');
    if (printWindow) {
      const safeSubject = escapeHtml(email.subject);
      const safeFromName = escapeHtml(email.from_name || email.from_email);
      const safeFromEmail = escapeHtml(email.from_email);
      const safeToName = escapeHtml(email.to_name || email.to_email);
      const safeDate = escapeHtml(format(new Date(email.created_at), 'PPpp'));
      const safeCc = escapeHtml(email.cc_email || '');
      const safeBcc = escapeHtml(email.bcc_email || '');
      const safeBody = email.html
        ? sanitizeHtml(email.html)
        : `<pre>${escapeHtml(email.body || '')}</pre>`;
      printWindow.document.write(`
        <html><head><title>${safeSubject}</title></head><body>
        <h2>${safeSubject}</h2>
        <p><strong>From:</strong> ${safeFromName} &lt;${safeFromEmail}&gt;</p>
        <p><strong>To:</strong> ${safeToName}</p>
        ${safeCc ? "<p><strong>Cc:</strong> " + safeCc + "</p>" : ""}
        ${safeBcc ? "<p><strong>Bcc:</strong> " + safeBcc + "</p>" : ""}
        <p><strong>Date:</strong> ${safeDate}</p>
        <hr/>
        ${safeBody}
        </body></html>
      `);
      printWindow.document.close();
      printWindow.print();
    }
  };

  const allEmails = threadEmails && threadEmails.length > 1 ? threadEmails : [email];

  // Extract attachments from original email data
  const attachments = email._original?.attachments || [];

  const downloadBlob = (base64: string, mimeType: string, filename: string) => {
    const byteChars = atob(base64);
    const byteNumbers = new Uint8Array(byteChars.length);
    for (let i = 0; i < byteChars.length; i++) {
      byteNumbers[i] = byteChars.charCodeAt(i);
    }
    const blob = new Blob([byteNumbers], { type: mimeType });
    const blobUrl = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    setTimeout(() => {
      document.body.removeChild(link);
      window.URL.revokeObjectURL(blobUrl);
    }, 1000);
  };

  const handleDownloadAttachment = async (attachment: any) => {
    const filename = attachment.filename || attachment.name || 'attachment';
    const mimeType = attachment.content_type || 'application/octet-stream';

    try {
      // Gmail attachments are fetched through the owner's exact connected
      // Google identity, with server-side message ownership / share checks.
      if (email.source === 'gmail') {
        const original = email._original;
        const emailId = original?.id;
        const messageId = original?.external_ref;
        const mailboxEmail = email.account_email || original?.account_email;
        if (!emailId || !messageId || !mailboxEmail) {
          throw new Error('This Gmail attachment is missing its private message reference. Re-sync the message and try again.');
        }
        toast({ title: 'Downloading Gmail attachment...' } as any);
        const { data: response, error } = await supabase.functions.invoke('gmail-sync', {
          body: { action: 'get-attachment', emailId, messageId, attachmentId: attachment.id, mailboxEmail },
        });
        if (error || !response?.success) throw new Error(error?.message || response?.error || 'Gmail attachment access was denied');
        const encoded = String(response.data?.data || response.data?.content || '').replace(/-/g, '+').replace(/_/g, '/');
        if (!encoded) throw new Error('Google returned an empty attachment');
        const padded = encoded + '='.repeat((4 - encoded.length % 4) % 4);
        downloadBlob(padded, mimeType, filename);
        return;
      }

      // Preferred path: attachments mirrored into the private
      // `email-attachments` bucket. They are admin-only, so we mint a
      // short-lived signed URL instead of relying on a public URL.
      const storagePath = attachment.storage_path;
      if (storagePath) {
        toast({ title: 'Downloading attachment...' } as any);
        const { data: signed, error: signErr } = await supabase.storage
          .from('email-attachments')
          .createSignedUrl(storagePath, 60);
        if (!signErr && signed?.signedUrl) {
          const response = await fetch(signed.signedUrl);
          if (response.ok) {
            const blob = await response.blob();
            const blobUrl = window.URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = blobUrl;
            link.download = filename;
            link.style.display = 'none';
            document.body.appendChild(link);
            link.click();
            setTimeout(() => {
              document.body.removeChild(link);
              window.URL.revokeObjectURL(blobUrl);
            }, 1000);
            return;
          }
        }
        console.error('Signed URL error:', signErr);
      }

      // Legacy fallback for older rows saved before attachments were mirrored
      // into Storage: proxy through the Resend API via the edge function.
      const emailId = email._original?.external_ref || email._original?.id;
      if (attachment.id && emailId) {
        toast({ title: 'Downloading attachment...' } as any);
        const { data, error } = await supabase.functions.invoke('resend-receive-emails', {
          body: { action: 'get-attachment', emailId, attachmentId: attachment.id },
        });
        if (!error && data?.success && data?.data) {
          const content = data.data.content || (typeof data.data === 'string' ? data.data : null);
          if (content) {
            downloadBlob(content, data.data.content_type || mimeType, filename);
            return;
          }
        }
        if (error) console.error('Edge function error:', error);
      }

      toast({ title: 'No download source available for this attachment', variant: 'destructive' } as any);
    } catch (error) {
      console.error('Download error:', error);
      toast({ title: 'Download failed', variant: 'destructive' } as any);
    }
  };

  const isPreviewable = (filename: string) => {
    const ext = filename?.toLowerCase().split('.').pop();
    return ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'pdf'].includes(ext || '');
  };

  const content = (
    <div className={`email-reading-pane admin-skeuo-panel flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden ${isFullView ? "email-reading-pane-full w-full max-w-full" : ""}`}>
      {/* Toolbar */}
      <div className="flex min-w-0 items-center gap-1 px-2 py-2 border-b border-black/5 shrink-0 flex-wrap bg-white/30 sm:px-3">
        <Button variant="secondary" size="icon" className="h-8 w-8 shrink-0 rounded-lg bg-slate-200 p-0 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700" onClick={onBack} title="Back">
          <ArrowLeft className="h-4 w-4" />
        </Button>
        {!readOnly && <>
          <Button variant="secondary" size="icon" className="h-8 w-8 shrink-0 rounded-lg bg-slate-200 p-0 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700" onClick={() => onArchive(email)} title="Archive">
            <Archive className="h-4 w-4" />
          </Button>
          <Button variant="secondary" size="icon" className="h-8 w-8 shrink-0 rounded-lg bg-slate-200 p-0 text-destructive hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700" onClick={() => onDelete(email)} title="Delete">
            <Trash2 className="h-4 w-4" />
          </Button>
          <Button variant="secondary" size="icon" className="h-8 w-8 shrink-0 rounded-lg bg-slate-200 p-0 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700" onClick={() => onMarkRead(email)} title="Mark as read/unread">
            <MailOpen className="h-4 w-4" />
          </Button>
        </>}
        <Button variant="secondary" size="icon" className="h-8 w-8 shrink-0 rounded-lg bg-slate-200 p-0 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700" onClick={handlePrint} title="Print">
          <Printer className="h-4 w-4" />
        </Button>
        <div className="flex-1" />
        {email.source === 'gmail' && email._original?.gmail_owner_user_id === currentUserId && (
          <Button variant="secondary" size="icon" className="h-8 w-8 shrink-0 rounded-lg bg-slate-200 p-0 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700" onClick={openShareDialog} title="Share privately">
            <Share2 className="h-4 w-4" />
          </Button>
        )}
        {!readOnly && <Button variant="secondary" size="icon" className="h-8 w-8 shrink-0 rounded-lg bg-slate-200 p-0 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700" onClick={() => onStar(email)} title="Star">
          <Star className={`h-4 w-4 ${email.is_starred ? 'fill-yellow-400 text-yellow-400' : ''}`} />
        </Button>}
        {onToggleFullView && (
          <Button variant="secondary" size="icon" className="h-8 w-8 shrink-0 rounded-lg bg-slate-200 p-0 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700" onClick={onToggleFullView} title={isFullView ? 'Exit full view' : 'Full view'}>
            {isFullView ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </Button>
        )}
      </div>

      {/* Subject */}
      <div className="px-6 py-4 border-b border-border shrink-0">
        <h2 className="min-w-0 break-words text-xl font-semibold text-foreground [overflow-wrap:anywhere]">{email.subject || '(No Subject)'}</h2>
        <div className="flex items-center gap-2 mt-1 flex-wrap">
          <Badge variant="secondary" className="text-xs">{email.folder}</Badge>
          {email.source !== 'manual' && <Badge variant="outline" className="max-w-full truncate text-[10px]">{sourceLabel(email.source)}</Badge>}
          {email.account_email && <Badge variant="secondary" className="max-w-full truncate text-[10px]">{email.account_email}</Badge>}
          {allEmails.length > 1 && <Badge variant="outline" className="text-xs">{allEmails.length} messages</Badge>}
        </div>
      </div>

      {/* Thread / Body */}
      <ScrollArea className="email-message-body-scroll min-h-0 min-w-0 flex-1 overflow-hidden">
        <div className="w-full min-w-0 divide-y divide-border">
          {allEmails.map((e) => (
            <div key={e.id} className="min-w-0 px-4 py-4 sm:px-6">
              <div className="flex items-start gap-3 mb-3">
                <div className="h-10 w-10 rounded-full bg-primary/20 flex items-center justify-center shrink-0">
                  <User className="h-5 w-5 text-primary" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-foreground">{e.from_name || e.from_email}</span>
                    <span className="break-all text-sm text-muted-foreground">&lt;{e.from_email}&gt;</span>
                  </div>
                  <div className="text-sm text-muted-foreground flex items-center gap-1 flex-wrap">
                    <span>to {e.to_name || e.to_email}</span>
                    {e.cc_email ? <span className="ml-2">Cc: {e.cc_email}</span> : null}
                    {e.bcc_email ? <span className="ml-2">Bcc: {e.bcc_email}</span> : null}
                    <span className="mx-1">·</span>
                    <Clock className="h-3 w-3" />
                    <span>{format(new Date(e.created_at), 'MMM d, yyyy h:mm a')}</span>
                  </div>
                </div>
                <div className="flex gap-1 shrink-0">
                  <Button variant="default" size="icon" className="h-8 w-8 bg-slate-900 hover:bg-slate-800 text-white" onClick={handleReply} title="Reply">
                    <Reply className="h-4 w-4" />
                  </Button>
                  <Button variant="default" size="icon" className="h-8 w-8 bg-slate-900 hover:bg-slate-800 text-white" onClick={handleForward} title="Forward">
                    <Forward className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              {e.html ? (
                <div
                  className={`email-html-content prose prose-base dark:prose-invert max-w-none min-w-0 w-full overflow-hidden sm:ml-[52px] ${isFullView ? "lg:prose-lg" : ""}`}
                  dangerouslySetInnerHTML={{ __html: sanitizeHtml(e.html) }}
                />
              ) : (
                <pre className={`min-w-0 max-w-full whitespace-pre-wrap break-words text-base leading-7 text-foreground font-sans [overflow-wrap:anywhere] sm:ml-[52px] ${isFullView ? "text-[17px] leading-8" : ""}`}>
                  {e.body}
                </pre>
              )}
            </div>
          ))}
        </div>

        {/* Attachments */}
        {attachments.length > 0 && (
          <div className="min-w-0 px-4 py-4 border-t border-border sm:px-6">
            <h4 className="text-sm font-semibold mb-3 flex items-center gap-2">
              <Paperclip className="h-4 w-4" /> {attachments.length} Attachment{attachments.length > 1 ? 's' : ''}
            </h4>
            <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {attachments.map((att: any, i: number) => (
                <div key={i} className="border border-border rounded-lg p-3 flex flex-col gap-2">
                  <div className="text-sm font-medium truncate">{att.filename || 'Attachment'}</div>
                  {att.content_type && <div className="text-xs text-muted-foreground">{att.content_type}</div>}
                  <div className="flex gap-2">
                    {isPreviewable(att.filename) && att.url && (
                      <Button variant="default" size="sm" className="gap-1 text-xs bg-slate-900 hover:bg-slate-800 text-white" onClick={() => setPreviewAttachment(att.url)}>
                        <Eye className="h-3 w-3" /> Preview
                      </Button>
                    )}
                    <Button variant="default" size="sm" className="gap-1 text-xs bg-slate-900 hover:bg-slate-800 text-white" onClick={() => handleDownloadAttachment(att)}>
                      <Download className="h-3 w-3" /> Download
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Reply / Forward area */}
        {readOnly ? (
          <div className="px-4 py-4 text-xs text-muted-foreground sm:px-6">This Gmail message was shared with you as read-only.</div>
        ) : mode === null ? (
          <div className="min-w-0 px-4 py-4 flex gap-2 flex-wrap sm:px-6">
            <Button variant="default" size="sm" onClick={handleReply} className="gap-1 bg-slate-900 hover:bg-slate-800 text-white">
              <Reply className="h-4 w-4" /> Reply
            </Button>
            <Button variant="default" size="sm" onClick={handleReplyAll} className="gap-1 bg-slate-900 hover:bg-slate-800 text-white">
              <ReplyAll className="h-4 w-4" /> Reply All
            </Button>
            <Button variant="default" size="sm" onClick={handleForward} className="gap-1 bg-slate-900 hover:bg-slate-800 text-white">
              <Forward className="h-4 w-4" /> Forward
            </Button>
          </div>
        ) : (
          <div className="min-w-0 px-4 py-4 border-t border-border space-y-3 sm:px-6">
            <div className="flex items-center gap-2">
              {mode === 'forward' ? <Forward className="h-4 w-4 text-primary" /> : <Reply className="h-4 w-4 text-primary" />}
              <span className="font-medium text-foreground">
                {mode === 'reply' ? 'Reply' : mode === 'reply-all' ? 'Reply All' : 'Forward'}
              </span>
            </div>
            {mode === 'forward' && (
              <div className="space-y-1">
                <Label className="text-muted-foreground text-xs">To</Label>
                <Input
                  type="email"
                  placeholder="recipient@example.com"
                  value={forwardTo}
                  onChange={(e) => setForwardTo(e.target.value)}
                  className="h-9"
                />
              </div>
            )}
            <div className="space-y-1">
              <Label className="text-muted-foreground text-xs">Subject</Label>
              <Input
                value={replySubject}
                onChange={(e) => setReplySubject(e.target.value)}
                className="h-9"
              />
            </div>
            <RichTextEditor
              value={replyBody}
              onChange={setReplyBody}
              placeholder={mode === 'forward' ? 'Add a message...' : 'Type your reply...'}
              maxLength={5000}
              minHeightClassName="min-h-[130px]"
              maxHeightClassName="max-h-[260px]"
            />
            <div className="flex gap-2">
              <Button onClick={handleSend} disabled={sending || (isReplyBodyEmpty && mode !== 'forward') || (mode === 'forward' && !forwardTo.trim())} className="gap-1 bg-slate-900 hover:bg-slate-800 text-white">
                {sending ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                Send
              </Button>
              <Button variant="secondary" onClick={() => setMode(null)} className="bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700">Cancel</Button>
            </div>
          </div>
        )}
      </ScrollArea>

      <Dialog open={shareOpen} onOpenChange={setShareOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Share private Gmail message</DialogTitle>
            <DialogDescription>
              Only the administrators selected here can read this message and download its attachments. Global Admins and managers do not receive automatic access.
            </DialogDescription>
          </DialogHeader>
          {shareLoading ? (
            <div className="py-6 text-sm text-muted-foreground">Loading administrators…</div>
          ) : shareTargets.length === 0 ? (
            <div className="py-6 text-sm text-muted-foreground">No other administrator accounts are available to share with.</div>
          ) : (
            <div className="max-h-64 space-y-2 overflow-y-auto">
              {shareTargets.map(target => (
                <label key={target.user_id} className="flex cursor-pointer items-center gap-3 rounded-lg border border-border p-3">
                  <Checkbox
                    checked={sharedWith.includes(target.user_id)}
                    onCheckedChange={checked => setSharedWith(current => checked
                      ? [...current, target.user_id]
                      : current.filter(id => id !== target.user_id))}
                  />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{target.display_name || target.email}</span>
                    <span className="block truncate text-xs text-muted-foreground">{target.email}</span>
                  </span>
                </label>
              ))}
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setShareOpen(false)} disabled={shareSaving}>Cancel</Button>
            <Button onClick={saveShareChanges} disabled={shareLoading || shareSaving} className="bg-slate-900 text-white hover:bg-slate-800">
              {shareSaving ? 'Saving…' : 'Save sharing'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Attachment preview dialog */}
      <Dialog open={!!previewAttachment} onOpenChange={() => setPreviewAttachment(null)}>
        <DialogContent className="max-w-4xl max-h-[90vh]">
          {previewAttachment && (
            previewAttachment.endsWith('.pdf') ? (
              <iframe src={previewAttachment} className="w-full h-[80vh]" />
            ) : (
              <img src={previewAttachment} alt="Attachment preview" className="max-w-full max-h-[80vh] object-contain mx-auto" loading="lazy" decoding="async" />
            )
          )}
        </DialogContent>
      </Dialog>
    </div>
  );

  return content;
};

export default EmailReadingPane;
