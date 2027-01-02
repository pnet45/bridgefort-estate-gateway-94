import React, { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import RichTextEditor from '@/components/editor/RichTextEditor';
import { sanitizeRichText } from '@/components/editor/richTextSanitize';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ScrollArea } from '@/components/ui/scroll-area';
import { toast } from '@/hooks/use-toast';
import { useIsGlobalAdmin } from '@/hooks/useIsGlobalAdmin';
import {
  Plus, Search, Phone, Mail, User, Calendar, Clock,
  MessageSquare, Trash2, Pencil, CheckCircle, Filter,
  PhoneCall, MailPlus, Users as UsersIcon, TrendingUp, Download, Target, CircleDollarSign, ChevronLeft, ChevronRight, Upload, ArrowUpDown
} from 'lucide-react';
import { format } from 'date-fns';

interface Lead {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  source: string;
  status: string;
  assigned_to: string | null;
  estate_interest: string | null;
  notes: string | null;
  last_contacted_at: string | null;
  created_at: string;
  updated_at: string;
  estate_id: string | null;
  listing_id: string | null;
  priority: string;
  conversion_value: number | null;
  closed_at: string | null;
  outcome_reason: string | null;
  closing_notes: string | null;
  order_id: string | null;
  payment_id: string | null;
  campaign_id?: string | null;
  campaign_name?: string | null;
  utm_source?: string | null;
  utm_medium?: string | null;
  utm_campaign?: string | null;
}

interface FollowUp {
  id: string;
  lead_id: string;
  scheduled_at: string;
  completed_at: string | null;
  action_type: string;
  notes: string | null;
  created_at: string;
  cancelled_at: string | null;
  completion_notes: string | null;
}

interface Activity {
  id: string;
  lead_id: string;
  activity_type: string;
  description: string;
  created_at: string;
}

const STATUS_COLORS: Record<string, string> = {
  new: 'bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-blue-300',
  contacted: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300',
  qualified: 'bg-purple-100 text-purple-800 dark:bg-purple-500/20 dark:text-purple-300',
  proposal: 'bg-orange-100 text-orange-800 dark:bg-orange-500/20 dark:text-orange-300',
  won: 'bg-green-100 text-green-800 dark:bg-green-500/20 dark:text-green-300',
  lost: 'bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-300',
};

const STATUSES = ['new', 'contacted', 'qualified', 'proposal', 'won', 'lost'];
const SOURCES = ['website', 'referral', 'social_media', 'walk_in', 'phone', 'email', 'event', 'other'];
const ACTION_TYPES = ['call', 'email', 'meeting', 'whatsapp', 'site_visit', 'other'];
const PRIORITIES = ['low', 'medium', 'high', 'urgent'];
interface CRMLeadMetrics {
  total: number;
  new: number;
  qualified: number;
  won: number;
  overdue: number;
  won_value: number;
  closed: number;
  win_rate: number;
}
type CRMLeadPageRow = Lead & { next_action: FollowUp | null };
interface CRMLeadPageResponse {
  rows: CRMLeadPageRow[];
  total_count: number;
  metrics: CRMLeadMetrics;
}
const stripNextAction = (row: CRMLeadPageRow): Lead => {
  const lead = { ...row } as Lead & { next_action?: FollowUp | null };
  delete lead.next_action;
  return lead;
};
const EMPTY_CRM_METRICS: CRMLeadMetrics = {
  total: 0, new: 0, qualified: 0, won: 0, overdue: 0, won_value: 0, closed: 0, win_rate: 0,
};

type CsvImportFieldKey = 'name' | 'email' | 'phone' | 'source' | 'status' | 'priority' | 'estate_interest' | 'notes' | 'assigned_to' | 'conversion_value';
const CSV_IMPORT_FIELDS: { key: CsvImportFieldKey; label: string; required?: boolean; aliases: string[] }[] = [
  { key: 'name', label: 'Lead name', required: true, aliases: ['name', 'lead name', 'full name', 'customer name', 'client name'] },
  { key: 'email', label: 'Email address', aliases: ['email', 'email address', 'e-mail'] },
  { key: 'phone', label: 'Phone number', aliases: ['phone', 'phone number', 'mobile', 'mobile number', 'contact number', 'telephone'] },
  { key: 'source', label: 'Lead source', aliases: ['source', 'lead source', 'channel'] },
  { key: 'status', label: 'Lead status', aliases: ['status', 'lead status', 'stage'] },
  { key: 'priority', label: 'Priority', aliases: ['priority', 'lead priority'] },
  { key: 'estate_interest', label: 'Estate / property interest', aliases: ['estate interest', 'estate', 'property', 'property interest', 'interested property'] },
  { key: 'notes', label: 'Notes', aliases: ['notes', 'note', 'comments', 'remarks', 'description'] },
  { key: 'assigned_to', label: 'Assigned staff', aliases: ['assigned to', 'assignee', 'staff', 'sales agent', 'realtor'] },
  { key: 'conversion_value', label: 'Conversion value (₦)', aliases: ['conversion value', 'deal value', 'value', 'amount'] },
];

const parseCsvText = (text: string): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '"') {
      if (quoted && text[index + 1] === '"') { cell += '"'; index += 1; }
      else quoted = !quoted;
    } else if (char === ',' && !quoted) {
      row.push(cell); cell = '';
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[index + 1] === '\n') index += 1;
      row.push(cell); cell = '';
      if (row.some(value => value.trim() !== '')) rows.push(row);
      row = [];
    } else {
      cell += char;
    }
  }
  row.push(cell);
  if (row.some(value => value.trim() !== '')) rows.push(row);
  return rows;
};

const normalizeCsvHeader = (value: string) => value.replace(/^\uFEFF/, '').trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

interface TeamMember { id: string; first_name: string | null; last_name: string | null }
interface PropertyOption { id: string; name: string; kind: 'estate' | 'listing' }

