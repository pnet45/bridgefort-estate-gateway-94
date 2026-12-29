import { useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { Bot, ClipboardList, LoaderCircle, MessageCircle, Send, X, Mail, Mic, MicOff, Volume2, Move } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { setRememberMe, supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/auth';
import { hasPermission, isAdminRole } from '@/lib/rbac';

type EmailDraft = {
  to: string | null;
  subject: string;
  body: string;
};

type NextAction = { label: string; href: string };

type AdminLink = {
  label: string;
  href: string;
};

type TrackedInquiry = {
  id: string;
  tracking_number: string;
  actor_type: string;
  status: string;
  updated_at: string;
};

type BrowserSpeechRecognitionEvent = Event & {
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [index: number]: { transcript: string };
    };
  };
};

type BrowserSpeechRecognition = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

type BrowserSpeechRecognitionConstructor = new () => BrowserSpeechRecognition;

type ChatMessage = {
  role: 'user' | 'assistant';
  content: string;
  emailDraft?: EmailDraft | null;
  nextAction?: NextAction | null;
};

const INITIAL_MESSAGE: ChatMessage = {
  role: 'assistant',
  content:
    "Hello, I'm Leo, the Bridgefort Homes assistant. I can help with your service journey, property questions, and follow-up. I only use information you are authorized to see.",
};

const SUGGESTED_QUESTIONS = [
  'Which properties are currently available?',
  'What public services do you offer?',
  'How can I book a viewing?',
];

const getAssistantErrorDetails = async (error: unknown) => {
  if (typeof error !== 'object' || error === null || !('context' in error)) return null;
  const context = error.context;
  if (!(context instanceof Response)) return null;
  try {
    const body: unknown = await context.clone().json();
    if (
      typeof body === 'object' &&
      body !== null &&
      'error' in body &&
      typeof body.error === 'string'
    ) {
      return {
        message: body.error,
        requiresAuth: 'requiresAuth' in body && body.requiresAuth === true,
      };
    }
  } catch {
    return null;
  }
  return null;
};

