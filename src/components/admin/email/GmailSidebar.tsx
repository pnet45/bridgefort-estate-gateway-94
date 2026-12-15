import React from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Inbox, Send, FileText, Star, Archive, Trash2, PenSquare, Mail, ChevronDown, Users, LayoutTemplate, Megaphone, ShieldAlert, Workflow, Activity, ShieldCheck, type LucideIcon } from 'lucide-react';

export type EmailFolder = 'inbox'|'starred'|'sent'|'drafts'|'spam'|'archive'|'trash'|'assigned'|'contacts'|'templates'|'bulk'|'automations'|'monitoring'|'accountability';

interface GmailSidebarProps {
  activeFolder: EmailFolder;
  onFolderChange: (folder: EmailFolder) => void;
  onCompose: () => void;
  activeMailbox: string;
  onSwitchMailbox: () => void;
  canViewAccountability?: boolean;
  counts: {
    inbox: number;
    unread: number;
    starred: number;
    sent: number;
    drafts: number;
    spam: number;
    archive: number;
    trash: number;
    assigned: number;
    contacts: number;
  };
}

const FC: Record<string, string> = {
  inbox: 'text-estate-blue',
  starred: 'text-estate-gold',
  sent: 'text-estate-purple',
  drafts: 'text-slate-600',
  spam: 'text-estate-red',
  archive: 'text-slate-700',
  trash: 'text-slate-500',\n  assigned: 'text-estate-purple'
};

const TC: Record<string, string> = {
  contacts: 'text-estate-blue',
  templates: 'text-estate-purple',
  bulk: 'text-estate-gold',
  automations: 'text-[#5b2a86]',
  accountability: 'text-emerald-700'
};

export default function GmailSidebar({
  activeFolder,
  onFolderChange,
  onCompose,
  activeMailbox,
  onSwitchMailbox,
  canViewAccountability,
  counts
}: GmailSidebarProps) {
  const folders = [
    ['inbox', 'Inbox', Inbox, counts.inbox, counts.unread],
    ['starred', 'Starred', Star, counts.starred, 0],
    ['sent', 'Sent', Send, counts.sent, 0],
    ['drafts', 'Drafts', FileText, counts.drafts, 0],
    ['spam', 'Spam', ShieldAlert, counts.spam, 0],
    ['archive', 'Archive', Archive, counts.archive, 0],
    ['trash', 'Trash', Trash2, counts.trash, 0],\n    ['assigned', 'Assigned to me', Users, counts.assigned, 0]
  ] as const;

  const tools = [
    ['contacts', 'Contacts', Users, counts.contacts],
    ['templates', 'Templates', LayoutTemplate, 0],
    ['bulk', 'Bulk Email', Megaphone, 0],
    ['automations', 'Client Automations', Workflow, 0],
    ['monitoring', 'Delivery Monitoring', Activity, 0],
    ['accountability', 'Accountability', ShieldCheck, 0]
  ] as const;

  type NavItem = readonly [EmailFolder, string, LucideIcon, number, number?];

  const row = (f: NavItem, tool = false) => {
    const Icon = f[2];
    return (
    <button
      key={f[0]}
      onClick={() => onFolderChange(f[0])}
      aria-current={activeFolder === f[0] ? 'page' : undefined}
      className={`email-center-sidebar-item w-full flex items-center gap-3 px-3 py-2 rounded-full text-sm transition-colors ${
        activeFolder === f[0] ? 'email-center-sidebar-item-active bg-slate-200 text-slate-900' : 'hover:bg-slate-100'
      }`}
    >
      <Icon className={`w-5 h-5 ${tool ? TC[f[0]] : FC[f[0]]}`} />
      <span className="flex-1 text-left">{f[1]}</span>
      {f[3] > 0 && <Badge variant="secondary">{f[3]}</Badge>}
      {f[4] > 0 && <Badge variant="default">{f[4]}</Badge>}
    </button>
    );
  };

  return (
    <div className="email-center-sidebar flex min-h-0 w-56 shrink-0 flex-col gap-1">
      <button type="button" onClick={onSwitchMailbox} aria-label={`Current mailbox ${activeMailbox}. Switch mailbox`} className="email-center-mailbox-switcher mb-2 flex w-full min-w-0 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-left transition-colors hover:border-slate-300 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-slate-700 shadow-sm dark:bg-slate-800 dark:text-slate-100"><Mail className="h-4 w-4" /></span>
        <span className="min-w-0 flex-1"><span className="block text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Current mailbox</span><span className="block truncate text-xs font-semibold text-slate-900 dark:text-white">{activeMailbox}</span><span className="block text-[10px] text-slate-500 dark:text-slate-400">Switch mailbox</span></span>
        <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
      </button>
      <Button
        onClick={onCompose}
        className="email-center-compose-button mb-3 gap-2 rounded-2xl shadow-md h-12 text-base font-medium bg-slate-900 hover:bg-slate-800 text-white"
      >
        <PenSquare className="w-5 h-5" />
        Compose
      </Button>
      <div className="space-y-1">
        {folders.map((f) => row(f))}
      </div>
      <div className="border-t border-slate-200 pt-2 mt-2">
        {tools.filter(t => t[0] !== 'accountability' || canViewAccountability).map((t) => row(t, true))}
      </div>
    </div>
  );
}