const AdminCRMLeads: React.FC = () => {
  const { user } = useAuth();
  const { isGlobalAdmin } = useIsGlobalAdmin();
  const [bulkAssigning, setBulkAssigning] = useState(false);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [stats, setStats] = useState<CRMLeadMetrics>(EMPTY_CRM_METRICS);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [assigneeFilter, setAssigneeFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'created_at' | 'name' | 'last_contacted_at' | 'email'>('created_at');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [csvRows, setCsvRows] = useState<string[][]>([]);
  const [csvMappings, setCsvMappings] = useState<Record<string, string>>({});
  const [csvFileName, setCsvFileName] = useState('');
  const [csvImporting, setCsvImporting] = useState(false);
  const [csvFileError, setCsvFileError] = useState('');
  const [editingLead, setEditingLead] = useState<Lead | null>(null);
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [followUps, setFollowUps] = useState<FollowUp[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [sourceOptions, setSourceOptions] = useState<string[]>(SOURCES);
  const [properties, setProperties] = useState<PropertyOption[]>([]);
  const [showOutcomeForm, setShowOutcomeForm] = useState(false);
  const [showFollowUpForm, setShowFollowUpForm] = useState(false);
  // Earliest pending (not-yet-completed) follow-up per lead, so "next action"
  // is visible on every card without opening each lead individually.
  const [nextActionByLead, setNextActionByLead] = useState<Record<string, FollowUp>>({});

  const [form, setForm] = useState({
    name: '', email: '', phone: '', source: 'website', status: 'new',
    estate_interest: '', notes: '', assigned_to: '', priority: 'medium', property_key: '',
    campaign_id: '', campaign_name: '', utm_source: '', utm_medium: '', utm_campaign: '',
  });

  const [followUpForm, setFollowUpForm] = useState({
    scheduled_at: '', action_type: 'call', notes: '',
  });
  const [outcomeForm, setOutcomeForm] = useState({ status: 'won', conversion_value: '', closed_at: new Date().toISOString().slice(0, 10), outcome_reason: '', closing_notes: '', order_id: '', payment_id: '' });

  const fetchLeads = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.rpc('get_crm_lead_page', {
      p_search: searchTerm.trim() || null,
      p_status: statusFilter === 'all' ? null : statusFilter,
      p_assignee: assigneeFilter !== 'all' && assigneeFilter !== 'unassigned' ? assigneeFilter : null,
      p_unassigned: assigneeFilter === 'unassigned',
      p_priority: priorityFilter === 'all' ? null : priorityFilter,
      p_source: sourceFilter === 'all' ? null : sourceFilter,
      p_overdue_only: overdueOnly,
      p_page: currentPage,
      p_page_size: pageSize,
      p_sort_by: sortBy,
      p_sort_direction: sortDirection,
    });
    if (error) {
      toast({ title: 'Unable to load CRM leads', description: error.message, variant: 'destructive' });
      setLoading(false);
      return;
    }

    const response = data as unknown as CRMLeadPageResponse;
    const rows = response?.rows || [];
    setLeads(rows.map(stripNextAction));
    const nextByLead: Record<string, FollowUp> = {};
    rows.forEach(row => {
      if (row.next_action) nextByLead[row.id] = row.next_action;
    });
    setNextActionByLead(nextByLead);
    setTotalCount(Number(response?.total_count || 0));
    setStats(response?.metrics || EMPTY_CRM_METRICS);
    setLoading(false);
  }, [searchTerm, statusFilter, assigneeFilter, priorityFilter, sourceFilter, overdueOnly, currentPage, pageSize, sortBy, sortDirection]);

  useEffect(() => { fetchLeads(); }, [fetchLeads]);

  useEffect(() => {
    const fetchOptions = async () => {
      const [{ data: assignees, error: assigneesError }, { data: estates }, { data: listings }, { data: leadSources }] = await Promise.all([
        supabase.rpc('get_crm_admin_assignees'),
        supabase.from('estate').select('id, name').order('name'),
        supabase.from('listings').select('id, title').eq('status', 'approved').order('title'),
        supabase.from('crm_leads').select('source').not('source', 'is', null),
      ]);

      if (assigneesError) {
        setTeamMembers([]);
        toast({ title: 'Unable to load admin assignees', description: assigneesError.message, variant: 'destructive' });
      } else {
        // The protected RPC applies the canonical active-admin filter server-side
        // and returns names only, without exposing admin_roles to ordinary admins.
        setTeamMembers((assignees || []).map(member => ({
          id: member.user_id,
          first_name: member.first_name,
          last_name: member.last_name,
        })));
      }
      setProperties([
        ...(estates || []).map(item => ({ id: item.id, name: item.name, kind: 'estate' as const })),
        ...(listings || []).map(item => ({ id: item.id, name: item.title, kind: 'listing' as const })),
      ]);
      setSourceOptions([...new Set([
        ...SOURCES,
        ...(leadSources || []).map(item => item.source).filter((source): source is string => typeof source === 'string' && source.length > 0),
      ])].sort());
    };
    void fetchOptions();
  }, []);

  const fetchLeadDetails = async (leadId: string) => {
    const [{ data: fups }, { data: acts }] = await Promise.all([
      supabase.from('crm_follow_ups').select('*').eq('lead_id', leadId).order('scheduled_at', { ascending: true }),
      supabase.from('crm_lead_activities').select('*').eq('lead_id', leadId).order('created_at', { ascending: false }),
    ]);
    setFollowUps(fups || []);
    setActivities(acts || []);
  };

  const handleOpenLead = (lead: Lead) => {
    setSelectedLead(lead);
    fetchLeadDetails(lead.id);
  };

  const handleSaveLead = async () => {
    if (!form.name.trim()) {
      toast({ title: 'Name is required', variant: 'destructive' });
      return;
    }
    const selectedProperty = properties.find(item => `${item.kind}:${item.id}` === form.property_key);
    const payload = {
      name: form.name, email: form.email || null, phone: form.phone || null, source: form.source,
      status: form.status, estate_interest: selectedProperty?.name || form.estate_interest || null,
      notes: form.notes || null, assigned_to: form.assigned_to || null, priority: form.priority,
      estate_id: selectedProperty?.kind === 'estate' ? selectedProperty.id : null,
      listing_id: selectedProperty?.kind === 'listing' ? selectedProperty.id : null,
      campaign_id: form.campaign_id.trim() || null, campaign_name: form.campaign_name.trim() || null,
      utm_source: form.utm_source.trim() || null, utm_medium: form.utm_medium.trim() || null,
      utm_campaign: form.utm_campaign.trim() || null,
    };
    if (editingLead) {
      const { error } = await supabase.from('crm_leads')
        .update({ ...payload, updated_at: new Date().toISOString() })
        .eq('id', editingLead.id);
      if (error) { toast({ title: 'Error', description: error.message, variant: 'destructive' }); return; }
      toast({ title: 'Lead updated' });
    } else {
      const { error } = await supabase.from('crm_leads').insert(payload);
      if (error) { toast({ title: 'Error', description: error.message, variant: 'destructive' }); return; }
      toast({ title: 'Lead created' });
    }
    setIsFormOpen(false);
    setEditingLead(null);
    setForm({ name: '', email: '', phone: '', source: 'website', status: 'new', estate_interest: '', notes: '', assigned_to: '', priority: 'medium', property_key: '', campaign_id: '', campaign_name: '', utm_source: '', utm_medium: '', utm_campaign: '' });
    fetchLeads();
  };

  const handleDeleteLead = async (id: string) => {
    if (!confirm('Delete this lead?')) return;
    await supabase.from('crm_leads').delete().eq('id', id);
    toast({ title: 'Lead deleted' });
    if (selectedLead?.id === id) setSelectedLead(null);
    fetchLeads();
  };

  const handleStatusChange = async (lead: Lead, newStatus: string) => {
    if (newStatus === 'won' || newStatus === 'lost') {
      setSelectedLead(lead);
      setOutcomeForm({ status: newStatus, conversion_value: lead.conversion_value?.toString() || '', closed_at: lead.closed_at?.slice(0, 10) || new Date().toISOString().slice(0, 10), outcome_reason: lead.outcome_reason || '', closing_notes: lead.closing_notes || '', order_id: lead.order_id || '', payment_id: lead.payment_id || '' });
      setShowOutcomeForm(true);
      return;
    }
    await supabase.from('crm_leads').update({ status: newStatus, updated_at: new Date().toISOString() }).eq('id', lead.id);
    await supabase.from('crm_lead_activities').insert({
      lead_id: lead.id, activity_type: 'status_change',
      description: `Status changed from ${lead.status} to ${newStatus}`,
      created_by: user?.id,
    });
    fetchLeads();
    if (selectedLead?.id === lead.id) fetchLeadDetails(lead.id);
  };

  const handleSaveOutcome = async () => {
    if (!selectedLead || !outcomeForm.closed_at || !outcomeForm.outcome_reason.trim() || (outcomeForm.status === 'won' && outcomeForm.conversion_value === '')) {
      toast({ title: 'Complete the outcome details', description: 'Close date, reason, and won value are required.', variant: 'destructive' }); return;
    }
    const { error } = await supabase.from('crm_leads').update({
      status: outcomeForm.status,
      conversion_value: outcomeForm.status === 'won' ? Number(outcomeForm.conversion_value) : null,
      closed_at: new Date(`${outcomeForm.closed_at}T12:00:00`).toISOString(),
      outcome_reason: outcomeForm.outcome_reason,
      closing_notes: outcomeForm.closing_notes || null,
      order_id: outcomeForm.order_id || null,
      payment_id: outcomeForm.payment_id || null,
    }).eq('id', selectedLead.id);
    if (error) { toast({ title: 'Outcome not saved', description: error.message, variant: 'destructive' }); return; }
    await supabase.from('crm_lead_activities').insert({ lead_id: selectedLead.id, activity_type: 'conversion', description: `Lead marked ${outcomeForm.status}: ${outcomeForm.outcome_reason}`, created_by: user?.id });
    setShowOutcomeForm(false); setSelectedLead({ ...selectedLead, status: outcomeForm.status }); fetchLeads(); fetchLeadDetails(selectedLead.id);
  };

  const handleAddFollowUp = async () => {
    if (!selectedLead || !followUpForm.scheduled_at) return;
    await supabase.from('crm_follow_ups').insert({
      lead_id: selectedLead.id,
      scheduled_at: followUpForm.scheduled_at,
      action_type: followUpForm.action_type,
      notes: followUpForm.notes || null,
      created_by: user?.id,
    });
    await supabase.from('crm_lead_activities').insert({
      lead_id: selectedLead.id, activity_type: 'follow_up_scheduled',
      description: `Follow-up ${followUpForm.action_type} scheduled for ${followUpForm.scheduled_at}`,
      created_by: user?.id,
    });
    toast({ title: 'Follow-up scheduled' });
    setShowFollowUpForm(false);
    setFollowUpForm({ scheduled_at: '', action_type: 'call', notes: '' });
    fetchLeadDetails(selectedLead.id);
    fetchLeads();
  };

  const handleCompleteFollowUp = async (fup: FollowUp) => {
    const completionNotes = window.prompt('Add completion notes (optional):') ?? '';
    await supabase.from('crm_follow_ups').update({ completed_at: new Date().toISOString(), completion_notes: completionNotes || null }).eq('id', fup.id);
    await supabase.from('crm_lead_activities').insert({
      lead_id: fup.lead_id, activity_type: 'follow_up_completed',
      description: `Completed ${fup.action_type} follow-up${completionNotes ? `: ${completionNotes}` : ''}`,
      created_by: user?.id,
    });
    await supabase.from('crm_leads').update({ last_contacted_at: new Date().toISOString() }).eq('id', fup.lead_id);
    fetchLeadDetails(fup.lead_id);
    fetchLeads();
  };

  const handleCancelFollowUp = async (fup: FollowUp) => {
    const cancellationReason = window.prompt('Why is this follow-up being cancelled?');
    if (!cancellationReason?.trim()) return;
    await supabase.from('crm_follow_ups').update({ cancelled_at: new Date().toISOString(), completion_notes: cancellationReason.trim() }).eq('id', fup.id);
    await supabase.from('crm_lead_activities').insert({
      lead_id: fup.lead_id,
      activity_type: 'follow_up_cancelled',
      description: `Cancelled ${fup.action_type} follow-up: ${cancellationReason.trim()}`,
      created_by: user?.id,
    });
    fetchLeadDetails(fup.lead_id);
    fetchLeads();
  };

  const handleLogActivity = async (type: string, description: string) => {
    if (!selectedLead) return;
    await supabase.from('crm_lead_activities').insert({
      lead_id: selectedLead.id, activity_type: type, description, created_by: user?.id,
    });
    fetchLeadDetails(selectedLead.id);
  };

  const renderNextAction = (leadId: string) => {
    const next = nextActionByLead[leadId];
    if (!next) return null;

    const scheduled = new Date(next.scheduled_at);
    const now = new Date();
    const isOverdue = scheduled < now;
    const isToday = scheduled.toDateString() === now.toDateString();

    const colorClass = isOverdue
      ? 'bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-300'
      : isToday
        ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
        : 'bg-muted text-muted-foreground';

    return (
      <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded ${colorClass}`}>
        <Clock className="h-3 w-3" />
        {isOverdue ? 'Overdue: ' : 'Next: '}
        {next.action_type} · {format(scheduled, 'MMM d, h:mm a')}
      </span>
    );
  };

  useEffect(() => { setCurrentPage(1); }, [searchTerm, statusFilter, assigneeFilter, priorityFilter, sourceFilter, overdueOnly, pageSize, sortBy, sortDirection]);
  const pageCount = Math.max(1, Math.ceil(totalCount / pageSize));
  useEffect(() => { setCurrentPage(page => Math.min(page, pageCount)); }, [pageCount]);
  const paginatedLeads = leads;


  const handleCsvFile = async (file: File) => {
    setCsvFileError('');
    if (!file.name.toLowerCase().endsWith('.csv') && file.type !== 'text/csv') {
      setCsvFileError('Please select a .csv file.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setCsvFileError('The CSV file must be 10 MB or smaller.');
      return;
    }
    try {
      const parsed = parseCsvText(await file.text());
      if (parsed.length < 2) {
        setCsvFileError('The file must contain a header row and at least one lead.');
        return;
      }
      const headers = parsed[0].map((header, index) => header.trim() || `Column ${index + 1}`);
      if (headers.length < 1) {
        setCsvFileError('No column headers were found in this file.');
        return;
      }
      const initialMappings: Record<string, string> = {};
      CSV_IMPORT_FIELDS.forEach(field => {
        const aliases = field.aliases.map(normalizeCsvHeader);
        const match = headers.find(header => aliases.includes(normalizeCsvHeader(header)));
        initialMappings[field.key] = match || '__skip__';
      });
      setCsvHeaders(headers);
      setCsvRows(parsed.slice(1).filter(row => row.some(value => value.trim() !== '')));
      setCsvMappings(initialMappings);
      setCsvFileName(file.name);
    } catch {
      setCsvFileError('The CSV file could not be read. Please check its format and try again.');
    }
  };

  const csvMappedRows = csvRows.map((cells, rowIndex) => {
    const valueFor = (key: CsvImportFieldKey) => {
      const header = csvMappings[key];
      if (!header || header === '__skip__') return '';
      const columnIndex = csvHeaders.indexOf(header);
      return columnIndex >= 0 ? (cells[columnIndex] || '').trim() : '';
    };
    const name = valueFor('name');
    const statusRaw = valueFor('status').toLowerCase().replace(/[ -]+/g, '_');
    const priorityRaw = valueFor('priority').toLowerCase();
    const sourceRaw = valueFor('source').toLowerCase().replace(/[ -]+/g, '_');
    const assignedRaw = valueFor('assigned_to');
    const assignee = teamMembers.find(member => {
      const fullName = [member.first_name, member.last_name].filter(Boolean).join(' ').trim();
      return member.id === assignedRaw || fullName.toLowerCase() === assignedRaw.toLowerCase();
    });
    const conversionRaw = valueFor('conversion_value').replace(/[₦,\s]/g, '');
    const conversionValue = conversionRaw ? Number(conversionRaw) : null;
    const errors: string[] = [];
    if (!name) errors.push('Lead name is required');
    if (statusRaw && !STATUSES.includes(statusRaw)) errors.push(`Invalid status: ${valueFor('status')}`);
    if (priorityRaw && !PRIORITIES.includes(priorityRaw)) errors.push(`Invalid priority: ${valueFor('priority')}`);
    if (assignedRaw && !assignee) errors.push(`Staff not matched: ${assignedRaw}`);
    if (conversionRaw && (!Number.isFinite(conversionValue) || Number(conversionValue) < 0)) errors.push('Conversion value must be a valid non-negative number');
    return {
      line: rowIndex + 2,
      errors,
      payload: {
        name,
        email: valueFor('email') || null,
        phone: valueFor('phone') || null,
        source: sourceRaw || 'website',
        status: statusRaw || 'new',
        priority: priorityRaw || 'medium',
        estate_interest: valueFor('estate_interest') || null,
        notes: valueFor('notes') || null,
        assigned_to: assignee?.id || null,
        conversion_value: conversionValue,
      },
    };
  });
  const csvValidRows = csvMappedRows.filter(row => row.errors.length === 0);
  const csvInvalidRows = csvMappedRows.filter(row => row.errors.length > 0);

  const handleImportCsv = async () => {
    if (!csvValidRows.length || !csvMappings.name || csvMappings.name === '__skip__') {
      toast({ title: 'Check the CSV field mapping', description: 'Map a Lead name column and ensure at least one valid row is available.', variant: 'destructive' });
      return;
    }
    setCsvImporting(true);
    let imported = 0;
    try {
      for (let offset = 0; offset < csvValidRows.length; offset += 100) {
        const batch = csvValidRows.slice(offset, offset + 100).map(row => row.payload);
        const { error } = await supabase.from('crm_leads').insert(batch);
        if (error) throw new Error(`Imported ${imported} rows before an error: ${error.message}`);
        imported += batch.length;
      }
      toast({
        title: 'CSV import completed',
        description: `${imported} leads imported. ${csvInvalidRows.length} rows skipped due to validation errors.`,
      });
      setIsImportOpen(false);
      setCsvHeaders([]);
      setCsvRows([]);
      setCsvMappings({});
      setCsvFileName('');
      setCsvFileError('');
      fetchLeads();
    } catch (error) {
      toast({
        title: 'CSV import partially completed',
        description: error instanceof Error ? error.message : 'The import could not be completed.',
        variant: 'destructive',
      });
      fetchLeads();
    } finally {
      setCsvImporting(false);
    }
  };

  const handleExportCsv = async () => {
    const exportPageSize = 1000;
    const exportRows: Lead[] = [];
    let exportPage = 1;
    let expectedCount = 0;

    try {
      do {
        const { data, error } = await supabase.rpc('get_crm_lead_page', {
          p_search: searchTerm.trim() || null,
          p_status: statusFilter === 'all' ? null : statusFilter,
          p_assignee: assigneeFilter !== 'all' && assigneeFilter !== 'unassigned' ? assigneeFilter : null,
          p_unassigned: assigneeFilter === 'unassigned',
          p_priority: priorityFilter === 'all' ? null : priorityFilter,
          p_source: sourceFilter === 'all' ? null : sourceFilter,
          p_overdue_only: overdueOnly,
          p_page: exportPage,
          p_page_size: exportPageSize,
        });
        if (error) throw error;
        const response = data as unknown as CRMLeadPageResponse;
        expectedCount = Number(response?.total_count || 0);
        exportRows.push(...(response?.rows || []).map(stripNextAction));
        exportPage += 1;
      } while (exportRows.length < expectedCount && exportRows.length > 0);

      const headers = ['Name', 'Email', 'Phone', 'Source', 'Status', 'Estate Interest', 'Last Contacted', 'Created'];
      const rows = exportRows.map(l => [
        l.name, l.email || '', l.phone || '', l.source, l.status,
        l.estate_interest || '', l.last_contacted_at || '', l.created_at,
      ]);
      const csv = [headers, ...rows]
        .map(row => row.map(cell => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
        .join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `crm-leads-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast({ title: 'CSV export ready', description: `Exported ${exportRows.length} matching leads.` });
    } catch (error) {
      toast({ title: 'CSV export failed', description: error instanceof Error ? error.message : 'Unable to export matching leads.', variant: 'destructive' });
    }
  };

  return (
    <div className="space-y-4">
      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-7 gap-3">
        {[
          { label: 'Total Leads', value: stats.total, icon: UsersIcon, color: 'text-blue-400' },
          { label: 'New', value: stats.new, icon: Plus, color: 'text-green-400' },
          { label: 'Qualified', value: stats.qualified, icon: TrendingUp, color: 'text-purple-400' },
          { label: 'Won', value: stats.won, icon: CheckCircle, color: 'text-emerald-400' },
          { label: 'Overdue', value: stats.overdue, icon: Clock, color: 'text-red-400' },
          { label: 'Win Rate', value: `${stats.win_rate}%`, icon: Target, color: 'text-cyan-400' },
          { label: 'Won Value', value: `₦${Math.round(stats.won_value / 1000000)}m`, icon: CircleDollarSign, color: 'text-emerald-400' },
        ].map(s => (
          <Card key={s.label} className="bg-card border-slate-200">
            <CardContent className="p-4 flex items-center gap-3">
              <s.icon className={`h-5 w-5 ${s.color}`} />
              <div>
                <p className="text-2xl font-bold text-slate-900">{s.value}</p>
                <p className="text-xs text-slate-600">{s.label}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Search & Filter */}
      <div className="flex gap-3 items-center flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-600" />
          <Input placeholder="Search leads..." value={searchTerm} onChange={e => setSearchTerm(e.target.value)}
            className="pl-9 bg-white border-slate-200 text-slate-900" />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-[140px] bg-white border-slate-200 text-slate-900">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Status</SelectItem>
            {STATUSES.map(s => <SelectItem key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={assigneeFilter} onValueChange={setAssigneeFilter}><SelectTrigger className="w-[160px] bg-white border-slate-200 text-slate-900"><SelectValue placeholder="Assignee" /></SelectTrigger><SelectContent><SelectItem value="all">All assignees</SelectItem><SelectItem value="unassigned">Unassigned</SelectItem>{teamMembers.map(member => <SelectItem key={member.id} value={member.id}>{[member.first_name, member.last_name].filter(Boolean).join(' ')}</SelectItem>)}</SelectContent></Select>
        <Select value={priorityFilter} onValueChange={setPriorityFilter}><SelectTrigger className="w-[130px] bg-white border-slate-200 text-slate-900"><SelectValue placeholder="Priority" /></SelectTrigger><SelectContent><SelectItem value="all">All priorities</SelectItem>{PRIORITIES.map(priority => <SelectItem key={priority} value={priority}>{priority}</SelectItem>)}</SelectContent></Select>
        <Select value={sourceFilter} onValueChange={setSourceFilter}><SelectTrigger className="w-[140px] bg-white border-slate-200 text-slate-900"><SelectValue placeholder="Source" /></SelectTrigger><SelectContent><SelectItem value="all">All sources</SelectItem>{sourceOptions.map(source => <SelectItem key={source} value={source}>{source.replace('_', ' ')}</SelectItem>)}</SelectContent></Select>
        <Select value={sortBy} onValueChange={value => setSortBy(value as typeof sortBy)}>
          <SelectTrigger className="w-[160px] bg-white border-slate-200 text-slate-900"><SelectValue placeholder="Sort leads" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="created_at">Date added</SelectItem>
            <SelectItem value="name">Name</SelectItem>
            <SelectItem value="last_contacted_at">Last contacted</SelectItem>
            <SelectItem value="email">Email</SelectItem>
          </SelectContent>
        </Select>
        <Button type="button" variant="outline" onClick={() => setSortDirection(value => value === 'asc' ? 'desc' : 'asc')} className="gap-1 border-slate-200 text-slate-800">
          <ArrowUpDown className="h-4 w-4" />{sortDirection === 'asc' ? 'Ascending' : 'Descending'}
        </Button>
        <Button variant={overdueOnly ? 'default' : 'outline'} onClick={() => setOverdueOnly(value => !value)}><Clock className="h-4 w-4 mr-1" />Overdue</Button>
        {isGlobalAdmin && <Button type="button" variant="outline" disabled={bulkAssigning} onClick={async () => {
          setBulkAssigning(true);
          const { data, error } = await (supabase as any).rpc('auto_assign_unassigned_crm_leads');
          setBulkAssigning(false);
          if (error) {
            toast({ title: 'Automatic assignment failed', description: error.message, variant: 'destructive' });
            return;
          }
          const assignedCount = Number(data?.assigned_count || 0);
          toast({ title: 'Lead assignment completed', description: assignedCount ? `${assignedCount} unassigned lead(s) assigned. Assignees will receive email notifications.` : 'There were no unassigned leads or no eligible active administrators.' });
          fetchLeads();
        }} className="gap-1 border-border text-foreground">
          <UsersIcon className="h-4 w-4" /> {bulkAssigning ? 'Assigning…' : 'Auto-assign unassigned'}
        </Button>}
        <Button onClick={() => { setEditingLead(null); setForm({ name: '', email: '', phone: '', source: 'website', status: 'new', estate_interest: '', notes: '', assigned_to: '', priority: 'medium', property_key: '', campaign_id: '', campaign_name: '', utm_source: '', utm_medium: '', utm_campaign: '' }); setIsFormOpen(true); }} className="gap-1">
          <Plus className="h-4 w-4" /> Add Lead
        </Button>
        <Button variant="outline" onClick={() => { setCsvHeaders([]); setCsvRows([]); setCsvMappings({}); setCsvFileName(''); setCsvFileError(''); setIsImportOpen(true); }} className="gap-1 border-slate-200 text-slate-900 hover:bg-white">
          <Upload className="h-4 w-4" /> Import CSV
        </Button>
        <Button variant="outline" onClick={handleExportCsv} className="gap-1 border-slate-200 text-slate-900 hover:bg-white">
          <Download className="h-4 w-4" /> Export CSV
        </Button>
      </div>

      {/* Leads List */}
      <div className="flex min-w-0 flex-col gap-4 lg:flex-row">
        <div className={`${selectedLead ? 'w-full lg:w-1/2' : 'w-full'} min-w-0 transition-all`}>
          <ScrollArea className="h-[520px] lg:h-[calc(100dvh-21rem)]">
            <div className="space-y-2">
              {loading ? <p role="status" aria-live="polite" className="text-slate-600 p-4">Loading leads…</p> :
                totalCount === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center" role="status">
                    <UsersIcon className="mx-auto h-9 w-9 text-slate-400" aria-hidden="true" />
                    <h3 className="mt-3 text-sm font-semibold text-slate-900">{totalCount === 0 ? 'No leads yet' : 'No leads match these filters'}</h3>
                    <p className="mx-auto mt-1 max-w-sm text-sm text-slate-600">{totalCount === 0 ? 'Add your first lead to start tracking inquiries, follow-ups and conversions.' : 'Try a different search term or adjust the status, assignee, priority or source filters.'}</p>
                    {totalCount === 0 && (
                      <Button className="mt-4 gap-2" onClick={() => { setEditingLead(null); setForm({ name: '', email: '', phone: '', source: 'website', status: 'new', estate_interest: '', notes: '', assigned_to: '', priority: 'medium', property_key: '', campaign_id: '', campaign_name: '', utm_source: '', utm_medium: '', utm_campaign: '' }); setIsFormOpen(true); }}>
                        <Plus className="h-4 w-4" /> Add your first lead
                      </Button>
                    )}
                  </div>
                ) :
                paginatedLeads.map(lead => (
                  <Card key={lead.id} className={`border-slate-200 cursor-pointer transition-colors ${selectedLead?.id === lead.id ? 'bg-[#F4EEDC] dark:bg-[#3A3325]' : 'bg-card hover:bg-muted'}`}
                    onClick={() => handleOpenLead(lead)}>
                    <CardContent className="p-3">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="min-w-0 break-words font-semibold text-slate-900">{lead.name}</span>
                            <Badge className={`text-xs ${STATUS_COLORS[lead.status] || ''}`}>{lead.status}</Badge>
                          </div>
                          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600">
                            {lead.email && <span className="flex min-w-0 items-center gap-1 break-all"><Mail className="h-3 w-3 shrink-0" />{lead.email}</span>}
                            {lead.phone && <span className="flex min-w-0 items-center gap-1 break-words"><Phone className="h-3 w-3 shrink-0" />{lead.phone}</span>}
                          </div>
                          {lead.estate_interest && <p className="text-xs text-slate-500 mt-1">Interest: {lead.estate_interest}</p>}
                          <div className="flex flex-wrap gap-2 mt-2">
                            {renderNextAction(lead.id)}
                            {lead.last_contacted_at && (
                              <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded bg-muted text-muted-foreground">
                                <PhoneCall className="h-3 w-3" /> Last contact: {format(new Date(lead.last_contacted_at), 'MMM d')}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex shrink-0 self-end sm:self-start gap-1">
                          <Button variant="ghost" size="icon" className="h-7 w-7 text-slate-600"
                            onClick={e => { e.stopPropagation(); setEditingLead(lead); setForm({ name: lead.name, email: lead.email || '', phone: lead.phone || '', source: lead.source, status: lead.status, estate_interest: lead.estate_interest || '', notes: lead.notes || '', assigned_to: lead.assigned_to || '', priority: lead.priority, property_key: lead.estate_id ? `estate:${lead.estate_id}` : lead.listing_id ? `listing:${lead.listing_id}` : '', campaign_id: lead.campaign_id || '', campaign_name: lead.campaign_name || '', utm_source: lead.utm_source || '', utm_medium: lead.utm_medium || '', utm_campaign: lead.utm_campaign || '' }); setIsFormOpen(true); }}>
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-7 w-7 text-red-400"
                            onClick={e => { e.stopPropagation(); handleDeleteLead(lead.id); }}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
            </div>
          </ScrollArea>
          <div className="mt-3 flex flex-col gap-2 border-t border-border pt-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-muted-foreground">Showing {totalCount ? ((currentPage - 1) * pageSize) + 1 : 0}–{Math.min(currentPage * pageSize, totalCount)} of {totalCount} leads</p>
            <div className="flex flex-wrap items-center gap-2">
              <Label htmlFor="crm-page-size" className="text-xs text-muted-foreground">Rows</Label>
              <Select value={String(pageSize)} onValueChange={value => setPageSize(Number(value))}>
                <SelectTrigger id="crm-page-size" className="h-8 w-[76px] bg-background text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="10">10</SelectItem>
                  <SelectItem value="25">25</SelectItem>
                  <SelectItem value="50">50</SelectItem>
                </SelectContent>
              </Select>
              <Button type="button" variant="outline" size="icon" className="h-8 w-8" onClick={() => setCurrentPage(page => Math.max(1, page - 1))} disabled={currentPage <= 1} aria-label="Previous page"><ChevronLeft className="h-4 w-4" /></Button>
              <span className="min-w-[5.5rem] text-center text-xs text-muted-foreground">Page {currentPage} of {pageCount}</span>
              <Button type="button" variant="outline" size="icon" className="h-8 w-8" onClick={() => setCurrentPage(page => Math.min(pageCount, page + 1))} disabled={currentPage >= pageCount} aria-label="Next page"><ChevronRight className="h-4 w-4" /></Button>
            </div>
          </div>
        </div>

        {/* Lead Detail Panel */}
        {selectedLead && (
          <div className="w-full min-w-0 lg:w-1/2">
            <Card className="bg-card border-slate-200 min-h-[420px] h-[520px] lg:h-[calc(100dvh-21rem)]">
              <CardHeader className="pb-2">
                <div className="flex min-w-0 items-start justify-between gap-2">
                  <CardTitle className="min-w-0 break-words text-slate-900 text-lg">{selectedLead.name}</CardTitle>
                  <Button variant="ghost" size="sm" aria-label="Close lead details" onClick={() => setSelectedLead(null)} className="shrink-0 text-slate-600">Close</Button>
                </div>
                <div className="mt-1 flex flex-wrap gap-2">
                  <Select value={selectedLead.status} onValueChange={s => { handleStatusChange(selectedLead, s); setSelectedLead({ ...selectedLead, status: s }); }}>
                    <SelectTrigger className="w-[120px] h-7 text-xs bg-background border-border text-foreground">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {STATUSES.map(s => <SelectItem key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Badge variant="outline" className="text-xs text-slate-600">{selectedLead.source}</Badge>
                  <Badge variant="outline" className="text-xs text-slate-600">{selectedLead.priority}</Badge>
                </div>
              </CardHeader>
              <ScrollArea className="h-[400px] px-4 pb-4">
                <div className="space-y-4">
                  {/* Contact Info */}
                  <div className="min-w-0 space-y-1 text-sm text-slate-700">
                    {selectedLead.email && <p className="flex min-w-0 items-start gap-2 break-all"><Mail className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {selectedLead.email}</p>}
                    {selectedLead.phone && <p className="flex min-w-0 items-start gap-2 break-words"><Phone className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {selectedLead.phone}</p>}
                    {selectedLead.estate_interest && <p className="flex min-w-0 items-start gap-2 break-words"><User className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {selectedLead.estate_interest}</p>}
                    {selectedLead.notes && (
                      <div
                        className="text-slate-600 mt-2 prose prose-sm max-w-none dark:prose-invert"
                        dangerouslySetInnerHTML={{ __html: sanitizeRichText(selectedLead.notes) }}
                      />
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div><Label className="text-xs text-slate-600">Assigned to</Label><Select value={selectedLead.assigned_to || 'unassigned'} onValueChange={async value => { const assigned = value === 'unassigned' ? null : value; await supabase.from('crm_leads').update({ assigned_to: assigned }).eq('id', selectedLead.id); setSelectedLead({ ...selectedLead, assigned_to: assigned }); fetchLeads(); }}><SelectTrigger className="bg-background border-border text-foreground"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="unassigned">Unassigned</SelectItem>{teamMembers.map(member => <SelectItem key={member.id} value={member.id}>{[member.first_name, member.last_name].filter(Boolean).join(' ')}</SelectItem>)}</SelectContent></Select></div>
                    <div><Label className="text-xs text-slate-600">Priority</Label><Select value={selectedLead.priority} onValueChange={async priority => { await supabase.from('crm_leads').update({ priority }).eq('id', selectedLead.id); setSelectedLead({ ...selectedLead, priority }); fetchLeads(); }}><SelectTrigger className="bg-muted border-border text-slate-900"><SelectValue /></SelectTrigger><SelectContent>{PRIORITIES.map(priority => <SelectItem key={priority} value={priority}>{priority}</SelectItem>)}</SelectContent></Select></div>
                  </div>

                  {/* Quick Actions */}
                  <div className="flex gap-2 flex-wrap">
                    <Button size="sm" variant="outline" className="gap-1 text-xs" onClick={() => setShowFollowUpForm(true)}>
                      <Calendar className="h-3 w-3" /> Schedule Follow-up
                    </Button>
                    <Button size="sm" variant="outline" className="gap-1 text-xs" onClick={() => handleLogActivity('call', 'Phone call made')}>
                      <PhoneCall className="h-3 w-3" /> Log Call
                    </Button>
                    <Button size="sm" variant="outline" className="gap-1 text-xs" onClick={() => handleLogActivity('email', 'Email sent')}>
                      <MailPlus className="h-3 w-3" /> Log Email
                    </Button>
                  </div>

                  {/* Follow-up form */}
                  {showFollowUpForm && (
                    <Card className="bg-slate-600 border-slate-300">
                      <CardContent className="p-3 space-y-2">
                        <Input type="datetime-local" value={followUpForm.scheduled_at}
                          onChange={e => setFollowUpForm(p => ({ ...p, scheduled_at: e.target.value }))}
                          className="bg-white border-slate-300 text-slate-900 text-sm" />
                        <Select value={followUpForm.action_type} onValueChange={v => setFollowUpForm(p => ({ ...p, action_type: v }))}>
                          <SelectTrigger className="bg-white border-slate-300 text-slate-900 text-sm">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {ACTION_TYPES.map(t => <SelectItem key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</SelectItem>)}
                          </SelectContent>
                        </Select>
                        <Input placeholder="Notes..." value={followUpForm.notes}
                          onChange={e => setFollowUpForm(p => ({ ...p, notes: e.target.value }))}
                          className="bg-white border-slate-300 text-slate-900 text-sm" />
                        <div className="flex gap-2">
                          <Button size="sm" onClick={handleAddFollowUp}>Save</Button>
                          <Button size="sm" variant="ghost" onClick={() => setShowFollowUpForm(false)}>Cancel</Button>
                        </div>
                      </CardContent>
                    </Card>
                  )}

                  {/* Follow-ups */}
                  {followUps.length > 0 && (
                    <div>
                      <h4 className="text-sm font-semibold text-slate-900 mb-2 flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> Follow-ups</h4>
                      <div className="space-y-1">
                        {followUps.map(f => (
                          <div key={f.id} className={`flex items-center justify-between text-xs p-2 rounded ${f.completed_at ? 'bg-green-900/20' : f.cancelled_at ? 'bg-red-900/20' : 'bg-muted'}`}>
                            <div>
                              <span className="text-slate-900">{f.action_type}</span>
                              <span className="text-slate-600 ml-2">{format(new Date(f.scheduled_at), 'MMM d, h:mm a')}</span>
                              {f.notes && <span className="text-slate-500 ml-2">— {f.notes}</span>}
                              {f.completion_notes && <span className="block text-slate-600 mt-1">{f.completion_notes}</span>}
                            </div>
                            {!f.completed_at && !f.cancelled_at && <div className="flex gap-1"><Button size="sm" variant="ghost" className="h-6 text-xs text-green-400" onClick={() => handleCompleteFollowUp(f)}><CheckCircle className="h-3 w-3 mr-1" /> Done</Button><Button size="sm" variant="ghost" className="h-6 text-xs text-red-400" onClick={() => handleCancelFollowUp(f)}>Cancel</Button></div>}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Activity Log */}
                  {activities.length > 0 && (
                    <div>
                      <h4 className="text-sm font-semibold text-slate-900 mb-2 flex items-center gap-1"><MessageSquare className="h-3.5 w-3.5" /> Activity Log</h4>
                      <div className="space-y-1">
                        {activities.map(a => (
                          <div key={a.id} className="text-xs p-2 bg-muted rounded">
                            <span className="text-slate-600">{format(new Date(a.created_at), 'MMM d, h:mm a')}</span>
                            <span className="text-slate-900 ml-2">{a.description}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </ScrollArea>
            </Card>
          </div>
        )}
      </div>

      {/* CSV Lead Import Dialog */}
      <Dialog open={isImportOpen} onOpenChange={open => { if (!csvImporting) setIsImportOpen(open); }}>
        <DialogContent className="w-[calc(100vw-1rem)] max-w-4xl max-h-[calc(100dvh-1rem)] overflow-y-auto overflow-x-hidden bg-slate-50 p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle className="text-slate-900">Import leads from CSV</DialogTitle>
            <p className="text-sm text-slate-600">Choose a CSV file, map its columns to CRM fields, review the preview, then import valid rows.</p>
          </DialogHeader>
          <div className="space-y-4 min-w-0">
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-4">
              <Label htmlFor="crm-leads-csv-file" className="text-slate-800">CSV file</Label>
              <input id="crm-leads-csv-file" type="file" accept=".csv,text/csv" className="mt-2 block w-full min-w-0 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-sm file:font-medium" disabled={csvImporting}
                onChange={event => { const file = event.target.files?.[0]; if (file) void handleCsvFile(file); event.currentTarget.value = ''; }} />
              <p className="mt-2 text-xs text-slate-500">Maximum file size: 10 MB. The first row must contain column headers.</p>
              {csvFileName && <p className="mt-2 text-sm font-medium text-slate-700">Selected: {csvFileName}</p>}
              {csvFileError && <p role="alert" className="mt-2 text-sm text-red-600">{csvFileError}</p>}
            </div>
            {csvHeaders.length > 0 && <>
              <div>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">Map CSV columns to CRM fields</h3>
                  <span className="text-xs text-slate-500">{csvRows.length} data rows detected</span>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {CSV_IMPORT_FIELDS.map(field => (
                    <div key={field.key} className="min-w-0 rounded-lg border border-slate-200 bg-white p-3">
                      <Label className="mb-1 block text-slate-700">{field.label}{field.required ? ' *' : ''}</Label>
                      <Select value={csvMappings[field.key] || '__skip__'} onValueChange={value => setCsvMappings(current => ({ ...current, [field.key]: value }))}>
                        <SelectTrigger className="w-full min-w-0 bg-white text-slate-900"><SelectValue placeholder="Select CSV column" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__skip__">Do not import</SelectItem>
                          {csvHeaders.map((header, index) => <SelectItem key={`${header}-${index}`} value={header}>{header}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                  ))}
                </div>
                {!csvMappings.name || csvMappings.name === '__skip__' ? <p className="mt-2 text-sm text-red-600">Map a CSV column to Lead name. This field is required.</p> : null}
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">Import preview</h3>
                  <div className="flex flex-wrap gap-2 text-xs">
                    <span className="rounded-full bg-green-50 px-2 py-1 text-green-700">{csvValidRows.length} valid</span>
                    <span className="rounded-full bg-red-50 px-2 py-1 text-red-700">{csvInvalidRows.length} need attention</span>
                  </div>
                </div>
                <div className="mt-3 max-h-56 overflow-auto">
                  <table className="w-full min-w-[540px] text-left text-xs">
                    <thead className="sticky top-0 bg-slate-100 text-slate-600"><tr><th className="p-2">CSV row</th><th className="p-2">Lead name</th><th className="p-2">Phone</th><th className="p-2">Email</th><th className="p-2">Validation</th></tr></thead>
                    <tbody>{csvMappedRows.slice(0, 10).map(row => <tr key={row.line} className="border-t border-slate-100"><td className="p-2">{row.line}</td><td className="p-2">{row.payload.name || '—'}</td><td className="p-2">{row.payload.phone || '—'}</td><td className="p-2">{row.payload.email || '—'}</td><td className="p-2">{row.errors.length ? <span className="text-red-600">{row.errors.join('; ')}</span> : <span className="text-green-700">Ready</span>}</td></tr>)}</tbody>
                  </table>
                </div>
                {csvMappedRows.length > 10 && <p className="mt-2 text-xs text-slate-500">Showing the first 10 of {csvMappedRows.length} rows.</p>}
                {csvInvalidRows.length > 0 && <p className="mt-2 text-xs text-slate-600">Rows with validation errors will be skipped. Staff assignment must match an active CRM assignee by full name or user ID.</p>}
              </div>
            </>}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" className="w-full sm:w-auto" disabled={csvImporting} onClick={() => setIsImportOpen(false)}>Cancel</Button>
              <Button type="button" className="w-full sm:w-auto" disabled={csvImporting || !csvValidRows.length || !csvMappings.name || csvMappings.name === '__skip__'} onClick={() => void handleImportCsv()}>
                {csvImporting ? 'Importing…' : `Import ${csvValidRows.length} valid leads`}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Lead Form Dialog */}
      <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
        <DialogContent className="crm-lead-form-dialog w-[calc(100vw-1rem)] max-w-2xl max-h-[calc(100dvh-1rem)] overflow-y-auto overflow-x-hidden overscroll-contain bg-slate-50 border-slate-200 p-4 sm:max-h-[calc(100dvh-2rem)] sm:p-6">
          <DialogHeader className="min-w-0">
            <DialogTitle className="break-words text-slate-900">{editingLead ? 'Edit Lead' : 'Add New Lead'}</DialogTitle>
          </DialogHeader>
          <div className="min-w-0 space-y-3">
            <div className="min-w-0">
              <Label className="text-slate-700">Name *</Label>
              <Input value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} className="w-full min-w-0 bg-white border-slate-200 text-slate-900" />
            </div>
            <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="min-w-0">
                <Label className="text-slate-700">Email</Label>
                <Input value={form.email} onChange={e => setForm(p => ({ ...p, email: e.target.value }))} className="w-full min-w-0 bg-white border-slate-200 text-slate-900" />
              </div>
              <div className="min-w-0">
                <Label className="text-slate-700">Phone</Label>
                <Input value={form.phone} onChange={e => setForm(p => ({ ...p, phone: e.target.value }))} className="w-full min-w-0 bg-white border-slate-200 text-slate-900" />
              </div>
            </div>
            <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="min-w-0">
                <Label className="text-slate-700">Assignee</Label>
                <Select value={form.assigned_to || 'unassigned'} onValueChange={value => setForm(current => ({ ...current, assigned_to: value === 'unassigned' ? '' : value }))}>
                  <SelectTrigger className="w-full min-w-0 bg-white border-slate-200 text-slate-900"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="unassigned">Unassigned</SelectItem>
                    {teamMembers.map(member => <SelectItem key={member.id} value={member.id}>{[member.first_name, member.last_name].filter(Boolean).join(' ')}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-0">
                <Label className="text-slate-700">Priority</Label>
                <Select value={form.priority} onValueChange={priority => setForm(current => ({ ...current, priority }))}>
                  <SelectTrigger className="w-full min-w-0 bg-white border-slate-200 text-slate-900"><SelectValue /></SelectTrigger>
                  <SelectContent>{PRIORITIES.map(priority => <SelectItem key={priority} value={priority}>{priority}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            <div className="min-w-0">
              <Label className="text-slate-700">Property</Label>
              <Select value={form.property_key || 'none'} onValueChange={property_key => setForm(current => ({ ...current, property_key: property_key === 'none' ? '' : property_key }))}>
                <SelectTrigger className="w-full min-w-0 bg-white border-slate-200 text-slate-900"><SelectValue placeholder="Select a property" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No linked property</SelectItem>
                  {properties.map(property => <SelectItem key={`${property.kind}:${property.id}`} value={`${property.kind}:${property.id}`}>{property.name} · {property.kind}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="min-w-0">
                <Label className="text-slate-700">Source</Label>
                <Select value={form.source} onValueChange={v => setForm(p => ({ ...p, source: v }))}>
                  <SelectTrigger className="w-full min-w-0 bg-white border-slate-200 text-slate-900"><SelectValue /></SelectTrigger>
                  <SelectContent>{SOURCES.map(s => <SelectItem key={s} value={s}>{s.replace('_', ' ')}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="min-w-0">
                <Label className="text-slate-700">Status</Label>
                <Select value={form.status} onValueChange={v => setForm(p => ({ ...p, status: v }))}>
                  <SelectTrigger className="w-full min-w-0 bg-white border-slate-200 text-slate-900"><SelectValue /></SelectTrigger>
                  <SelectContent>{STATUSES.map(s => <SelectItem key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Campaign attribution (optional)</p>
              <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                <div><Label className="text-slate-700">Campaign ID</Label><Input value={form.campaign_id} onChange={e => setForm(p => ({ ...p, campaign_id: e.target.value }))} placeholder="Internal campaign ID" className="bg-white text-slate-900" /></div>
                <div><Label className="text-slate-700">Campaign name</Label><Input value={form.campaign_name} onChange={e => setForm(p => ({ ...p, campaign_name: e.target.value }))} placeholder="Campaign name" className="bg-white text-slate-900" /></div>
                <div><Label className="text-slate-700">UTM source</Label><Input value={form.utm_source} onChange={e => setForm(p => ({ ...p, utm_source: e.target.value }))} placeholder="facebook, google, email" className="bg-white text-slate-900" /></div>
                <div><Label className="text-slate-700">UTM medium</Label><Input value={form.utm_medium} onChange={e => setForm(p => ({ ...p, utm_medium: e.target.value }))} placeholder="cpc, social, newsletter" className="bg-white text-slate-900" /></div>
                <div className="sm:col-span-2"><Label className="text-slate-700">UTM campaign</Label><Input value={form.utm_campaign} onChange={e => setForm(p => ({ ...p, utm_campaign: e.target.value }))} placeholder="Campaign tracking value" className="bg-white text-slate-900" /></div>
              </div>
            </div>
            <div className="min-w-0">
              <Label className="text-slate-700">Estate Interest</Label>
              <Input value={form.estate_interest} onChange={e => setForm(p => ({ ...p, estate_interest: e.target.value }))} placeholder="e.g., Hampton Court Phase 3" className="w-full min-w-0 bg-white border-slate-200 text-slate-900" />
            </div>
            <div className="min-w-0 overflow-hidden">
              <Label className="text-slate-700">Notes</Label>
              <div className="min-w-0 max-w-full overflow-x-auto">
                <RichTextEditor
                  value={form.notes}
                  onChange={(html) => setForm(p => ({ ...p, notes: html }))}
                  maxLength={2000}
                  minHeightClassName="min-h-[100px]"
                />
              </div>
            </div>
            <div className="flex min-w-0 flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="outline" className="w-full sm:w-auto" onClick={() => setIsFormOpen(false)}>Cancel</Button>
              <Button className="w-full sm:w-auto" onClick={handleSaveLead}>{editingLead ? 'Update' : 'Create'} Lead</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={showOutcomeForm} onOpenChange={setShowOutcomeForm}><DialogContent className="bg-slate-50 border-slate-200"><DialogHeader><DialogTitle className="text-slate-900">Record conversion outcome</DialogTitle></DialogHeader><div className="space-y-3"><div className="grid grid-cols-2 gap-3"><div><Label className="text-slate-700">Outcome</Label><Select value={outcomeForm.status} onValueChange={status => setOutcomeForm(current => ({ ...current, status }))}><SelectTrigger className="bg-white border-slate-200 text-slate-900"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="won">Won</SelectItem><SelectItem value="lost">Lost</SelectItem></SelectContent></Select></div><div><Label className="text-slate-700">Close date</Label><Input type="date" value={outcomeForm.closed_at} onChange={event => setOutcomeForm(current => ({ ...current, closed_at: event.target.value }))} className="bg-white border-slate-200 text-slate-900" /></div></div>{outcomeForm.status === 'won' && <div><Label className="text-slate-700">Conversion value (₦)</Label><Input type="number" min="0" value={outcomeForm.conversion_value} onChange={event => setOutcomeForm(current => ({ ...current, conversion_value: event.target.value }))} className="bg-white border-slate-200 text-slate-900" /></div>}<div><Label className="text-slate-700">Outcome reason *</Label><Input value={outcomeForm.outcome_reason} onChange={event => setOutcomeForm(current => ({ ...current, outcome_reason: event.target.value }))} className="bg-white border-slate-200 text-slate-900" /></div><div><Label className="text-slate-700">Closing notes</Label><Input value={outcomeForm.closing_notes} onChange={event => setOutcomeForm(current => ({ ...current, closing_notes: event.target.value }))} className="bg-white border-slate-200 text-slate-900" /></div><div className="grid grid-cols-2 gap-3"><div><Label className="text-slate-700">Order ID (optional)</Label><Input value={outcomeForm.order_id} onChange={event => setOutcomeForm(current => ({ ...current, order_id: event.target.value }))} className="bg-white border-slate-200 text-slate-900" /></div><div><Label className="text-slate-700">Payment ID (optional)</Label><Input value={outcomeForm.payment_id} onChange={event => setOutcomeForm(current => ({ ...current, payment_id: event.target.value }))} className="bg-white border-slate-200 text-slate-900" /></div></div><Button className="w-full" onClick={handleSaveOutcome}>Save outcome</Button></div></DialogContent></Dialog>
    </div>
  );
};

export default AdminCRMLeads;
