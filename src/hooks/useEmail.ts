import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { emailService } from '@/services/emailClient';
import { useAuth } from '@/contexts/auth';

interface EmailLog {
  id: string;
  recipient_email: string;
  recipient_name: string | null;
  subject: string;
  body: string;
  status: string;
  folder?: 'sent' | 'archive' | 'trash';
  trashed_at?: string | null;
  sent_at: string;
  sender_id: string | null;
}

interface ContactMessage {
  id: string;
  name: string;
  email: string;
  phone: string;
  subject: string;
  message: string;
  responded: boolean;
  responded_at: string | null;
  created_at: string;
  folder?: 'inbox' | 'archive' | 'trash';
  trashed_at?: string | null;
}

interface UserContact {
  id: string;
  first_name: string | null;
  last_name: string | null;
  email: string;
}

export function useEmail() {
  const { user } = useAuth();
  const [sentEmails, setSentEmails] = useState<EmailLog[]>([]);
  const [inboxMessages, setInboxMessages] = useState<ContactMessage[]>([]);
  const [contacts, setContacts] = useState<UserContact[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  const fetchSentEmails = useCallback(async () => {
    try { setSentEmails(await emailService.getSentEmails()); }
    catch (error) { console.error('Error fetching sent emails:', error); }
  }, []);

  const fetchInboxMessages = useCallback(async (filter: 'all' | 'unread' | 'read' = 'all') => {
    try { setInboxMessages(await emailService.getInboxMessages(filter)); }
    catch (error) { console.error('Error fetching inbox messages:', error); }
  }, []);

  const fetchContacts = useCallback(async () => {
    try { setContacts(await emailService.getUserContacts()); }
    catch (error) { console.error('Error fetching contacts:', error); }
  }, []);

  const refreshAll = useCallback(async () => {
    setLoading(true);
    await Promise.all([fetchSentEmails(), fetchInboxMessages(), fetchContacts()]);
    setLoading(false);
  }, [fetchSentEmails, fetchInboxMessages, fetchContacts]);

  const sendEmail = useCallback(
    async (
      to: string,
      subject: string,
      body: string,
      recipientName?: string,
      fromMailbox?: string,
      cc?: string,
      bcc?: string,
      provider: 'resend' | 'gmail' = 'resend',
    ) => {
      setSending(true);
      try {
        const result = await emailService.sendEmail({
          to,
          name: recipientName,
          subject,
          body,
          fromMailbox,
          cc,
          bcc,
          provider,
        });
        if (result.success) {
          await fetchSentEmails();
          return result;
        }
        return { success: false, error: result.error };
      } catch (error: any) {
        return { success: false, error: error.message };
      } finally { setSending(false); }
    },
    [user, fetchSentEmails]
  );

  const replyToMessage = useCallback(
    async (message: ContactMessage, replySubject: string, replyBody: string, fromMailbox?: string, provider: 'resend' | 'gmail' = 'resend') => {
      setSending(true);
      try {
        const html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto"><div style="padding:30px;background:#fff"><p>Dear ${message.name},</p><div>${replyBody}</div><hr style="margin:20px 0;border:none;border-top:1px solid #eee"><p style="color:#666;font-size:12px">This is a reply to your message: "${message.subject}"</p></div></div>`;
        const { data, error: emailError } = provider === 'gmail'
          ? await supabase.functions.invoke('gmail-sync', { body: { action: 'send-message', mailboxEmail: fromMailbox, to: message.email, subject: replySubject, html } })
          : await supabase.functions.invoke('send-email', { body: { to: message.email, subject: replySubject, html, fromMailbox } });
        if (emailError) throw emailError;
        if (!data?.success) throw new Error(data?.error || 'The email service did not confirm that the reply was sent.');
        try {
          await emailService.markAsResponded(message.id, user?.id);
        } catch (markError: any) {
          await fetchInboxMessages();
          return { success: true, warning: `Reply sent, but the contact record could not be marked as responded: ${markError?.message || 'Unknown database error'}` };
        }
        await fetchInboxMessages();
        return { success: true, warning: data?.warning || (data?.saved === false ? 'The reply was sent, but mailbox history could not be saved.' : undefined) };
      } catch (error: any) {
        return { success: false, error: error.message };
      } finally { setSending(false); }
    },
    [user, fetchInboxMessages]
  );

  const deleteEmailLog = useCallback(async (id: string) => {
    try { await emailService.deleteEmailLog(id); const trashedAt = new Date().toISOString(); setSentEmails(prev => prev.map(email => email.id === id ? { ...email, folder: 'trash', trashed_at: trashedAt } : email)); return { success: true }; }
    catch (error: any) { return { success: false, error: error.message }; }
  }, []);

  const deleteMessage = useCallback(async (id: string) => {
    try { await emailService.deleteContactMessage(id); const trashedAt = new Date().toISOString(); setInboxMessages(prev => prev.map(msg => msg.id === id ? { ...msg, folder: 'trash', trashed_at: trashedAt } : msg)); return { success: true }; }
    catch (error: any) { return { success: false, error: error.message }; }
  }, []);

  useEffect(() => {
    refreshAll();
    const emailLogsChannel = supabase.channel('email-logs-changes').on('postgres_changes', { event: '*', schema: 'public', table: 'email_logs' }, fetchSentEmails).subscribe();
    const contactChannel = supabase.channel('contact-messages-changes').on('postgres_changes', { event: '*', schema: 'public', table: 'contact_messages' }, () => fetchInboxMessages()).subscribe();
    return () => { supabase.removeChannel(emailLogsChannel); supabase.removeChannel(contactChannel); };
  }, []);

  return {
    sentEmails,
    inboxMessages,
    contacts,
    loading,
    sending,
    unreadCount: inboxMessages.filter(m => !m.responded).length,
    sendEmail,
    replyToMessage,
    deleteEmailLog,
    deleteMessage,
    fetchSentEmails,
    fetchInboxMessages,
    fetchContacts,
    refreshAll,
  };
}

export default useEmail;
