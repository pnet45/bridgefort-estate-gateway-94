import React from 'react';
import { format, isToday, isThisYear } from 'date-fns';
import { Star, Paperclip } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';

export interface UnifiedEmail {
  id: string;
  from_email: string;
  from_name: string;
  to_email: string;
  to_name: string;
  subject: string;
  body: string;
  html?: string;
  created_at: string;
  is_read: boolean;
  is_starred: boolean;
  folder: string;
  source: string;
  account_email?: string | null;
  gmail_google_account_email?: string | null;
  cc_email?: string;
  bcc_email?: string;
  has_attachments?: boolean;
  thread_id?: string;
  _original?: any;
}

interface EmailListItemProps {
  email: UnifiedEmail;
  isSelected: boolean;
  isChecked: boolean;
  onSelect: () => void;
  onCheck: (checked: boolean) => void;
  onStar: () => void;
}

function formatEmailDate(dateStr: string) {
  const d = new Date(dateStr);
  if (isToday(d)) return format(d, 'h:mm a');
  if (isThisYear(d)) return format(d, 'MMM d');
  return format(d, 'MMM d, yyyy');
}

const initialsFor = (name: string, email: string) => {
  const source = (name || email || '?').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return source.slice(0, 2).toUpperCase();
};

const avatarPalette = [
  'bg-violet-500', 'bg-rose-500', 'bg-amber-500', 'bg-emerald-500',
  'bg-sky-500', 'bg-fuchsia-500', 'bg-orange-500', 'bg-teal-500',
];
const avatarColorFor = (seed: string) => {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return avatarPalette[hash % avatarPalette.length];
};

const sourcePresentation = (source: string) => {
  switch (source) {
    case 'gmail': return { label: 'Gmail', tone: 'border-blue-200 bg-blue-50 text-blue-700' };
    case 'resend': return { label: 'Department', tone: 'border-violet-200 bg-violet-50 text-violet-700' };
    case 'contact_form': return { label: 'Website', tone: 'border-emerald-200 bg-emerald-50 text-emerald-700' };
    case 'email_log': return { label: 'My account', tone: 'border-slate-200 bg-slate-100 text-slate-700' };
    case 'draft': return { label: 'Draft', tone: 'border-amber-200 bg-amber-50 text-amber-700' };
    case 'travel_booking': return { label: 'Travel', tone: 'border-cyan-200 bg-cyan-50 text-cyan-700' };
    case 'compose': return { label: 'Sent', tone: 'border-slate-200 bg-slate-100 text-slate-700' };
    default: return { label: source.replace(/_/g, ' ') || 'Mail', tone: 'border-slate-200 bg-slate-100 text-slate-700' };
  }
};

const EmailListItem: React.FC<EmailListItemProps> = ({
  email, isSelected, isChecked, onSelect, onCheck, onStar
}) => {
  const displayName = email.from_name || email.from_email || 'Unknown';
  const source = sourcePresentation(email.source);
  return (
    <div
      onClick={onSelect}
      className={`flex items-center gap-3 mx-2 my-1 px-3 py-2.5 rounded-2xl cursor-pointer transition-all group ${
        isSelected
          ? 'bg-primary/15 shadow-md ring-1 ring-primary/30'
          : email.is_read ? 'hover:bg-white/70' : 'bg-white/60 hover:bg-white/80 shadow-sm'
      }`}
    >
      <Checkbox
        checked={isChecked}
        onCheckedChange={(c) => { onCheck(!!c); }}
        onClick={(e) => e.stopPropagation()}
        className="shrink-0"
      />
      <div className={`h-9 w-9 rounded-full shrink-0 flex items-center justify-center text-white text-xs font-semibold ${avatarColorFor(displayName)}`}>
        {initialsFor(email.from_name, email.from_email)}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <span className={`truncate text-sm ${!email.is_read ? 'font-semibold text-foreground' : 'text-muted-foreground'}`}>
            {displayName}
          </span>
          <span title={format(new Date(email.created_at), 'dd MMM yyyy, h:mm a')} className={`text-[11px] shrink-0 ${!email.is_read ? 'font-semibold text-foreground' : 'text-muted-foreground'}`}>
            {formatEmailDate(email.created_at)}
          </span>
        </div>
        <div className="flex min-w-0 items-center gap-1.5">
          <span className={`min-w-0 truncate text-sm ${!email.is_read ? 'font-semibold text-foreground' : 'text-muted-foreground'}`}>
            {email.subject || '(No Subject)'}
          </span>
          <span title={`Source: ${source.label}`} className={`inline-flex max-w-[82px] shrink-0 items-center rounded-full border px-1.5 py-0.5 text-[9px] font-semibold leading-none ${source.tone}`}>
            <span className="truncate">{source.label}</span>
          </span>
          {email.has_attachments && <Paperclip className="h-3 w-3 text-muted-foreground shrink-0" />}
        </div>
        {email.account_email && <p className="truncate text-[10px] leading-4 text-muted-foreground">{email.account_email}</p>}
        {email.source === 'gmail' && email.gmail_google_account_email && <p className="truncate text-[10px] leading-4 font-medium text-sky-700 dark:text-sky-300">Google: {email.gmail_google_account_email}</p>}
        <p className="text-xs text-muted-foreground truncate">
          {email.body?.substring(0, 90)}
        </p>
      </div>
      <button
        onClick={(e) => { e.stopPropagation(); onStar(); }}
        className="shrink-0 rounded-md p-1 opacity-70 transition-opacity hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        type="button"
        aria-label={email.is_starred ? 'Remove star from email' : 'Star email'}
        title={email.is_starred ? 'Remove star' : 'Star email'}
      >
        <Star className={`h-4 w-4 ${email.is_starred ? 'fill-yellow-400 text-yellow-400' : 'text-muted-foreground'}`} />
      </button>
    </div>
  );
};

export default EmailListItem;