const PropertyAssistant = ({ adminRoute = false }: { adminRoute?: boolean }) => {
  const { user, loading: authLoading, userRole, permissions, signIn, signInWithGoogle } = useAuth();
  const location = useLocation();
  const isAdmin = isAdminRole(userRole) || permissions.some((permission) => permission.startsWith('admin:'));
  const [isOpen, setIsOpen] = useState(false);
  const [launcherVisible, setLauncherVisible] = useState(true);
  const [launcherCompact, setLauncherCompact] = useState(false);
  const [launcherPosition, setLauncherPosition] = useState<{ left: number | null; bottom: number }>({ left: adminRoute ? 24 : null, bottom: 24 });
  const [launcherActivity, setLauncherActivity] = useState(0);
  const [messages, setMessages] = useState<ChatMessage[]>([INITIAL_MESSAGE]);
  useEffect(() => {
    if (!isOpen) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [isOpen]);

  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState('');
  const [authRequired, setAuthRequired] = useState(false);
  const [authPendingMessage, setAuthPendingMessage] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [trackingNumber, setTrackingNumber] = useState('');
  const [conversationId, setConversationId] = useState('');
  const [adminLinks, setAdminLinks] = useState<AdminLink[]>([]);
  const [inquiryPanelOpen, setInquiryPanelOpen] = useState(false);
  const [trackedInquiries, setTrackedInquiries] = useState<TrackedInquiry[]>([]);
  const [selectedInquiry, setSelectedInquiry] = useState('');
  const [selectedInquiryMessages, setSelectedInquiryMessages] = useState<ChatMessage[]>([]);
  const [isListening, setIsListening] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{ pointerId: number; startX: number; startY: number; startLeft: number; startBottom: number; moved: boolean } | null>(null);
  const draggedRef = useRef(false);

  useEffect(() => {
    if (!user) {
      setConversationId('');
      setTrackingNumber('');
      setMessages([INITIAL_MESSAGE]);
      return;
    }
    let cancelled = false;
    if (sessionStorage.getItem('leo-open-after-auth') === 'true') {
      sessionStorage.removeItem('leo-open-after-auth');
      setIsOpen(true);
    }
    if (sessionStorage.getItem('leo-auth-after-google') === 'true') {
      sessionStorage.removeItem('leo-auth-after-google');
      setAuthRequired(false);
      setError('You’re signed in. Ask Leo your account question again to continue.');
    }
    const savedConversation = sessionStorage.getItem(`leo-conversation:${user.id}`);
    if (savedConversation) {
      setConversationId(savedConversation);
      supabase.functions.invoke('property-assistant', {
        body: { action: 'load', conversationId: savedConversation },
      }).then(({ data, error: loadError }) => {
        if (cancelled) return;
        if (loadError || !Array.isArray(data?.messages)) {
          setConversationId('');
          sessionStorage.removeItem(`leo-conversation:${user.id}`);
          setError('Leo could not restore this conversation. You can still start a new message.');
          return;
        }
        setTrackingNumber(typeof data.trackingNumber === 'string' ? data.trackingNumber : '');
        setMessages([
          INITIAL_MESSAGE,
          ...data.messages.filter((message: unknown): message is ChatMessage =>
            typeof message === 'object' &&
            message !== null &&
            'role' in message &&
            (message.role === 'user' || message.role === 'assistant') &&
            'content' in message &&
            typeof message.content === 'string'
          ),
        ]);
      }).catch(() => {
        if (cancelled) return;
        setConversationId('');
        sessionStorage.removeItem(`leo-conversation:${user.id}`);
        setError('Leo could not restore this conversation. You can still start a new message.');
      });
    }
    return () => { cancelled = true; };
  }, [user]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [isOpen, messages, error]);

  useEffect(() => {
    if (isOpen) inputRef.current?.focus();
  }, [isOpen]);

  // Leo's launcher gently tucks away when idle and returns later. Any user
  // interaction restarts the cycle; an open chat is never auto-hidden.
  useEffect(() => {
    if (isOpen) return;
    let compactTimer = 0;
    let hideTimer = 0;
    let reappearTimer = 0;
    let repeatTimer = 0;
    const scheduleCycle = () => {
      compactTimer = window.setTimeout(() => setLauncherCompact(true), 12000);
      hideTimer = window.setTimeout(() => setLauncherVisible(false), 30000);
      reappearTimer = window.setTimeout(() => {
        setLauncherVisible(true);
        setLauncherCompact(false);
        repeatTimer = window.setTimeout(scheduleCycle, 15000);
      }, 52000);
    };
    scheduleCycle();
    return () => {
      window.clearTimeout(compactTimer);
      window.clearTimeout(hideTimer);
      window.clearTimeout(reappearTimer);
      window.clearTimeout(repeatTimer);
    };
  }, [isOpen, launcherActivity]);

  useEffect(() => {
    if (!isOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [isOpen]);

  useEffect(() => {
    const recognitionConstructor =
      (window as Window & {
        SpeechRecognition?: BrowserSpeechRecognitionConstructor;
        webkitSpeechRecognition?: BrowserSpeechRecognitionConstructor;
      }).SpeechRecognition ??
      (window as Window & {
        webkitSpeechRecognition?: BrowserSpeechRecognitionConstructor;
      }).webkitSpeechRecognition;

    setVoiceSupported(Boolean(recognitionConstructor));
    if (!recognitionConstructor) return;

    const recognition = new recognitionConstructor();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = 'en-NG';
    recognition.onresult = (event) => {
      let transcript = '';
      for (let index = 0; index < event.results.length; index += 1) {
        transcript += event.results[index]?.[0]?.transcript ?? '';
      }
      if (transcript.trim()) setInput(transcript.trim());
    };
    recognition.onend = () => setIsListening(false);
    recognition.onerror = (event) => {
      setIsListening(false);
      if (event.error !== 'aborted' && event.error !== 'no-speech') {
        setError('Leo could not hear that. You can continue with text.');
      }
    };
    recognitionRef.current = recognition;

    return () => {
      recognition.abort();
      recognitionRef.current = null;
    };
  }, []);

  const speakText = (text: string) => {
    if (!('speechSynthesis' in window)) {
      setError('Spoken replies are not supported by this browser.');
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-NG';
    utterance.rate = 0.95;
    utterance.pitch = 1;
    window.speechSynthesis.speak(utterance);
  };

  const toggleVoiceInput = () => {
    if (!voiceSupported || isSending) return;
    const recognition = recognitionRef.current;
    if (!recognition) return;
    setError('');
    if (isListening) {
      recognition.stop();
      return;
    }
    try {
      recognition.start();
      setIsListening(true);
    } catch {
      setIsListening(false);
      setError('Voice input could not start. Please try again or use text.');
    }
  };

  if (adminRoute && !isAdmin) return null;

  const openAssistant = () => {
    setLauncherActivity(value => value + 1);
    setLauncherVisible(true);
    setLauncherCompact(false);
    setIsOpen((open) => !open);
  };

  const startLauncherDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !(event.target as HTMLElement).closest('button[aria-haspopup="dialog"]')) return;
    const rect = event.currentTarget.getBoundingClientRect();
    dragStateRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startLeft: rect.left,
      startBottom: window.innerHeight - rect.bottom,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const moveLauncher = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < 7) return;
    drag.moved = true;
    const rect = event.currentTarget.getBoundingClientRect();
    const left = Math.max(8, Math.min(window.innerWidth - rect.width - 8, drag.startLeft + dx));
    const bottom = Math.max(8, Math.min(window.innerHeight - rect.height - 8, drag.startBottom - dy));
    setLauncherPosition({ left, bottom });
  };

  const finishLauncherDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (drag.moved) {
      draggedRef.current = true;
      setLauncherActivity(value => value + 1);
      setLauncherVisible(true);
      setLauncherCompact(false);
    }
    dragStateRef.current = null;
  };

  const sendChatMessage = async (content: string, addUserMessage = true) => {
    if (!content || isSending) return;
    if (addUserMessage) {
      setMessages((current) => [...current, { role: 'user', content }]);
      setAuthPendingMessage('');
    }
    setInput('');
    setError('');
    setAuthRequired(false);
    setIsSending(true);

    try {
      const { data: { session } } = await supabase.auth.getSession();
      const activeUser = session?.user ?? user;
      const history = !activeUser
        ? messages.slice(-5).map(({ role, content: messageContent }) => ({
          role,
          content: messageContent.slice(-1000),
        }))
        : undefined;
      const { data, error: invokeError } = await supabase.functions.invoke(
        'property-assistant',
        {
          body: {
            action: 'chat',
            message: content,
            ...(activeUser && conversationId ? { conversationId } : {}),
            ...(history ? { history } : {}),
          },
          ...(!activeUser ? { headers: { Authorization: '' } } : {}),
        },
      );
      if (activeUser && typeof data?.conversationId === 'string') {
        setConversationId(data.conversationId);
        sessionStorage.setItem(`leo-conversation:${activeUser.id}`, data.conversationId);
      }
      if (typeof data?.trackingNumber === 'string') setTrackingNumber(data.trackingNumber);
      if (invokeError) {
        const details = await getAssistantErrorDetails(invokeError);
        if (details?.requiresAuth) {
          setMessages((current) => {
            const latestMessage = current[current.length - 1];
            return latestMessage?.role === 'user' && latestMessage.content === content
              ? current.slice(0, -1)
              : current;
          });
          setAuthRequired(true);
          setAuthPendingMessage(content);
          setError('');
          setInput('');
          return;
        }
        throw new Error(details?.message ?? 'Leo could not process that message.');
      }
      if (typeof data?.reply !== 'string' || !data.reply.trim()) {
        throw new Error('The assistant returned an empty response.');
      }
      setAdminLinks(Array.isArray(data.adminLinks) ? data.adminLinks : []);
      setMessages((current) => [...current, {
        role: 'assistant',
        content: data.reply,
        emailDraft: data.emailDraft ?? null,
        nextAction: data.nextAction ?? null,
      }]);
      if (data.emailStatus === 'sent') {
        setMessages((current) => [...current, {
          role: 'assistant',
          content: `I sent the follow-up to your verified account email. Reference: ${data.trackingNumber}.`,
        }]);
      } else if (data.emailStatus === 'send_failed') {
        setMessages((current) => [...current, {
          role: 'assistant',
          content: 'I could not send the follow-up email, but your chat and enquiry reference are saved. Please try again later or contact our team.',
        }]);
      } else if (data.emailStatus === 'not_verified') {
        setMessages((current) => [...current, {
          role: 'assistant',
          content: 'I could not email you because your account email is not verified. Please verify it in your account settings.',
        }]);
      } else if (data.emailStatus === 'not_configured') {
        setMessages((current) => [...current, {
          role: 'assistant',
          content: 'Email follow-up is not configured yet. Your chat is saved under the tracking reference shown above.',
        }]);
      } else if (data.emailStatus === 'rate_limited') {
        setMessages((current) => [...current, {
          role: 'assistant',
          content: 'I reached the daily limit for automatic email follow-ups. Your enquiry remains saved under the tracking reference shown above.',
        }]);
      }
    } catch (sendError) {
      setInput(content);
      setError(
        (sendError instanceof Error ? sendError.message : null) ??
          "Leo is temporarily unavailable. Your tracking reference and saved messages are kept; please try again.",
      );
    } finally {
      setIsSending(false);
    }
  };

  const sendMessage = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const content = input.trim();
    if (!content || isSending || authLoading) return;
    await sendChatMessage(content);
  };

  const signInForLeo = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isAuthenticating) return;

    setAuthError('');
    setIsAuthenticating(true);
    setRememberMe(true);
    try {
      const { error: signInError } = await signIn(authEmail, authPassword);
      if (signInError) {
        setAuthError(signInError.message);
        return;
      }

      const { data: { user: signedInUser } } = await supabase.auth.getUser();
      if (signedInUser) {
        const { data: lockCheck } = await supabase
          .from('profiles')
          .select('account_locked, account_locked_reason')
          .eq('id', signedInUser.id)
          .single();

        if (lockCheck?.account_locked) {
          await supabase.auth.signOut();
          setAuthError(
            lockCheck.account_locked_reason
              ? `This account is locked: ${lockCheck.account_locked_reason}`
              : 'This account is locked. Contact Bridgefort support for help.',
          );
          return;
        }
      }

      setAuthRequired(false);
      setAuthPassword('');
      const pendingMessage = authPendingMessage;
      setAuthPendingMessage('');
      if (pendingMessage) await sendChatMessage(pendingMessage);
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Sign-in could not be completed. Please try again.');
    } finally {
      setIsAuthenticating(false);
    }
  };

  const signInWithGoogleForLeo = async () => {
    if (isAuthenticating) return;
    setAuthError('');
    setIsAuthenticating(true);
    setRememberMe(true);
    sessionStorage.setItem('leo-open-after-auth', 'true');
    sessionStorage.setItem('leo-auth-after-google', 'true');
    sessionStorage.setItem(
      'bf-post-auth-next',
      `${location.pathname}${location.search}${location.hash}`,
    );
    try {
      const { error: signInError } = await signInWithGoogle();
      if (signInError) {
        sessionStorage.removeItem('leo-open-after-auth');
        sessionStorage.removeItem('leo-auth-after-google');
        sessionStorage.removeItem('bf-post-auth-next');
        setAuthError(signInError.message);
      }
    } catch (error) {
      sessionStorage.removeItem('leo-open-after-auth');
      sessionStorage.removeItem('leo-auth-after-google');
      sessionStorage.removeItem('bf-post-auth-next');
      setAuthError(error instanceof Error ? error.message : 'Google sign-in could not be started.');
    } finally {
      setIsAuthenticating(false);
    }
  };

  const sendAdminDraft = async (draft: EmailDraft) => {
    if (!draft.to || !user) {
      setError('Leo could not identify a recipient. Ask him to revise the draft with the intended email address.');
      return;
    }
    const confirmation = window.confirm(
      `Send this email from your authorized Bridgefort mailbox?\n\nTo: ${draft.to}\nSubject: ${draft.subject}`,
    );
    if (!confirmation) return;

    setError('');
    setIsSending(true);
    const safeHtml = draft.body.split(/\r?\n/).map((line) =>
      `<p>${line.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;') || ' '}</p>`
    ).join('');
    try {
      const { error: emailError } = await supabase.functions.invoke('send-email', {
        body: {
          to: draft.to,
          subject: draft.subject.replace(/[\r\n\0]/g, ' ').trim(),
          text: draft.body,
          html: safeHtml,
        },
      });
      if (emailError) throw emailError;
      setMessages((current) => [...current, {
        role: 'assistant',
        content: `The email was sent to ${draft.to}. Reference: ${trackingNumber}.`,
      }]);
    } catch {
      setError('The email was not sent. Check your authorized mailbox access and try again.');
    } finally {
      setIsSending(false);
    }
  };

  const toggleInquiryMonitor = async () => {
    if (inquiryPanelOpen) {
      setInquiryPanelOpen(false);
      setSelectedInquiry('');
      setSelectedInquiryMessages([]);
      return;
    }
    setError('');
    setIsSending(true);
    try {
      const { data, error: listError } = await supabase.functions.invoke('property-assistant', {
        body: { action: 'list_inquiries' },
      });
      if (listError) throw listError;
      setTrackedInquiries(Array.isArray(data?.inquiries) ? data.inquiries : []);
      setInquiryPanelOpen(true);
    } catch {
      setError('Leo could not load enquiry tracking. Confirm you have CRM viewing permission.');
    } finally {
      setIsSending(false);
    }
  };

  const openTrackedInquiry = async (inquiry: TrackedInquiry) => {
    setError('');
    setIsSending(true);
    try {
      const { data, error: loadError } = await supabase.functions.invoke('property-assistant', {
        body: { action: 'load_inquiry', conversationId: inquiry.id },
      });
      if (loadError) throw loadError;
      setSelectedInquiry(inquiry.id);
      setSelectedInquiryMessages(Array.isArray(data?.messages) ? data.messages : []);
    } catch {
      setError('This enquiry transcript could not be loaded with your current permissions.');
    } finally {
      setIsSending(false);
    }
  };

  const startNewInquiry = () => {
    if (user) sessionStorage.removeItem(`leo-conversation:${user.id}`);
    setConversationId('');
    setTrackingNumber('');
    setMessages([INITIAL_MESSAGE]);
    setError('');
    setAuthRequired(false);
    setAuthPendingMessage('');
    setAuthError('');
  };

  return (
    <div
      className=""
      style={{ position: 'fixed', zIndex: 60, left: launcherPosition.left ?? undefined, right: launcherPosition.left === null ? 16 : undefined, bottom: 'calc(env(safe-area-inset-bottom, 0px) + ' + launcherPosition.bottom + 'px)' }}
      onPointerDown={startLauncherDrag}
      onPointerMove={moveLauncher}
      onPointerUp={finishLauncherDrag}
      onPointerCancel={finishLauncherDrag}
    >
      {isOpen && (
        <section
          id="bridgefort-assistant-dialog"
          role="dialog"
          aria-labelledby="bridgefort-assistant-title"
          className={`fixed bottom-[calc(env(safe-area-inset-bottom,0px)+5rem)] left-3 right-3 z-[70] mx-auto flex h-[min(32rem,calc(100dvh-7rem))] max-h-[calc(100dvh-6rem)] w-auto max-w-[22rem] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl sm:bottom-24 ${adminRoute ? "sm:left-4 sm:right-auto" : "sm:left-auto sm:right-4"} sm:mx-0`}
        >
          <header className="flex items-center justify-between bg-estate-blue px-4 py-3 text-white">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15">
                <Bot size={20} aria-hidden="true" />
              </span>
              <div>
                <h2 id="bridgefort-assistant-title" className="text-sm font-semibold">Bridgefort Assistant</h2>
                <p className="text-xs text-white/80">
                  {user ? 'Leo · Your Bridgefort service journey' : 'Leo · Public property and service help'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="min-h-11 text-white hover:bg-white/15 hover:text-white"
                onClick={startNewInquiry}
              >
                New enquiry
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-11 w-11 text-white hover:bg-white/15 hover:text-white"
                onClick={() => setIsOpen(false)}
                aria-label="Close assistant"
              >
                <X size={18} />
              </Button>
            </div>
          </header>

          <div
            className="flex-1 space-y-3 overflow-y-auto bg-slate-50 p-4"
            aria-live="polite"
            aria-relevant="additions text"
          >
            <p className="text-xs leading-5 text-slate-600">
              {user
                ? "Sign-in verified · Messages may be processed by Bridgefort's configured AI service and are saved under your account until it is deleted. Do not share passwords or payment credentials."
                : "Ask about published properties and public services without signing in. Messages may be processed by Bridgefort's AI service; guest chats are not saved. Sign in for personal or restricted information."}
            </p>
            {trackingNumber && (
              <p className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-medium text-blue-900">
                Enquiry reference: <span className="font-bold">{trackingNumber}</span>
              </p>
            )}
            {isAdmin && hasPermission(permissions, 'admin:view_crm') && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-fit"
                onClick={() => void toggleInquiryMonitor()}
                disabled={isSending}
              >
                <ClipboardList size={16} />
                {inquiryPanelOpen ? 'Close enquiry monitor' : 'Monitor enquiries'}
              </Button>
            )}
            {inquiryPanelOpen && (
              <section aria-label="Tracked enquiries" className="space-y-2 rounded-lg border bg-white p-3">
                <h3 className="font-semibold text-slate-900">Recent tracked enquiries</h3>
                {trackedInquiries.length === 0 && (
                  <p className="text-sm text-slate-600">No tracked enquiries yet.</p>
                )}
                {trackedInquiries.map((inquiry) => (
                  <button
                    key={inquiry.id}
                    type="button"
                    onClick={() => void openTrackedInquiry(inquiry)}
                    className="flex w-full items-center justify-between gap-2 rounded-md border p-2 text-left text-sm hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-estate-blue"
                  >
                    <span>
                      <span className="block font-semibold text-estate-blue">{inquiry.tracking_number}</span>
                      <span className="text-xs text-slate-600">{inquiry.actor_type} · {inquiry.status}</span>
                    </span>
                    <time className="text-xs text-slate-500" dateTime={inquiry.updated_at}>
                      {new Date(inquiry.updated_at).toLocaleDateString()}
                    </time>
                  </button>
                ))}
                {selectedInquiry && (
                  <div className="max-h-48 space-y-2 overflow-y-auto border-t pt-2">
                    {selectedInquiryMessages.map((message, index) => (
                      <p key={`${selectedInquiry}-${index}`} className="whitespace-pre-wrap text-sm text-slate-700">
                        <strong>{message.role === 'user' ? 'User' : 'Leo'}:</strong> {message.content}
                      </p>
                    ))}
                  </div>
                )}
              </section>
            )}
            {messages.map((message, index) => (
              <div key={`${index}-${message.role}`}>
                <div
                  className={`max-w-[88%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-base leading-6 ${
                    message.role === 'user'
                      ? 'ml-auto rounded-br-sm bg-estate-blue text-white'
                      : 'rounded-bl-sm border border-slate-200 bg-white text-slate-800'
                  }`}
                >
                  {message.content}
                </div>
                {message.role === 'assistant' && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="mt-1 h-8 px-2 text-slate-600"
                    onClick={() => speakText(message.content)}
                    aria-label="Hear Leo's reply"
                  >
                    <Volume2 size={15} />
                    Hear Leo
                  </Button>
                )}
                {message.nextAction && !isAdmin && (
                  <div className="mt-2">
                    <Link
                      to={message.nextAction.href}
                      className="inline-flex items-center rounded-lg bg-estate-blue px-3 py-2 text-sm font-semibold text-white hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-estate-blue"
                    >
                      {message.nextAction.label}
                    </Link>
                  </div>
                )}
                {message.emailDraft && isAdmin && (
                  <div className="mt-2 space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
                    <div className="flex items-center gap-2 font-semibold text-amber-950">
                      <Mail size={16} aria-hidden="true" /> Email draft — review before sending
                    </div>
                    <p><strong>To:</strong> {message.emailDraft.to || 'Recipient needed'}</p>
                    <p><strong>Subject:</strong> {message.emailDraft.subject}</p>
                    <p className="whitespace-pre-wrap">{message.emailDraft.body}</p>
                    <Button
                      type="button"
                      size="sm"
                      disabled={isSending || !message.emailDraft.to}
                      onClick={() => void sendAdminDraft(message.emailDraft!)}
                    >
                      Confirm and send
                    </Button>
                  </div>
                )}
              </div>
            ))}
            {messages.length === 1 && !authRequired && !isSending && (
              <section aria-label="Suggested questions" className="space-y-2">
                <p className="text-sm font-medium text-slate-700">Try asking about:</p>
                <div className="flex flex-wrap gap-2">
                  {SUGGESTED_QUESTIONS.map((question) => (
                    <Button
                      key={question}
                      type="button"
                      variant="outline"
                      className="h-auto min-h-11 whitespace-normal px-3 py-2 text-left"
                      onClick={() => void sendChatMessage(question)}
                    >
                      {question}
                    </Button>
                  ))}
                </div>
              </section>
            )}
            {authRequired && !user && (
              <section
                aria-labelledby="leo-sign-in-title"
                className="space-y-3 rounded-xl border border-blue-200 bg-white p-4 shadow-sm"
              >
                <div>
                  <h3 id="leo-sign-in-title" className="font-semibold text-slate-900">
                    Sign in for secure account help
                  </h3>
                  <p className="mt-1 text-sm leading-5 text-slate-600">
                    Leo needs to verify your account before accessing personal or restricted information.
                  </p>
                </div>
                <form onSubmit={signInForLeo} className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="leo-sign-in-email">Email</Label>
                    <Input
                      id="leo-sign-in-email"
                      type="email"
                      autoComplete="email"
                      inputMode="email"
                      value={authEmail}
                      onChange={(event) => setAuthEmail(event.target.value)}
                      required
                      disabled={isAuthenticating}
                      className="h-11 focus-visible:ring-estate-blue"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="leo-sign-in-password">Password</Label>
                    <Input
                      id="leo-sign-in-password"
                      type="password"
                      autoComplete="current-password"
                      value={authPassword}
                      onChange={(event) => setAuthPassword(event.target.value)}
                      required
                      disabled={isAuthenticating}
                      className="h-11 focus-visible:ring-estate-blue"
                    />
                  </div>
                  {authError && <p className="text-sm text-red-700" role="alert">{authError}</p>}
                  <Button type="submit" className="h-11 w-full" disabled={isAuthenticating}>
                    {isAuthenticating ? <LoaderCircle size={16} className="animate-spin" /> : null}
                    Sign in securely
                  </Button>
                </form>
                <div className="relative py-1 text-center">
                  <span className="relative z-10 bg-white px-2 text-xs text-slate-500">or</span>
                  <span className="absolute inset-x-0 top-1/2 border-t border-slate-200" aria-hidden="true" />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 w-full"
                  onClick={() => void signInWithGoogleForLeo()}
                  disabled={isAuthenticating}
                >
                  <span className="font-bold text-[#4285F4]" aria-hidden="true">G</span>
                  Continue with Google
                </Button>
                <p className="text-center text-sm text-slate-600">
                  <Link
                    to={`/auth?next=${encodeURIComponent(`${location.pathname}${location.search}${location.hash}`)}`}
                    className="text-estate-blue underline underline-offset-2 hover:text-estate-darkBlue"
                  >
                    Forgot your password?
                  </Link>
                </p>
              </section>
            )}
            {isAdmin && adminLinks.length > 0 && (
              <nav aria-label="Admin console shortcuts" className="flex flex-wrap gap-2">
                {adminLinks.map((link) => (
                  <Link
                    key={link.href}
                    to={link.href}
                    className="rounded-full border border-estate-blue/30 bg-white px-3 py-2 text-sm text-estate-blue underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-estate-blue"
                  >
                    {link.label}
                  </Link>
                ))}
              </nav>
            )}
            {isSending && (
              <div className="flex items-center gap-2 text-sm text-slate-500" role="status">
                <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />
                Thinking…
              </div>
            )}
            {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
            <div ref={messagesEndRef} />
          </div>

          <form onSubmit={sendMessage} className="flex items-center gap-2 border-t bg-white p-3">
            {voiceSupported && (
              <Button
                type="button"
                variant={isListening ? "default" : "outline"}
                size="icon"
                className="h-11 w-11 shrink-0 rounded-full"
                onClick={toggleVoiceInput}
                disabled={isSending}
                aria-label={isListening ? 'Stop voice input' : 'Start voice input'}
                title={isListening ? 'Stop voice input' : 'Speak to Leo'}
              >
                {isListening ? <MicOff size={17} /> : <Mic size={17} />}
              </Button>
            )}
            <label className="sr-only" htmlFor="property-assistant-message">
              Ask a question
            </label>
            <input
              id="property-assistant-message"
              ref={inputRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              maxLength={1500}
              placeholder="Ask about properties or services…"
              disabled={isSending || authLoading}
              className="h-11 min-w-0 flex-1 rounded-full border border-slate-300 px-4 text-base focus-visible:border-estate-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-estate-blue focus-visible:ring-offset-2 disabled:bg-slate-100"
            />
            <Button
              type="submit"
              size="icon"
              className="h-11 w-11 shrink-0 rounded-full"
              disabled={!input.trim() || isSending || authLoading}
              aria-label="Send message"
            >
              <Send size={17} />
            </Button>
          </form>
        </section>
      )}

      {launcherVisible && <Button
        type="button"
        className={`touch-none h-11 w-11 min-w-11 rounded-full bg-primary p-0 text-white shadow-lg hover:bg-primary/90 sm:h-14 sm:w-auto sm:min-w-12 sm:px-4 ${launcherCompact && !isOpen ? 'sm:w-14 sm:px-0' : ''}`}
        onClick={() => {
          if (draggedRef.current) { draggedRef.current = false; return; }
          openAssistant();
        }}
        aria-label={isOpen ? 'Close Leo chat' : 'Chat with Leo'}
        title="Hold and drag to move Leo"
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-controls="bridgefort-assistant-dialog"
      >
        {isOpen ? <X size={20} /> : <MessageCircle size={20} className="sm:hidden" />}
        {!isOpen && <span className="hidden sm:inline-flex"><Move size={15} /><MessageCircle size={19} /></span>}
        <span className="hidden sm:inline">{isOpen ? 'Close Leo' : 'Chat with Leo'}</span>
      </Button>}
    </div>
  );
};

export default PropertyAssistant;
