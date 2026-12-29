import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { useEmail } from '@/hooks/useEmail';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/auth';
import AdminEmailTemplates from './AdminEmailTemplates';
import AdminBulkEmail from './AdminBulkEmail';
import AdminClientEngagementAutomations from './AdminClientEngagementAutomations';
import AdminEmailDeliveryMonitor from './AdminEmailDeliveryMonitor';
import { useIsGlobalAdmin } from '@/hooks/useIsGlobalAdmin';
import AdminEmailAccountability from './AdminEmailAccountability';
import GmailSidebar, { EmailFolder } from './email/GmailSidebar';
import EmailListItem, { UnifiedEmail } from './email/EmailListItem';
import EmailReadingPane from './email/EmailReadingPane';
import EmailAssignmentPanel from './email/EmailAssignmentPanel';
import ComposeDialog from './email/ComposeDialog';
import EmailLoginScreen, { AvailableMailbox } from './email/EmailLoginScreen';
import AdminEmailSettings from './AdminEmailSettings';\nimport GmailAutoAckSettings from './GmailAutoAckSettings';
import { Mail, Search, RefreshCw, Trash2, Archive, CheckSquare, Star, User, Inbox, GripVertical, Plus, Filter, SlidersHorizontal, ChevronDown, PanelLeft, Clock3, ShieldCheck, Send, Sparkles, MoreHorizontal, X } from 'lucide-react';

type EmailAccount = 'resend' | 'gmail';
const ACTIVE_MAILBOX_KEY = 'admin_email_active_mailbox';

export default function AdminEmailCenter() {
  const { user, hasMailboxAccess } = useAuth();
  const { isGlobalAdmin } = useIsGlobalAdmin();
  const { sentEmails, inboxMessages, contacts, loading, sending, sendEmail, replyToMessage, deleteEmailLog, deleteMessage, fetchSentEmails, fetchInboxMessages, refreshAll } = useEmail();
  const [activeFolder, setActiveFolder] = useState<EmailFolder>('inbox');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedEmailId, setSelectedEmailId] = useState<string | null>(null);
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeInitial, setComposeInitial] = useState({ to: '', name: '', subject: '', body: '' });
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null);
  const [fullViewEmail, setFullViewEmail] = useState(false);
  const [listWidth, setListWidth] = useState(340);
  const [isResizing, setIsResizing] = useState(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [adminEmails, setAdminEmails] = useState<any[]>([]);
  const [emailAssignments, setEmailAssignments] = useState<any[]>([]);
  const [availableMailboxes, setAvailableMailboxes] = useState<AvailableMailbox[]>([]);
  const [mailboxesLoading, setMailboxesLoading] = useState(true);
  const [activeMailbox, setActiveMailbox] = useState<string | null>(null);
  const [showEmailLogin, setShowEmailLogin] = useState(true);
  const [connectingEmail, setConnectingEmail] = useState<string | null>(null);
  const [disconnectingEmail, setDisconnectingEmail] = useState<string | null>(null);
  const [syncingGmail, setSyncingGmail] = useState(false);
  const [gmailAutoAckEnabled, setGmailAutoAckEnabled] = useState(false);
  const [gmailAutoAckLoading, setGmailAutoAckLoading] = useState(false);
  const [mobileSidebar, setMobileSidebar] = useState(false);
  const [mobileToolbarExpanded, setMobileToolbarExpanded] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [mailFilter, setMailFilter] = useState<'all' | 'unread' | 'department' | 'own' | 'gmail'>('all');
  const [searchParams, setSearchParams] = useSearchParams();

  const activeAccount: EmailAccount = useMemo(() => availableMailboxes.find(m => m.mailbox_email === activeMailbox)?.mailbox_provider === 'gmail' ? 'gmail' : 'resend', [availableMailboxes, activeMailbox]);
  const fetchAllAdminEmails = useCallback(async () => {
    // Query every delivery row visible under the signed-in user's mailbox RLS.
    // This keeps CC/BCC and thread metadata aligned with the unified multi-mailbox list.
    const deliveryQuery = supabase.from('email_delivery_events')
      .select('provider,provider_message_id,gmail_google_account_email,metadata').not('provider_message_id', 'is', null);
    const [mailResult, deliveryResult] = await Promise.all([
      supabase.from('admin_emails').select('*').order('created_at', { ascending: false }),
      deliveryQuery.limit(1000),
    ]);
    if (!mailResult.data) return;
    const details = new Map<string, { cc_email?: string; bcc_email?: string; thread_id?: string }>();
    const formatRecipients = (value: unknown) => Array.isArray(value) ? value.map((item) => String(item || '').trim()).filter(Boolean).join(', ') : typeof value === 'string' ? value : '';
    (deliveryResult.data || []).forEach((row: any) => {
      if (!row.provider_message_id) return;
      const identityScope = row.provider === 'gmail' ? ':' + String(row.gmail_google_account_email || '').toLowerCase() : '';
      details.set(row.provider + ':' + row.provider_message_id + identityScope, { cc_email: formatRecipients(row.metadata?.cc), bcc_email: formatRecipients(row.metadata?.bcc), thread_id: row.metadata?.thread_id || undefined });
    });
    setAdminEmails(mailResult.data.map((email: any) => {
      const identityScope = email.source === 'gmail' ? ':' + String(email.gmail_google_account_email || '').toLowerCase() : '';
      return { ...email, ...(details.get(email.source + ':' + email.external_ref + identityScope) || {}) };
    }));
  }, []);
  const fetchEmailAssignments = useCallback(async (mailboxEmail?: string) => {
    const mailbox = mailboxEmail || activeMailbox;
    if (!mailbox) { setEmailAssignments([]); return; }
    const { data, error } = await (supabase.rpc as any)('get_email_message_assignments', { _mailbox_email: mailbox });
    if (error) { console.error('Email assignments could not be loaded:', error); return; }
    setEmailAssignments(data || []);
  }, [activeMailbox]);
  useEffect(() => { fetchEmailAssignments(); }, [fetchEmailAssignments]);
  const fetchAvailableMailboxes = useCallback(async () => {
    if (!user) return;
    setMailboxesLoading(true);
    try {
      const { data, error } = await supabase.rpc('get_available_mailboxes', { _user_id: user.id });
      if (error) throw error;
      if (data) {
        const baseMailboxes = [...new Map(
          (data as AvailableMailbox[]).map(mailbox => [
            mailbox.mailbox_provider + ':' + mailbox.mailbox_email.toLowerCase(),
            mailbox,
          ])
        ).values()];
        const mailboxes = await Promise.all(baseMailboxes.map(async mailbox => {
          if (mailbox.mailbox_provider !== 'gmail') return mailbox;
          try {
            const { data: connectionData, error: connectionError } = await supabase.functions.invoke('gmail-list-connections', { body: { mailboxEmail: mailbox.mailbox_email } });
            if (connectionError || connectionData?.success !== true) return mailbox;
            const connectedAccounts = [...new Set((connectionData.connections || []).map((item: any) => String(item.google_account_email || '').trim().toLowerCase()).filter(Boolean))];
            return { ...mailbox, connected_accounts: connectedAccounts, is_connected: connectedAccounts.length > 0 };
          } catch {
            return mailbox;
          }
        }));
        setAvailableMailboxes(mailboxes);
        const saved = localStorage.getItem(ACTIVE_MAILBOX_KEY);
        if (saved && mailboxes.some(m => m.mailbox_email === saved)) { setActiveMailbox(saved); setShowEmailLogin(false); }
        else { setActiveMailbox(null); setShowEmailLogin(true); if (saved) localStorage.removeItem(ACTIVE_MAILBOX_KEY); }
      }
    } catch (error) {
      console.error('Available mailboxes could not be loaded:', error);
    } finally {
      setMailboxesLoading(false);
    }
  }, [user]);
  const selectMailbox = useCallback((mailboxEmail: string) => { setActiveMailbox(mailboxEmail); localStorage.setItem(ACTIVE_MAILBOX_KEY, mailboxEmail); setShowEmailLogin(false); setSelectedEmailId(null); setCheckedIds(new Set()); setSearchTerm(''); setMobileToolbarExpanded(false); }, []);
  const connectGmail = async (mailboxEmail: string) => {
    const allowed = await hasMailboxAccess(mailboxEmail, 'gmail'); if (!allowed) { toast.error('You do not have an individually approved assignment for this mailbox.'); return; }
    setConnectingEmail(mailboxEmail); try { const { data, error } = await supabase.functions.invoke('gmail-oauth-start', { body: { mailboxEmail } }); if (error || !data?.url) throw new Error(error?.message || 'Could not start Gmail connection'); window.location.href = data.url; } catch (e: any) { toast.error(e.message || 'Could not start Gmail connection'); setConnectingEmail(null); }
  };
  const disconnectGmail = async (mailboxEmail: string, googleAccountEmail?: string) => {
    setDisconnectingEmail(mailboxEmail);
    try {
      const { data, error } = await supabase.functions.invoke('gmail-oauth-disconnect', { body: { mailboxEmail, ...(googleAccountEmail ? { googleAccountEmail } : {}) } });
      if (error || data?.success !== true) throw new Error(error?.message || data?.error || 'Could not disconnect this Google account');
      toast.success(googleAccountEmail ? `Disconnected ${googleAccountEmail}` : `Disconnected Gmail for ${mailboxEmail}`);
      await fetchAvailableMailboxes();
    } catch (e: any) {
      toast.error(e.message || 'Could not disconnect this account');
    } finally {
      setDisconnectingEmail(null);
    }
  };
  const syncGmailNow = async (mailboxEmail: string) => {
    const allowed = await hasMailboxAccess(mailboxEmail, 'gmail'); if (!allowed) { toast.error('You do not have an individually approved assignment for this mailbox.'); return; }
    setSyncingGmail(true);
    try {
      const mailbox = availableMailboxes.find(item => item.mailbox_email.toLowerCase() === mailboxEmail.toLowerCase());
      const identities = mailbox?.connected_accounts?.filter(Boolean) || [];
      const targets = identities.length ? identities : [undefined];
      let synced = 0;
      const failures: string[] = [];
      for (const googleAccountEmail of targets) {
        const { data, error } = await supabase.functions.invoke('gmail-sync-to-db', {
          body: { maxPerLabel: 25, mailboxEmail, ...(googleAccountEmail ? { googleAccountEmail } : {}) },
        });
        if (error || data?.success !== true) {
          failures.push(data?.error || error?.message || `Sync failed for ${googleAccountEmail || mailboxEmail}`);
        } else {
          synced += Number(data?.synced || 0);
        }
      }
      await fetchAllAdminEmails();
      if (failures.length) {
        toast.warning(`Synced ${synced} messages. ${failures.length} Google account sync(s) need attention: ${failures.join('; ')}`);
      } else {
        toast.success(`Synced ${synced} Gmail messages across ${targets.length} connected account(s)`);
      }
    } catch (e: any) {
      toast.error(e.message || 'Gmail sync failed');
    } finally {
      setSyncingGmail(false);
    }
  };
  useEffect(() => {
    fetchAvailableMailboxes(); const connected = searchParams.get('gmail_connected'); const connectedEmail = searchParams.get('gmail_email'); const gmailError = searchParams.get('gmail_error');
    if (connected && connectedEmail) { toast.success(`Gmail connected: ${connectedEmail}`); selectMailbox(connectedEmail); fetchAvailableMailboxes(); syncGmailNow(connectedEmail); }
    else if (gmailError) { const attemptedEmail = searchParams.get('gmail_attempted_email'); const messages: Record<string, string> = { gmail_send_scope_required: 'Gmail needs permission to send acknowledgement replies. Reconnect and approve the requested Gmail permission.', scope_verification_failed: 'Google did not confirm the Gmail permissions. Please reconnect and try again.', missing_code_or_state: 'Gmail connection was cancelled or incomplete.', invalid_or_expired_state: 'That connection link expired — try connecting again.', expired_state: 'That connection link expired — try connecting again.', token_exchange_failed: 'Google rejected the connection request. Try again.', profile_fetch_failed: 'Connected, but could not read the Gmail account details.', mailbox_not_authorized: attemptedEmail ? `You signed into ${attemptedEmail} on Google, but you are not authorized for that mailbox.` : 'You are not authorized for that Gmail account.', no_refresh_token: 'Google did not grant lasting access. Reconnect Gmail after checking your Google Account security settings.', storage_failed: 'Connected, but saving the connection failed. Try again.', unexpected_error: 'Something went wrong connecting Gmail. Try again.' }; toast.error(messages[gmailError] || `Gmail connection failed: ${gmailError}`); }
    if (connected || gmailError) { ['gmail_connected', 'gmail_email', 'gmail_error', 'gmail_attempted_email'].forEach(k => searchParams.delete(k)); setSearchParams(searchParams, { replace: true }); }
    refreshAll(); fetchAllAdminEmails(); const ch = supabase.channel('admin-emails-gmail').on('postgres_changes', { event: '*', schema: 'public', table: 'admin_emails' }, fetchAllAdminEmails).subscribe(); return () => { supabase.removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refreshGmailAutoAck = useCallback(async (mailboxEmail: string) => {
    if (!mailboxEmail || activeAccount !== 'gmail') { setGmailAutoAckEnabled(false); return; }
    const { data, error } = await supabase.functions.invoke('gmail-auto-ack-settings', { body: { mailboxEmail } });
    setGmailAutoAckEnabled(!error && data?.success ? Boolean(data.enabled) : false);
  }, [activeAccount]);
  useEffect(() => { if (activeMailbox) refreshGmailAutoAck(activeMailbox); }, [activeMailbox, refreshGmailAutoAck]);
  const toggleGmailAutoAck = async () => {
    if (!activeMailbox || !isGlobalAdmin) return;
    setGmailAutoAckLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('gmail-auto-ack-settings', { body: { mailboxEmail: activeMailbox, enabled: !gmailAutoAckEnabled } });
      if (error || !data?.success) throw new Error(data?.error || error?.message || 'Could not update acknowledgement setting');
      setGmailAutoAckEnabled(Boolean(data.enabled));
      toast.success(data.enabled ? 'Automatic Gmail acknowledgements enabled' : 'Automatic Gmail acknowledgements paused');
    } catch (error: any) { toast.error(error.message || 'Could not update acknowledgement setting'); }
    finally { setGmailAutoAckLoading(false); }
  };

  const handleMouseDown = useCallback((e: React.MouseEvent) => { e.preventDefault(); setIsResizing(true); const startX = e.clientX; const startWidth = listWidth; const move = (ev: MouseEvent) => setListWidth(Math.max(300, Math.min(650, startWidth + ev.clientX - startX))); const up = () => { setIsResizing(false); document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up); }; document.addEventListener('mousemove', move); document.addEventListener('mouseup', up); }, [listWidth]);
  const allUnifiedEmails: UnifiedEmail[] = useMemo(() => {
    const fromAdminEmails = adminEmails.map(e => ({ id: e.id, from_email: e.from_email, from_name: e.from_name || '', to_email: e.to_email, to_name: e.to_name || '', subject: e.subject || '', body: e.body || '', html: e.html || undefined, created_at: e.created_at, is_read: e.is_read, is_starred: e.is_starred, folder: e.folder, source: e.source, account_email: e.account_email || null, gmail_google_account_email: e.gmail_google_account_email || null, cc_email: e.cc_email || '', bcc_email: e.bcc_email || '', thread_id: e.thread_id || undefined, has_attachments: Array.isArray(e.attachments) && e.attachments.length > 0, _original: e }));
    const fromContactMessages = inboxMessages.map(m => ({ id: `cm-${m.id}`, from_email: m.email, from_name: m.name, to_email: 'info@bridgeforthomes.com', to_name: 'Admin', subject: m.subject, body: m.message, created_at: m.created_at, is_read: m.responded, is_starred: false, folder: m.folder || 'inbox', source: 'contact_form', account_email: 'info@bridgeforthomes.com', _original: m }));
    const fromEmailLogs = sentEmails.map(e => ({ id: `log-${e.id}`, from_email: e.sender_id === user?.id && user?.email ? user.email : 'noreply@bridgeforthomes.com', from_name: e.sender_id === user?.id ? (user?.email || 'My account') : 'Bridgefort Homes Development Ltd', to_email: e.recipient_email, to_name: e.recipient_name || '', subject: e.subject, body: e.body, created_at: e.sent_at, is_read: true, is_starred: false, folder: e.folder || 'sent', source: 'email_log', account_email: e.sender_id === user?.id ? (user?.email || null) : null, _original: e }));
    return [...fromAdminEmails, ...fromContactMessages, ...fromEmailLogs];
  }, [adminEmails, inboxMessages, sentEmails, user?.id, user?.email]);
  const deduped = useMemo(() => { const seen = new Map<string, UnifiedEmail>(); [...allUnifiedEmails].sort((a,b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()).forEach(e => { const key = `${e.from_email}|${e.subject}|${e.to_email}|${e.gmail_google_account_email || ''}`; const existing = [...seen.values()].find(x => `${x.from_email}|${x.subject}|${x.to_email}|${x.gmail_google_account_email || ''}` === key); if (existing && Math.abs(new Date(existing.created_at).getTime() - new Date(e.created_at).getTime()) < 5000) return; seen.set(`${key}|${e.id}`, e); }); return [...seen.values()]; }, [allUnifiedEmails]);
  const getThreadId = (subject: string) => subject.replace(/^(re|fwd|fw):\s*/gi, '').trim().toLowerCase();
  // Show every mailbox the signed-in administrator is approved to access,
  // plus their own account-address mail. RLS remains the final access boundary.
  const accountEmails = useMemo(() => {
    const mailboxScope = new Set(
      [user?.email, activeMailbox, ...availableMailboxes.map(mailbox => mailbox.mailbox_email)]
        .filter((value): value is string => Boolean(value))
        .map(value => value.trim().toLowerCase())
    );
    if (!mailboxScope.size) return [];
    return deduped.filter(email => {
      // RLS returns Gmail rows only to their owner or an explicitly shared
      // recipient, so they remain visible without a separate mailbox grant.
      if (email.source === 'gmail') return true;
      const account = String(email.account_email || '').trim().toLowerCase();
      const sender = String(email.from_email || '').trim().toLowerCase();
      const recipients = String(email.to_email || '').split(/[,;]+/).map(value => value.trim().toLowerCase());
      return (account && mailboxScope.has(account)) || mailboxScope.has(sender) || recipients.some(address => mailboxScope.has(address));
    });
  }, [deduped, activeMailbox, availableMailboxes, user?.email]);
  const folderEmails = useMemo(() => {
    let filtered = accountEmails;
    switch (activeFolder) {
      case 'inbox': filtered = filtered.filter(e => e.folder === 'inbox'); break;
      case 'sent': filtered = filtered.filter(e => e.folder === 'sent'); break;
      case 'drafts': filtered = filtered.filter(e => e.folder === 'drafts'); break;
      case 'starred': filtered = filtered.filter(e => e.is_starred); break;
      case 'spam': filtered = filtered.filter(e => e.folder === 'spam'); break;
      case 'archive': filtered = filtered.filter(e => e.folder === 'archive'); break;
      case 'trash': filtered = filtered.filter(e => e.folder === 'trash'); break;
      case 'assigned': filtered = filtered.filter(e => emailAssignments.some(a => a.assigned_to === user?.id && a.message_source === e.source && a.message_id === String(e._original?.id || ''))); break;
      default: filtered = [];
    }
    if (mailFilter === 'unread') filtered = filtered.filter(e => !e.is_read);
    if (mailFilter === 'gmail') filtered = filtered.filter(e => e.source === 'gmail');
    if (mailFilter === 'own') filtered = filtered.filter(e => e._original?.gmail_owner_user_id === user?.id || String(e.account_email || '').toLowerCase() === String(user?.email || '').toLowerCase() || String(e.gmail_google_account_email || '').toLowerCase() === String(user?.email || '').toLowerCase() || String(e.from_email || '').toLowerCase() === String(user?.email || '').toLowerCase());
    if (mailFilter === 'department') {
      const departmentAddresses = new Set(availableMailboxes.filter(m => m.mailbox_provider !== 'gmail').map(m => m.mailbox_email.toLowerCase()));
      filtered = filtered.filter(e => e.source !== 'gmail' && (departmentAddresses.has(String(e.account_email || '').toLowerCase()) || departmentAddresses.has(String(e.to_email || '').toLowerCase()) || (e.source === 'contact_form' && departmentAddresses.has('info@bridgeforthomes.com'))));
    }
    if (searchTerm.trim()) { const s = searchTerm.toLowerCase(); filtered = filtered.filter(e => [e.subject,e.from_email,e.from_name,e.to_email,e.body].some(v => v?.toLowerCase().includes(s))); }
    return [...filtered].sort((a,b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [accountEmails, activeFolder, searchTerm, mailFilter, emailAssignments, user?.id, user?.email, availableMailboxes]);
  const selectedEmail = folderEmails.find(e => e.id === selectedEmailId) || null;
  const threadEmails = useMemo(() => { if (!selectedEmail) return []; const tid = getThreadId(selectedEmail.subject); return deduped.filter(e => (selectedEmail.thread_id ? e.thread_id === selectedEmail.thread_id : getThreadId(e.subject) === tid) && (e.from_email === selectedEmail.from_email || e.to_email === selectedEmail.from_email || e.from_email === selectedEmail.to_email) && (!selectedEmail.account_email || e.account_email === selectedEmail.account_email) && (selectedEmail.source !== 'gmail' || e.gmail_google_account_email === selectedEmail.gmail_google_account_email)).sort((a,b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()); }, [selectedEmail,deduped]);
  const counts = useMemo(() => ({ assigned: emailAssignments.filter(a => a.assigned_to === user?.id).length, inbox: accountEmails.filter(e => e.folder === 'inbox').length, unread: accountEmails.filter(e => e.folder === 'inbox' && !e.is_read).length, starred: accountEmails.filter(e => e.is_starred).length, sent: accountEmails.filter(e => e.folder === 'sent').length, drafts: accountEmails.filter(e => e.folder === 'drafts').length, spam: accountEmails.filter(e => e.folder === 'spam').length, archive: accountEmails.filter(e => e.folder === 'archive').length, trash: accountEmails.filter(e => e.folder === 'trash').length, contacts: contacts.length }), [accountEmails,contacts,emailAssignments,user?.id]);
  const toggleStar = async (email: UnifiedEmail) => { if (email.id.startsWith('cm-') || email.id.startsWith('log-') || email.id.startsWith('resend-')) { toast.info('Star is available for admin emails'); return; } await supabase.from('admin_emails').update({ is_starred: !email.is_starred }).eq('id', email.id); fetchAllAdminEmails(); };
  const moveToFolder = async (email: UnifiedEmail, folder: string): Promise<boolean> => {
    const trashedAt = folder === 'trash' ? new Date().toISOString() : null;
    if (email.id.startsWith('cm-')) {
      const { data, error } = await supabase.from('contact_messages')
        .update({ folder, trashed_at: trashedAt }).eq('id', email._original.id).select('id').maybeSingle();
      if (error || !data?.id) { toast.error(error?.message || 'The contact message was not updated. Refresh and check your mailbox access.'); return false; }
      toast.success(`Moved message to ${folder}`);
      fetchInboxMessages();
    } else if (email.id.startsWith('log-')) {
      const { data, error } = await supabase.from('email_logs')
        .update({ folder, trashed_at: trashedAt }).eq('id', email._original.id).select('id').maybeSingle();
      if (error || !data?.id) { toast.error(error?.message || 'The sent-email record was not updated. Refresh and check your mailbox access.'); return false; }
      toast.success(`Moved email to ${folder}`);
      fetchSentEmails();
    } else if (email.id.startsWith('resend-')) {
      toast.info('This provider message cannot be moved from Bridgefort');
      return false;
    } else {
      const messageMailbox = email.account_email || activeMailbox;
      if (email.source === 'gmail' && (!messageMailbox || !email._original?.external_ref)) {
        toast.error('This Gmail message is missing its authorized mailbox or provider message reference');
        return false;
      }
      if (email.source === 'gmail' && messageMailbox && email._original?.external_ref) {
        let action: string | null = null;
        let gmailPayload: Record<string, unknown> = {
          mailboxEmail: messageMailbox,
          googleAccountEmail: email.gmail_google_account_email || undefined,
          messageId: email._original.external_ref,
          targetFolder: folder,
        };
        if (folder === 'trash' && email.folder !== 'trash') action = 'trash-message';
        else if (folder === 'inbox' && email.folder === 'trash') action = 'untrash-message';
        else if (folder === 'spam' && email.folder !== 'spam') {
          action = 'modify-message';
          gmailPayload = { ...gmailPayload, addLabelIds: ['SPAM'], removeLabelIds: email.folder === 'trash' ? ['INBOX', 'TRASH'] : ['INBOX'] };
        } else if (folder === 'archive' && email.folder !== 'archive') {
          action = 'modify-message';
          gmailPayload = { ...gmailPayload, removeLabelIds: email.folder === 'spam' ? ['SPAM'] : email.folder === 'trash' ? ['TRASH', 'INBOX'] : ['INBOX'] };
        } else if (folder === 'inbox' && ['archive', 'spam'].includes(email.folder)) {
          action = 'modify-message';
          gmailPayload = { ...gmailPayload, addLabelIds: ['INBOX'], removeLabelIds: ['SPAM', 'TRASH'] };
        }
        if (action) {
          const { data, error } = await supabase.functions.invoke('gmail-sync', { body: { action, ...gmailPayload } });
          if (error || !data?.success) {
            toast.error(error?.message || data?.error || 'Gmail could not move this message');
            return false;
          }
          if (data?.warning || data?.saved === false) toast.warning(data?.warning || 'Gmail changed the message, but the local mailbox record needs synchronization.');
          toast.success(`Moved to ${folder}`);
          fetchAllAdminEmails();
          if (selectedEmailId === email.id) setSelectedEmailId(null);
          return true;
        }
      }
      const { data, error } = await supabase.from('admin_emails')
        .update({ folder, trashed_at: trashedAt, updated_at: new Date().toISOString() })
        .eq('id', email.id).select('id').maybeSingle();
      if (error || !data?.id) { toast.error(error?.message || 'The email was not updated. Refresh and check your mailbox access.'); return false; }
      toast.success(`Moved to ${folder}`);
      fetchAllAdminEmails();
    }
    if (selectedEmailId === email.id) setSelectedEmailId(null);
    return true;
  };
  const handleBulkMove = async (folder: 'archive'|'trash') => {
    const selected = folderEmails.filter(email => checkedIds.has(email.id));
    if (!selected.length) { toast.info('Select at least one message first'); return; }
    let moved = 0;
    let skipped = 0;
    for (const email of selected) {
      if (await moveToFolder(email, folder)) moved++;
      else skipped++;
    }
    setCheckedIds(new Set());
    if (skipped) toast.info(`${moved} message(s) moved. ${skipped} could not be moved from this mailbox connection.`);
  };
  const markRead = async (email: UnifiedEmail) => { if (email.id.startsWith('cm-') || email.id.startsWith('log-') || email.id.startsWith('resend-')) return; await supabase.from('admin_emails').update({ is_read: !email.is_read }).eq('id', email.id); fetchAllAdminEmails(); };
  const handleSelectEmail = (email: UnifiedEmail) => { setSelectedEmailId(email.id); setMobileToolbarExpanded(false); fetchEmailAssignments(email.account_email || activeMailbox || undefined); if (!email.is_read && !email.id.startsWith('cm-') && !email.id.startsWith('log-')) supabase.from('admin_emails').update({ is_read: true }).eq('id', email.id).then(fetchAllAdminEmails); };
  const handleComposeSend = async (to: string, name: string, subj: string, body: string, cc?: string, bcc?: string, provider: EmailAccount = activeAccount, googleAccountEmail?: string, fromMailbox: string | null = activeMailbox) => {
    if (!to || !subj || !body) return { success: false, error: 'Fill in all required fields.' };
    if (!fromMailbox) return { success: false, error: 'No mailbox selected.' };
    let result: { success: boolean; error?: string; warning?: string };
    try {
      if (provider === 'gmail') {
        const { data, error } = await supabase.functions.invoke('gmail-sync', { body: { action: 'send-message', mailboxEmail: fromMailbox, googleAccountEmail, to, subject: subj, html: body, cc, bcc } });
        result = error ? { success: false, error: error.message } : !data?.success ? { success: false, error: data?.error || 'Gmail did not confirm the message was sent.' } : { success: true, warning: data?.warning || (data?.saved === false ? 'The Sent folder record could not be saved.' : undefined) };
      } else {
        result = await sendEmail(to, subj, body, name, fromMailbox, cc, bcc, 'resend');
      }
    } catch (error: any) {
      result = { success: false, error: error?.message || 'The email provider request failed.' };
    }
    if (result.success && activeDraftId) {
      const { data: draftRecord, error: draftError } = await supabase.from('admin_emails')
        .update({ folder: 'trash', trashed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq('id', activeDraftId).select('id').maybeSingle();
      if (draftError || !draftRecord?.id) {
        result.warning = [result.warning, 'The email was sent, but its saved draft could not be moved to Trash.'].filter(Boolean).join(' ');
      }
      setActiveDraftId(null);
    }
    if (result.success) fetchAllAdminEmails();
    return result;
  };
  const handleSaveDraft = async (to: string, name: string, subj: string, body: string) => {
    const now = new Date().toISOString();
    const draftPayload = {
      from_email: activeMailbox || 'noreply@bridgeforthomes.com',
      from_name: 'Bridgefort Homes Development Ltd',
      to_email: to || 'draft', to_name: name || null,
      subject: subj || '(No Subject)', body: body || '', folder: 'drafts',
      is_read: true, source: 'draft', account_email: activeMailbox || null,
      updated_at: now,
    };
    if (activeDraftId) {
      const { data, error } = await supabase.from('admin_emails').update(draftPayload)
        .eq('id', activeDraftId).select('id').maybeSingle();
      if (error || !data?.id) return { success: false, error: error?.message || 'The existing draft could not be updated.' };
    } else {
      const { data, error } = await supabase.from('admin_emails').insert({ ...draftPayload, sender_id: user?.id || null })
        .select('id').maybeSingle();
      if (error || !data?.id) return { success: false, error: error?.message || 'The draft could not be saved.' };
      setActiveDraftId(data.id);
    }
    fetchAllAdminEmails();
    return { success: true };
  };
  const handleDiscardDraft = async () => {
    if (!activeDraftId) return;
    const { data, error } = await supabase.from('admin_emails')
      .update({ folder: 'trash', trashed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq('id', activeDraftId).select('id').maybeSingle();
    if (error || !data?.id) throw new Error(error?.message || 'The saved draft could not be moved to Trash.');
    setActiveDraftId(null);
    fetchAllAdminEmails();
  };
  const handleReply = async (email: UnifiedEmail, subj: string, body: string) => {
    const requestedMailbox = email.account_email || activeMailbox;
    const mailbox = requestedMailbox && availableMailboxes.some(item => item.mailbox_email.toLowerCase() === requestedMailbox.toLowerCase())
      ? requestedMailbox
      : activeMailbox;
    const assignedProvider = availableMailboxes.find(item => item.mailbox_email.toLowerCase() === String(mailbox || '').toLowerCase())?.mailbox_provider;
    const provider: EmailAccount = assignedProvider === 'gmail'
      ? 'gmail'
      : assignedProvider === 'resend'
        ? 'resend'
        : email.source === 'gmail' ? 'gmail' : activeAccount;
    if (email.id.startsWith('cm-')) {
      const result = await replyToMessage(email._original, subj, body, mailbox || undefined, provider);
      if (result.success) toast.success(result.warning || 'Reply sent'); else toast.error(result.error || 'Failed');
      return result;
    }
    return handleComposeSend(
      email.from_email,
      email.from_name,
      subj,
      body,
      email.cc_email,
      email.bcc_email,
      provider,
      email.source === 'gmail' ? email.gmail_google_account_email || undefined : undefined,
      mailbox || undefined
    );
  };
  const handleForward = async (email: UnifiedEmail, to: string, subj: string, body: string) => {
    const requestedMailbox = email.account_email || activeMailbox;
    const mailbox = requestedMailbox && availableMailboxes.some(item => item.mailbox_email.toLowerCase() === requestedMailbox.toLowerCase())
      ? requestedMailbox
      : activeMailbox;
    const assignedProvider = availableMailboxes.find(item => item.mailbox_email.toLowerCase() === String(mailbox || '').toLowerCase())?.mailbox_provider;
    const provider: EmailAccount = assignedProvider === 'gmail'
      ? 'gmail'
      : assignedProvider === 'resend'
        ? 'resend'
        : email.source === 'gmail' ? 'gmail' : activeAccount;
    return handleComposeSend(
      to,
      '',
      subj,
      body,
      undefined,
      undefined,
      provider,
      email.source === 'gmail' ? email.gmail_google_account_email || undefined : undefined,
      mailbox || undefined
    );
  };
  const handleOpenDraft = (email: UnifiedEmail) => { setActiveDraftId(email.id); setComposeInitial({ to: email.to_email === 'draft' ? '' : email.to_email, name: email.to_name || '', subject: email.subject, body: email.body }); setComposeOpen(true); };
  const handleRefresh = () => { refreshAll(); fetchAllAdminEmails(); if (activeAccount === 'gmail' && activeMailbox) syncGmailNow(activeMailbox); };
  const isToolView = ['contacts','templates','bulk','automations','monitoring','accountability'].includes(activeFolder);
  if (showEmailLogin || !activeMailbox) return <div className="email-center-shell min-h-[calc(100vh-8rem)] rounded-[28px] overflow-hidden border border-slate-200/80 bg-slate-900 shadow-2xl"><div className="h-full p-4 md:p-6"><EmailLoginScreen mailboxes={availableMailboxes} loading={mailboxesLoading} activeMailbox={activeMailbox} accountEmail={user?.email} connectingEmail={connectingEmail} disconnectingEmail={disconnectingEmail} onSelect={selectMailbox} onConnectGmail={connectGmail} onDisconnectGmail={disconnectGmail} /></div></div>;
  return <div className={`email-center-shell h-[calc(100dvh-4.5rem)] min-h-[min(640px,calc(100dvh-7rem))] max-h-none rounded-[28px] overflow-hidden border border-slate-200/80 bg-slate-50 shadow-2xl ${isResizing ? 'select-none' : ''}`}><div className="flex h-full min-h-0 flex-col">
    <header className="flex shrink-0 flex-col gap-2 border-b border-slate-200 bg-white px-2.5 py-2 sm:px-4 md:px-5 md:py-3">
      <div className="flex w-full min-w-0 items-center gap-2 md:gap-3">
        <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0 md:hidden" aria-label={mobileSidebar ? "Close email folders" : "Open email folders"} aria-expanded={mobileSidebar} onClick={() => setMobileSidebar(value => !value)}>
          <PanelLeft className="h-4 w-4" />
        </Button>
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <div className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white sm:flex"><Mail className="h-4 w-4" /></div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-sm font-semibold text-slate-900 sm:text-base">Email Center</h1>
              <Badge className="hidden rounded-full bg-emerald-50 text-[9px] text-emerald-700 hover:bg-emerald-50 sm:inline-flex"><span className="mr-1 h-1.5 w-1.5 rounded-full bg-emerald-500" />Connected</Badge>
            </div>
            <p className="hidden truncate text-[10px] text-slate-500 sm:block">All approved mailbox and account messages</p>
          </div>
        </div>
        <div className="relative hidden min-w-0 max-w-xl flex-1 md:flex">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input value={searchTerm} onChange={e => setSearchTerm(e.target.value)} placeholder="Search mail, people and conversations..." className="h-9 rounded-xl border-slate-200 bg-slate-50 pl-10 pr-10 shadow-none" />
          <button onClick={() => setShowFilters(v => !v)} aria-label="Toggle mail filters" aria-expanded={showFilters} className={`absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 ${showFilters ? 'bg-slate-200 text-slate-900' : 'text-slate-400 hover:bg-slate-200'}`}>
            <SlidersHorizontal className="h-4 w-4" />
          </button>
        </div>
        <div className="ml-auto hidden shrink-0 items-center gap-1.5 md:flex">
          <button onClick={() => setShowEmailLogin(true)} title={`Send from ${activeMailbox}`} className="flex max-w-[220px] min-w-0 items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-left hover:bg-slate-50">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100"><Mail className="h-3.5 w-3.5 text-slate-700" /></span>
            <span className="min-w-0"><span className="block truncate text-[11px] font-semibold text-slate-800">{activeMailbox}</span><span className="block text-[9px] text-slate-500">Send from · Switch</span></span>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          </button>
          {activeAccount === 'gmail' && <Button size="sm" variant="outline" onClick={() => syncGmailNow(activeMailbox)} disabled={syncingGmail} className="h-8 rounded-lg border-slate-200 px-2.5 text-xs">
            <RefreshCw className={`mr-1 h-3.5 w-3.5 ${syncingGmail ? 'animate-spin' : ''}`} />Sync
          </Button>}
          {activeAccount === 'gmail' && isGlobalAdmin && <Button size="sm" variant={gmailAutoAckEnabled ? 'default' : 'outline'} onClick={toggleGmailAutoAck} disabled={gmailAutoAckLoading} className="h-8 rounded-lg px-2.5 text-xs">
            <ShieldCheck className="mr-1 h-3.5 w-3.5" />Auto-ack {gmailAutoAckEnabled ? 'On' : 'Off'}
          </Button>}
          {activeAccount === 'gmail' && isGlobalAdmin && activeMailbox && <GmailAutoAckSettings mailboxEmail={activeMailbox} />}
          <Button variant="ghost" size="icon" onClick={handleRefresh} disabled={loading} className="h-8 w-8 rounded-lg"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /></Button>
          <AdminEmailSettings />
        </div>
        <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0 rounded-lg md:hidden" aria-label={mobileToolbarExpanded ? "Collapse email tools" : "Expand email tools"} aria-expanded={mobileToolbarExpanded} onClick={() => setMobileToolbarExpanded(value => !value)}>
          <ChevronDown className={`h-4 w-4 transition-transform ${mobileToolbarExpanded ? 'rotate-180' : ''}`} />
        </Button>
      </div>
      {mobileToolbarExpanded && <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-2 md:hidden">
        <div className="relative col-span-2 min-w-0">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input value={searchTerm} onChange={e => setSearchTerm(e.target.value)} placeholder="Search all assigned mail..." className="h-9 rounded-xl border-slate-200 bg-slate-50 pl-9 pr-10 text-xs shadow-none" />
          <button onClick={() => setShowFilters(value => !value)} aria-label="Toggle mail filters" aria-expanded={showFilters} className={`absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 ${showFilters ? 'bg-slate-200 text-slate-900' : 'text-slate-400'}`}>
            <SlidersHorizontal className="h-3.5 w-3.5" />
          </button>
        </div>
        <button onClick={() => { setShowEmailLogin(true); setMobileToolbarExpanded(false); }} className="col-span-2 flex min-w-0 items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-left">
          <Mail className="h-4 w-4 shrink-0 text-slate-600" />
          <span className="min-w-0 flex-1"><span className="block text-[9px] uppercase tracking-wide text-slate-500">Send from</span><span className="block truncate text-[11px] font-semibold text-slate-800">{activeMailbox}</span></span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
        </button>
        <Button size="sm" variant="outline" onClick={handleRefresh} disabled={loading} className="h-8 justify-center rounded-lg text-xs">
          <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />Refresh
        </Button>
        {activeAccount === 'gmail' && <Button size="sm" variant="outline" onClick={() => syncGmailNow(activeMailbox)} disabled={syncingGmail} className="h-8 justify-center rounded-lg text-xs">
          <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${syncingGmail ? 'animate-spin' : ''}`} />Sync Gmail
        </Button>}
        {activeAccount === 'gmail' && isGlobalAdmin && <Button size="sm" variant={gmailAutoAckEnabled ? 'default' : 'outline'} onClick={toggleGmailAutoAck} disabled={gmailAutoAckLoading} className="h-8 justify-center rounded-lg text-xs">
          <ShieldCheck className="mr-1.5 h-3.5 w-3.5" />Auto-ack {gmailAutoAckEnabled ? 'On' : 'Off'}
        </Button>}
        <div className="flex min-w-0 items-center justify-end"><AdminEmailSettings /></div>
      </div>}
    </header>
    {activeAccount === 'gmail' && isGlobalAdmin && <div className="flex shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4 py-2.5 md:hidden"><div className="flex min-w-0 items-center gap-2"><ShieldCheck className="h-4 w-4 shrink-0 text-slate-500" /><div className="min-w-0"><p className="text-xs font-semibold text-slate-800">Automatic acknowledgements</p><p className="text-[11px] text-slate-500">{gmailAutoAckEnabled ? 'Enabled for new incoming mail' : 'Currently paused'}</p></div></div><Button size="sm" variant={gmailAutoAckEnabled ? 'outline' : 'default'} onClick={toggleGmailAutoAck} disabled={gmailAutoAckLoading} className="ml-3 shrink-0 rounded-xl">{gmailAutoAckLoading ? 'Saving…' : gmailAutoAckEnabled ? 'Pause' : 'Enable'}</Button></div>}
    {showFilters && !isToolView && <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-3 py-2.5 sm:px-4"><span className="mr-1 text-xs font-semibold text-slate-500"><Filter className="mr-1 inline h-3.5 w-3.5" />View</span>{([{value:'all',label:'All mail'},{value:'unread',label:'Unread'},{value:'department',label:'Department mailbox'},{value:'own',label:'My account'},{value:'gmail',label:'Gmail'}] as const).map(option=><button key={option.value} type="button" aria-pressed={mailFilter===option.value} onClick={()=>setMailFilter(option.value)} className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${mailFilter===option.value?'border-[#5b2a86] bg-[#5b2a86] text-white shadow-sm':'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}>{option.label}</button>)}<button type="button" onClick={()=>{setSearchTerm('');setMailFilter('all');}} className="rounded-full px-3 py-1.5 text-xs font-medium text-slate-500 underline-offset-2 hover:underline">Clear filters</button></div>}
    <div className="relative flex min-h-0 flex-1 overflow-hidden"><aside className="hidden w-[230px] shrink-0 border-r border-slate-200 bg-white p-3 md:block"><GmailSidebar activeMailbox={activeMailbox} onSwitchMailbox={()=>{setMobileSidebar(false);setShowEmailLogin(true);}} canViewAccountability={isGlobalAdmin} activeFolder={activeFolder} onFolderChange={f=>{setActiveFolder(f);setSelectedEmailId(null);setSearchTerm('');setFullViewEmail(false);setMobileToolbarExpanded(false);}} onCompose={()=>{setComposeInitial({to:'',name:'',subject:'',body:''});setComposeOpen(true);}} counts={counts}/><div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-3"><div className="mb-2 flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-emerald-600"/><span className="text-xs font-semibold">Mailbox access</span></div><p className="truncate text-[11px] text-slate-500">{activeMailbox}</p><button onClick={()=>setShowEmailLogin(true)} className="mt-2 text-[11px] font-semibold">Manage accounts</button></div></aside>
    {mobileSidebar && <div className="absolute inset-0 z-50 md:hidden"><button className="absolute inset-0 bg-slate-950/40" onClick={()=>setMobileSidebar(false)}/><aside className="relative flex h-full max-h-full w-[min(86vw,320px)] min-h-0 flex-col overflow-y-auto overscroll-contain bg-white p-3 shadow-2xl"><GmailSidebar activeMailbox={activeMailbox} onSwitchMailbox={()=>{setMobileSidebar(false);setShowEmailLogin(true);}} canViewAccountability={isGlobalAdmin} activeFolder={activeFolder} onFolderChange={f=>{setActiveFolder(f);setSelectedEmailId(null);setMobileSidebar(false);setMobileToolbarExpanded(false);}} onCompose={()=>{setComposeInitial({to:'',name:'',subject:'',body:''});setComposeOpen(true);setMobileSidebar(false);}} counts={counts}/><div className="mt-4 shrink-0 rounded-2xl border border-slate-200 bg-slate-50 p-3"><div className="mb-2 flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-emerald-600"/><span className="text-xs font-semibold">Mailbox access</span></div><p className="truncate text-[11px] text-slate-500">{activeMailbox}</p><button onClick={()=>{setShowEmailLogin(true);setMobileSidebar(false);}} className="mt-2 text-[11px] font-semibold">Manage accounts</button></div></aside></div>}
    {!fullViewEmail && !isToolView && <section className={`${selectedEmailId?'hidden md:flex':'flex'} min-w-0 shrink-0 flex-col border-r border-slate-200 bg-white`} style={{width:selectedEmailId?listWidth:undefined,maxWidth:selectedEmailId?'44%':undefined,flex:selectedEmailId?'0 0 auto':'1 1 auto'}}><div className="flex items-center justify-between border-b border-slate-100 px-4 py-3"><div><div className="flex items-center gap-2"><h2 className="text-sm font-semibold capitalize">{activeFolder}</h2>{counts.unread>0&&<Badge className="rounded-full bg-slate-900 px-2 text-[10px] text-white">{counts.unread} new</Badge>}</div><p className="mt-0.5 text-[11px] text-slate-400">{folderEmails.length} conversation{folderEmails.length===1?'':'s'}</p></div><div className="flex items-center gap-1"><Button variant="ghost" size="icon" className="h-8 w-8" onClick={()=>{const all=new Set(folderEmails.map(e=>e.id));setCheckedIds(checkedIds.size===folderEmails.length?new Set():all);}}><CheckSquare className="h-4 w-4"/></Button><Button variant="ghost" size="icon" className="h-8 w-8" onClick={()=>setShowFilters(v=>!v)}><Filter className="h-4 w-4"/></Button><Button variant="ghost" size="icon" className="h-8 w-8"><MoreHorizontal className="h-4 w-4"/></Button></div></div>{checkedIds.size>0&&<div className="flex items-center gap-1 border-b border-slate-100 bg-slate-50 px-3 py-2"><span className="mr-auto text-xs font-medium">{checkedIds.size} selected</span><Button variant="ghost" size="sm" onClick={()=>handleBulkMove('archive')}><Archive className="mr-1.5 h-3.5 w-3.5"/>Archive</Button><Button variant="ghost" size="sm" className="text-red-600" onClick={()=>handleBulkMove('trash')}><Trash2 className="mr-1.5 h-3.5 w-3.5"/>Delete</Button></div>}<div className="email-list-scroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden">{loading&&folderEmails.length===0?<div className="space-y-2 p-3">{Array.from({length:7}).map((_,i)=><div key={i} className="h-20 animate-pulse rounded-2xl bg-slate-100"/>)}</div>:folderEmails.length===0?<div className="flex h-full min-h-[360px] flex-col items-center justify-center px-8 text-center"><div className="mb-4 flex h-16 w-16 items-center justify-center rounded-3xl bg-slate-100"><Inbox className="h-7 w-7 text-slate-400"/></div><p className="text-sm font-semibold">Nothing here yet</p><p className="mt-1 max-w-xs text-xs leading-5 text-slate-400">Your {activeFolder} messages will appear here when they arrive.</p></div>:folderEmails.map(email=><EmailListItem key={email.id} email={email} isSelected={selectedEmailId===email.id} isChecked={checkedIds.has(email.id)} onSelect={()=>activeFolder==='drafts'?handleOpenDraft(email):handleSelectEmail(email)} onCheck={c=>setCheckedIds(prev=>{const next=new Set(prev);if(c)next.add(email.id);else next.delete(email.id);return next;})} onStar={()=>toggleStar(email)}/>)}</div></section>}
    {selectedEmailId&&!fullViewEmail&&!isToolView&&<div className="hidden w-1.5 shrink-0 cursor-col-resize items-center justify-center bg-white hover:bg-slate-50 md:flex" onMouseDown={handleMouseDown}><GripVertical className="h-4 w-4 text-slate-300"/></div>}
    {activeFolder==='contacts'&&<ScrollArea className="min-w-0 flex-1 bg-slate-50 p-5"><div className="mb-5 flex items-center justify-between"><div><h2 className="text-lg font-semibold">Contacts</h2><p className="text-xs text-slate-500">Start conversations from your CRM contacts.</p></div><Badge variant="outline" className="rounded-full">{contacts.length}</Badge></div><div className="grid grid-cols-1 gap-3 lg:grid-cols-2 xl:grid-cols-3">{contacts.filter(c=>c.email).map(contact=><div key={contact.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><div className="flex items-center gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100"><User className="h-4 w-4"/></div><div className="min-w-0"><p className="truncate text-sm font-semibold">{contact.first_name||contact.last_name?`${contact.first_name||''} ${contact.last_name||''}`.trim():'No Name'}</p><p className="truncate text-xs text-slate-500">{contact.email}</p></div></div><Button variant="outline" size="sm" className="mt-3 w-full rounded-xl" onClick={()=>{setComposeInitial({to:contact.email||'',name:`${contact.first_name||''} ${contact.last_name||''}`.trim(),subject:'',body:''});setComposeOpen(true);}}><Mail className="mr-1.5 h-3.5 w-3.5"/>Email contact</Button></div>)}</div></ScrollArea>}
    {activeFolder==='templates'&&<ScrollArea className="min-w-0 flex-1 bg-slate-50 p-5"><AdminEmailTemplates onSelectTemplate={template=>{setComposeInitial({to:'',name:'',subject:template.subject,body:template.body});setComposeOpen(true);toast.success('Template loaded');}}/></ScrollArea>}
    {activeFolder==='bulk'&&<ScrollArea className="min-w-0 flex-1 bg-slate-50 p-5"><AdminBulkEmail/></ScrollArea>}
    {activeFolder==='automations'&&<ScrollArea className="min-w-0 flex-1 bg-slate-50 p-5"><AdminClientEngagementAutomations/></ScrollArea>}{activeFolder==='monitoring'&&<AdminEmailDeliveryMonitor mailboxEmail={activeMailbox || undefined} />}{activeFolder==='accountability'&&isGlobalAdmin&&<AdminEmailAccountability/>}
    {!isToolView&&<section className={`${selectedEmailId?'flex':'hidden md:flex'} min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-white ${fullViewEmail ? 'w-full max-w-full' : ''}`}>{selectedEmail?<><div className="flex shrink-0 items-center justify-between border-b border-slate-100 bg-white px-4 py-2.5 md:px-6"><div className="flex items-center gap-2"><span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100"><Send className="h-3.5 w-3.5"/></span><span className="text-xs text-slate-500">Conversation</span><span className="text-xs text-slate-300">•</span><span className="truncate text-xs font-medium">{selectedEmail.account_email || activeMailbox}</span></div>{!(selectedEmail.source === 'gmail' && selectedEmail._original?.gmail_owner_user_id !== user?.id) && <div className="flex items-center gap-1"><Button variant="ghost" size="icon" className="h-8 w-8" onClick={()=>toggleStar(selectedEmail)}><Star className={`h-4 w-4 ${selectedEmail.is_starred?'fill-current text-amber-500':'text-slate-400'}`}/></Button><Button variant="ghost" size="icon" className="h-8 w-8" onClick={()=>moveToFolder(selectedEmail,'archive')}><Archive className="h-4 w-4 text-slate-400"/></Button><Button variant="ghost" size="icon" className="h-8 w-8" onClick={()=>moveToFolder(selectedEmail,'trash')}><Trash2 className="h-4 w-4 text-slate-400"/></Button></div>}</div>{selectedEmail.source !== 'gmail' && <EmailAssignmentPanel mailboxEmail={selectedEmail.account_email || activeMailbox} provider={availableMailboxes.find(item => item.mailbox_email.toLowerCase() === String(selectedEmail.account_email || activeMailbox || '').toLowerCase())?.mailbox_provider || (selectedEmail.source === 'gmail' ? 'gmail' : activeAccount)} messageSource={selectedEmail.source} messageId={String(selectedEmail._original?.id || selectedEmail.id)} onUpdated={()=>{fetchEmailAssignments(selectedEmail.account_email || activeMailbox || undefined);fetchAllAdminEmails();}}/>}
<EmailReadingPane email={selectedEmail} threadEmails={threadEmails} currentUserId={user?.id} readOnly={selectedEmail.source === 'gmail' && selectedEmail._original?.gmail_owner_user_id !== user?.id} onBack={()=>{setSelectedEmailId(null);setFullViewEmail(false);}} onReply={handleReply} onForward={handleForward} onStar={toggleStar} onArchive={e=>moveToFolder(e,'archive')} onDelete={e=>moveToFolder(e,'trash')} onMarkRead={markRead} sending={sending} isFullView={fullViewEmail} onToggleFullView={()=>setFullViewEmail(v=>!v)}/></>:<div className="hidden h-full flex-col items-center justify-center bg-slate-50 px-8 text-center md:flex"><div className="mb-5 flex h-16 w-16 items-center justify-center rounded-3xl bg-white shadow-sm ring-1 ring-slate-200"><Sparkles className="h-7 w-7 text-slate-500"/></div><h2 className="text-lg font-semibold">Your inbox, organized</h2><p className="mt-2 max-w-sm text-sm leading-6 text-slate-500">Select a conversation to read, reply, forward, archive or connect it to your client workflow.</p><Button className="mt-5 rounded-xl bg-slate-900 text-white" onClick={()=>{setComposeInitial({to:'',name:'',subject:'',body:''});setComposeOpen(true);}}><Plus className="mr-2 h-4 w-4"/>Compose a message</Button></div>}</section>}
    </div><footer className="hidden shrink-0 items-center justify-between border-t border-slate-200 bg-white px-4 py-2 text-[10px] text-slate-400 md:flex"><span className="flex items-center gap-1.5"><ShieldCheck className="h-3 w-3 text-emerald-500"/>Mailbox access is permission-controlled</span><span className="flex items-center gap-1.5"><Clock3 className="h-3 w-3"/>{activeAccount==='gmail'?(syncingGmail?'Syncing Gmail…':'Gmail sync ready'):'Connected mail ready'}</span></footer></div><Button type="button" onClick={() => { setActiveDraftId(null); setComposeInitial({to:'',name:'',subject:'',body:''}); setComposeOpen(true); }} className={`${!isToolView ? 'fixed bottom-5 right-5 z-[90]' : 'hidden'} h-12 rounded-full bg-[#5b2a86] px-5 text-white shadow-2xl ring-2 ring-white/70 hover:bg-[#472069] focus-visible:ring-4 focus-visible:ring-[#b98719]`}><Plus className="mr-2 h-5 w-5" />Compose</Button><ComposeDialog open={composeOpen} onOpenChange={(open) => { setComposeOpen(open); if (!open) setActiveDraftId(null); }} onSend={handleComposeSend} onSaveDraft={handleSaveDraft} onDiscard={handleDiscardDraft} sending={sending} mailboxProvider={activeAccount} mailboxEmail={activeMailbox} initialTo={composeInitial.to} initialName={composeInitial.name} initialSubject={composeInitial.subject} initialBody={composeInitial.body}/></div>;
}
