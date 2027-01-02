import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/auth';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Activity, AlertCircle, ArrowRight, CalendarClock, CheckCircle2, CircleDollarSign, Clock3, Phone, RefreshCw, Target, TrendingUp, Users, BriefcaseBusiness, PanelLeftClose, PanelLeftOpen, ListChecks, BrainCircuit, BarChart3, UserRoundSearch, Trophy } from 'lucide-react';
import { format } from 'date-fns';
import AdminCRMLeads from '@/components/admin/AdminCRMLeads';
import AdminCustomer360 from '@/components/admin/AdminCustomer360';
import AdminLeadAIAssistant from '@/components/admin/AdminLeadAIAssistant';
import AdminInquiryAnalytics from '@/components/admin/AdminInquiryAnalytics';
import AdminHRITWorkspace from '@/components/admin/AdminHRITWorkspace';
import AdminCRMPerformance from '@/components/admin/AdminCRMPerformance';
import AdminCRMAttribution from '@/components/admin/AdminCRMAttribution';
import DarkModeToggle from '@/components/navbar/DarkModeToggle';
import { useIsGlobalAdmin } from '@/hooks/useIsGlobalAdmin';
import './crm-premium.css';

type Lead = { id: string; customer_id: string | null; name: string; phone: string | null; status: string; source: string; priority: string; conversion_value: number | null; estate_interest: string | null; assigned_to: string | null; created_at: string };
type FollowUp = { id: string; lead_id: string; scheduled_at: string; action_type: string; notes: string | null; completed_at: string | null; cancelled_at: string | null };
type Journey = { id: string; service_type: string; status: string; priority: string; source: string | null; assigned_to: string | null; lead_id: string | null; customer_id: string | null; updated_at: string; created_at: string };

const STATUSES = ['new', 'contacted', 'qualified', 'proposal', 'won', 'lost'];
const formatNaira = (value: number) => new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 }).format(value);
const titleCase = (value: string) => value.replace(/[_-]/g, ' ').replace(/\b\w/g, char => char.toUpperCase());

const AdminCRMWorkspace: React.FC = () => {
  const { userRole, hasPermission } = useAuth();
  const canManagePeople = ['super_admin', 'admin_dir', 'admin_acct', 'admin_adm', 'admin_it', 'admin'].includes(userRole || '') || hasPermission('admin:manage_departments');
  const { isGlobalAdmin } = useIsGlobalAdmin();
  const canViewPerformance = isGlobalAdmin || userRole === 'admin_acct';
  const [leads, setLeads] = useState<Lead[]>([]);
  const [followUps, setFollowUps] = useState<FollowUp[]>([]);
  const [journeys, setJourneys] = useState<Journey[]>([]);
  const [journeyPeople, setJourneyPeople] = useState<Record<string, string>>({});
  const [journeySearch, setJourneySearch] = useState('');
  const [journeyStatus, setJourneyStatus] = useState('all');
  const [loading, setLoading] = useState(true);
  const [crmNavCollapsed, setCrmNavCollapsed] = useState(false);
  const [activeSection, setActiveSection] = useState('crm-overview');

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    const [{ data: leadRows, error: leadError }, { data: followUpRows, error: followUpError }, { data: journeyRows, error: journeyError }] = await Promise.all([
      supabase.from('crm_leads').select('id,customer_id,name,phone,status,source,priority,conversion_value,estate_interest,assigned_to,created_at').order('created_at', { ascending: false }),
      supabase.from('crm_follow_ups').select('id,lead_id,scheduled_at,action_type,notes,completed_at,cancelled_at').is('completed_at', null).is('cancelled_at', null).order('scheduled_at', { ascending: true }),
      supabase.from('service_journeys').select('id,service_type,status,priority,source,assigned_to,lead_id,customer_id,created_at,updated_at').order('updated_at', { ascending: false }).limit(250),
    ]);
    if (!leadError) setLeads((leadRows || []) as Lead[]);
    if (!followUpError) setFollowUps((followUpRows || []) as FollowUp[]);
    if (!journeyError) {
      const nextJourneys = (journeyRows || []) as Journey[];
      setJourneys(nextJourneys);
      const peopleIds = Array.from(new Set(nextJourneys.flatMap(row => [row.customer_id, row.assigned_to]).filter((id): id is string => Boolean(id))));
      if (peopleIds.length) {
        const { data: peopleRows, error: peopleError } = await supabase.from('profiles').select('id,first_name,last_name').in('id', peopleIds);
        if (!peopleError) setJourneyPeople(Object.fromEntries((peopleRows || []).map((person: any) => [person.id, [person.first_name, person.last_name].filter(Boolean).join(' ') || 'Bridgefort user'])));
      } else setJourneyPeople({});
    }
    setLoading(false);
  }, []);

  useEffect(() => { void loadWorkspace(); }, [loadWorkspace]);

  useEffect(() => {
    const channel = supabase.channel('admin-crm-service-journey-monitor')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'service_journeys' }, () => { void loadWorkspace(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [loadWorkspace]);

  const metrics = useMemo(() => {
    const closed = leads.filter(lead => lead.status === 'won' || lead.status === 'lost');
    const won = leads.filter(lead => lead.status === 'won');
    const today = new Date().toDateString();
    return {
      total: leads.length,
      journeys: journeys.length,
      newLeads: leads.filter(lead => lead.status === 'new').length,
      qualified: leads.filter(lead => lead.status === 'qualified').length,
      won: won.length,
      overdue: followUps.filter(item => new Date(item.scheduled_at).getTime() < Date.now()).length,
      today: followUps.filter(item => new Date(item.scheduled_at).toDateString() === today).length,
      winRate: closed.length ? Math.round((won.length / closed.length) * 100) : 0,
      wonValue: won.reduce((sum, lead) => sum + Number(lead.conversion_value || 0), 0),
    };
  }, [leads, followUps, journeys]);

  const pipeline = useMemo(() => STATUSES.map(status => ({ status, count: leads.filter(lead => lead.status === status).length })), [leads]);

  const filteredJourneys = useMemo(() => {
    const query = journeySearch.trim().toLowerCase();
    const leadMap = new Map(leads.map(lead => [lead.id, lead]));
    return journeys.filter(journey => {
      const lead = journey.lead_id ? leadMap.get(journey.lead_id) : undefined;
      const customerName = lead?.name || (journey.customer_id ? journeyPeople[journey.customer_id] : '') || '';
      const assignedName = journey.assigned_to ? journeyPeople[journey.assigned_to] || '' : '';
      const matchesStatus = journeyStatus === 'all' || journey.status.toUpperCase() === journeyStatus;
      const matchesSearch = !query || [customerName, assignedName, journey.service_type, journey.status, journey.source || ''].join(' ').toLowerCase().includes(query);
      return matchesStatus && matchesSearch;
    });
  }, [journeys, leads, journeyPeople, journeySearch, journeyStatus]);

  const sourceBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    leads.forEach(lead => counts.set(lead.source || 'other', (counts.get(lead.source || 'other') || 0) + 1));
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 6);
  }, [leads]);

  const attention = useMemo(() => {
    const leadMap = new Map(leads.map(lead => [lead.id, lead]));
    return followUps.slice(0, 10)
      .map(item => ({ followUp: item, lead: leadMap.get(item.lead_id) })).filter(item => item.lead);
  }, [leads, followUps]);

  return (
    <div className="crm-premium space-y-4">
      <div className="crm-workspace-header flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div><p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#B89A55]">Bridgefort Homes</p><h2 className="mt-1 text-xl font-semibold text-foreground">Premium CRM workspace</h2><p className="mt-1 text-xs text-muted-foreground">Leads, relationships, follow-through and sales performance in one place.</p></div>
        <div className="flex items-center gap-2 self-end sm:self-auto"><span className="text-xs text-muted-foreground">Appearance</span><DarkModeToggle /></div>
      </div>
      <div className={`grid grid-cols-1 gap-5 lg:items-start ${crmNavCollapsed ? "lg:grid-cols-[4.25rem_minmax(0,1fr)]" : "lg:grid-cols-[14rem_minmax(0,1fr)]"}`}>
      <aside className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm lg:sticky lg:top-24 lg:max-h-[calc(100dvh-8rem)] lg:overflow-y-auto">
        <div className="flex items-center justify-between gap-2 mb-3"><p className={`text-xs font-bold uppercase tracking-wider text-slate-500 ${crmNavCollapsed ? "lg:hidden" : ""}`}>CRM workspace</p><Button type="button" variant="ghost" size="icon" className="hidden lg:inline-flex text-slate-600 hover:bg-slate-100" onClick={() => setCrmNavCollapsed(value => !value)} aria-label={crmNavCollapsed ? "Expand CRM submenu" : "Collapse CRM submenu"}>{crmNavCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}</Button></div>
        <div className="flex min-w-0 gap-1 overflow-x-auto pb-1 lg:block lg:overflow-visible">
        {[{ id: "crm-overview", label: "Overview", icon: Target }, { id: "crm-leads", label: "Lead management", icon: Users }, { id: "crm-pipeline", label: "Sales pipeline", icon: ListChecks }, { id: "crm-journeys", label: "Service journeys", icon: BriefcaseBusiness }, { id: "crm-followups", label: "Follow-ups", icon: CalendarClock }, { id: "crm-ai", label: "AI lead intelligence", icon: BrainCircuit }, { id: "crm-analytics", label: "Inquiry analytics", icon: BarChart3 }, { id: "crm-attribution", label: "Campaigns & segments", icon: Target }, { id: "crm-customer360", label: "Customer 360", icon: UserRoundSearch }, ...(canViewPerformance ? [{ id: "crm-performance", label: "Staff performance", icon: Trophy }] : []), ...(canManagePeople ? [{ id: "crm-admin-hrit", label: "Administration, HR & IT", icon: BriefcaseBusiness }] : [])].map(item => <button key={item.id} type="button" onClick={() => setActiveSection(item.id)} title={crmNavCollapsed ? item.label : undefined} className={`w-auto shrink-0 whitespace-nowrap flex items-center gap-3 rounded-xl px-3 py-2.5 mb-1 text-left text-sm font-medium transition-colors ${activeSection === item.id ? "bg-violet-100 text-violet-950 ring-1 ring-violet-200" : "text-slate-700 hover:bg-violet-50 hover:text-violet-900"} lg:w-full ${crmNavCollapsed ? "lg:justify-center lg:px-2" : ""}`}><item.icon className="h-4 w-4 shrink-0" /><span className={crmNavCollapsed ? "lg:hidden" : ""}>{item.label}</span></button>)}
        </div>
      </aside>
      <div className="min-w-0 space-y-5">
      {activeSection === "crm-overview" && <Card id="crm-overview" className="bg-white border-slate-200 shadow-sm scroll-mt-28">
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <CardTitle className="text-slate-900 flex items-center gap-2"><Target className="h-5 w-5 text-primary" />CRM Workspace</CardTitle>
              <p className="text-sm text-slate-600 mt-1">One place to see the sales pipeline, follow-ups and conversion activity.</p>
            </div>
            <Button variant="outline" size="sm" onClick={() => void loadWorkspace()} disabled={loading} className="gap-2">
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />Refresh
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-3">
            {[
              { label: 'Total Leads', value: metrics.total, icon: Users },
              { label: 'New', value: metrics.newLeads, icon: Activity },
              { label: 'Qualified', value: metrics.qualified, icon: TrendingUp },
              { label: 'Won', value: metrics.won, icon: CheckCircle2 },
              { label: 'Overdue', value: metrics.overdue, icon: AlertCircle },
              { label: 'Today', value: metrics.today, icon: CalendarClock },
              { label: 'Win Rate', value: `${metrics.winRate}%`, icon: Target },
              { label: 'Won Value', value: formatNaira(metrics.wonValue), icon: CircleDollarSign },
            ].map(item => (
              <div key={item.label} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-center gap-2 text-slate-600"><item.icon className="h-4 w-4" /><span className="text-xs">{item.label}</span></div>
                <p className="text-lg font-bold text-slate-900 mt-1 truncate">{item.value}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            <Card id="crm-pipeline" className="xl:col-span-2 bg-white border-slate-200 shadow-sm scroll-mt-28">
              <CardHeader className="pb-2"><CardTitle className="text-sm text-slate-900">Pipeline</CardTitle></CardHeader>
              <CardContent><div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2">
                {pipeline.map(item => <div key={item.status} className="rounded-xl border border-slate-200 bg-slate-50 p-3"><p className="text-xs text-slate-600">{titleCase(item.status)}</p><p className="text-xl font-semibold text-slate-900">{item.count}</p></div>)}
              </div></CardContent>
            </Card>
            <Card className="bg-white border-slate-200 shadow-sm scroll-mt-28">
              <CardHeader className="pb-2"><CardTitle className="text-sm text-slate-900">Lead Sources</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                {sourceBreakdown.length === 0 && <p className="text-sm text-slate-500">No lead data yet.</p>}
                {sourceBreakdown.map(([source, count]) => <div key={source} className="flex items-center justify-between text-sm"><span className="text-slate-700">{titleCase(source)}</span><Badge variant="secondary">{count}</Badge></div>)}
              </CardContent>
            </Card>
          </div>



          <Card id="crm-journeys" className="bg-white border-slate-200 shadow-sm scroll-mt-28">
            <CardHeader className="pb-2">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <CardTitle className="text-sm text-slate-900 flex items-center gap-2"><BriefcaseBusiness className="h-4 w-4 text-primary" />Service Journeys</CardTitle>
                <span className="text-xs text-slate-600">{metrics.journeys} linked service records</span>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                {Array.from(new Set(journeys.map(j => j.service_type))).slice(0,5).map(type => {
                  const count = journeys.filter(j => j.service_type === type).length;
                  const active = journeys.filter(j => j.service_type === type && !['CONVERTED','LOST','CLOSED','COMPLETED','CANCELLED','DECLINED','EXPIRED'].includes(j.status)).length;
                  return <div key={type} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <p className="text-[11px] uppercase tracking-wide text-slate-600">{titleCase(type)}</p>
                    <p className="mt-1 text-xl font-semibold text-slate-900">{count}</p>
                    <p className="text-[11px] text-slate-600">{active} active</p>
                  </div>;
                })}
                {journeys.length === 0 && <p className="col-span-full py-4 text-center text-sm text-slate-500">Service journeys will appear here as customers interact with Bridgefort services.</p>}
              </div>
            </CardContent>
          </Card>

          <Card id="crm-followups" className="bg-white border-slate-200 shadow-sm scroll-mt-28">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm text-slate-900 flex items-center gap-2"><Clock3 className="h-4 w-4 text-amber-400" />Follow-ups requiring attention</CardTitle>
                <span className="text-xs text-slate-600">Overdue + due today</span>
              </div>
            </CardHeader>
            <CardContent>
              {attention.length === 0 ? <div className="py-5 text-center text-sm text-slate-500">No pending follow-ups.</div> : (
                <div className="divide-y divide-slate-200">
                  {attention.map(({ followUp, lead }) => {
                    const dueTime = new Date(followUp.scheduled_at).getTime();
                    const overdue = dueTime < Date.now();
                    const dueToday = new Date(followUp.scheduled_at).toDateString() === new Date().toDateString();
                    return <div key={followUp.id} className="flex flex-col md:flex-row md:items-center md:justify-between gap-2 py-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2"><span className="font-medium text-slate-900 truncate">{lead?.name}</span><Badge className={overdue ? 'bg-red-100 text-red-800 border border-red-200' : 'bg-amber-100 text-amber-900 border border-amber-200'}>{overdue ? 'Overdue' : dueToday ? 'Today' : 'Upcoming'}</Badge></div>
                        <p className="text-xs text-slate-600 mt-1">{titleCase(followUp.action_type)} · {format(new Date(followUp.scheduled_at), 'MMM d, h:mm a')}{lead?.estate_interest ? ` · ${lead.estate_interest}` : ''}</p>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-slate-500">{lead?.phone && <Phone className="h-3.5 w-3.5" />}<ArrowRight className="h-3.5 w-3.5" /></div>
                    </div>;
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </CardContent>
      </Card>}
      {activeSection === "crm-pipeline" && <Card id="crm-pipeline-view" className="bg-white border-slate-200 shadow-sm"><CardHeader><CardTitle className="text-slate-900">Sales pipeline</CardTitle><p className="text-sm text-slate-600">Lead distribution across each sales stage.</p></CardHeader><CardContent><div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">{pipeline.map(item => <div key={item.status} className="rounded-xl border border-slate-200 bg-slate-50 p-4"><p className="text-xs text-slate-600">{titleCase(item.status)}</p><p className="text-2xl font-semibold text-slate-900 mt-1">{item.count}</p></div>)}</div></CardContent></Card>}
      {activeSection === "crm-journeys" && <Card id="crm-journeys-view" className="bg-white border-slate-200 shadow-sm"><CardHeader><div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"><div><CardTitle className="text-slate-900">Client service journey monitor</CardTitle><p className="text-sm text-slate-600">Current status, client ownership and staff assignment across Bridgefort service requests.</p></div><Button variant="outline" size="sm" onClick={() => void loadWorkspace()} disabled={loading}><RefreshCw className={`mr-2 h-4 w-4 ${loading ? 'animate-spin' : ''}`}/>Refresh</Button></div></CardHeader><CardContent className="space-y-4"><div className="grid grid-cols-2 gap-2 sm:grid-cols-4"><div className="rounded-xl border border-slate-200 bg-slate-50 p-3"><p className="text-xs text-slate-600">All journeys</p><p className="text-xl font-bold text-slate-900">{journeys.length}</p></div><div className="rounded-xl border border-slate-200 bg-slate-50 p-3"><p className="text-xs text-slate-600">Active</p><p className="text-xl font-bold text-slate-900">{journeys.filter(j => !['COMPLETED','CANCELLED','DECLINED','EXPIRED','CLOSED'].includes(j.status.toUpperCase())).length}</p></div><div className="rounded-xl border border-slate-200 bg-slate-50 p-3"><p className="text-xs text-slate-600">Awaiting client</p><p className="text-xl font-bold text-slate-900">{journeys.filter(j => ['CUSTOMER_CONFIRMATION','WAITING_FOR_CLIENT','PAYMENT_PENDING'].includes(j.status.toUpperCase())).length}</p></div><div className="rounded-xl border border-slate-200 bg-slate-50 p-3"><p className="text-xs text-slate-600">Completed</p><p className="text-xl font-bold text-slate-900">{journeys.filter(j => ['COMPLETED','CLOSED'].includes(j.status.toUpperCase())).length}</p></div></div><div className="flex flex-col gap-2 sm:flex-row"><input value={journeySearch} onChange={event => setJourneySearch(event.target.value)} placeholder="Search client, service or assigned staff…" className="min-h-10 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-violet-300"/><select value={journeyStatus} onChange={event => setJourneyStatus(event.target.value)} className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900"><option value="all">All statuses</option>{Array.from(new Set(journeys.map(j => j.status.toUpperCase()))).sort().map(status => <option key={status} value={status}>{titleCase(status)}</option>)}</select></div><div className="space-y-2">{filteredJourneys.map(journey => { const lead = journey.lead_id ? leads.find(item => item.id === journey.lead_id) : undefined; const customerName = lead?.name || (journey.customer_id ? journeyPeople[journey.customer_id] : '') || 'Client account'; const assignedName = journey.assigned_to ? journeyPeople[journey.assigned_to] || 'Assigned staff' : 'Unassigned'; const status = journey.status.toUpperCase(); const terminalStatus = ['COMPLETED','CLOSED','CANCELLED','DECLINED','EXPIRED'].includes(status); return <article key={journey.id} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4"><div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold text-slate-900">{customerName}</h3><Badge className={terminalStatus ? 'border border-emerald-200 bg-emerald-50 text-emerald-800' : status === 'URGENT' ? 'border border-red-200 bg-red-50 text-red-800' : 'border border-violet-200 bg-violet-50 text-violet-900'}>{titleCase(status)}</Badge><Badge variant="outline">{titleCase(journey.priority)}</Badge></div><p className="mt-1 text-sm font-medium text-slate-800">{titleCase(journey.service_type)}</p><p className="mt-1 text-xs text-slate-600">Assigned to: {assignedName} · Source: {journey.source ? titleCase(journey.source) : 'Not specified'}</p></div><div className="shrink-0 text-left text-xs text-slate-500 sm:text-right"><p>Last updated</p><p className="mt-1 font-medium text-slate-700">{format(new Date(journey.updated_at), 'dd MMM yyyy, h:mm a')}</p></div></div></article>;})}{filteredJourneys.length === 0 && <p className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">{journeys.length ? 'No journeys match these filters.' : 'Service journeys will appear here as customers interact with Bridgefort services.'}</p>}</div></CardContent></Card>}
      {activeSection === "crm-followups" && <Card id="crm-followups-view" className="bg-white border-slate-200 shadow-sm"><CardHeader><CardTitle className="text-slate-900">Follow-ups</CardTitle><p className="text-sm text-slate-600">Overdue, due-today and upcoming follow-ups.</p></CardHeader><CardContent>{attention.length === 0 ? <p className="py-5 text-center text-sm text-slate-500">No pending follow-ups.</p> : <div className="divide-y divide-slate-200">{attention.map(({followUp, lead}) => { const dueTime = new Date(followUp.scheduled_at).getTime(); const overdue = dueTime < Date.now(); const dueToday = new Date(followUp.scheduled_at).toDateString() === new Date().toDateString(); return <div key={followUp.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><div className="flex items-center gap-2"><span className="font-medium text-slate-900 truncate">{lead?.name}</span><Badge className={overdue ? "bg-red-100 text-red-800 border border-red-200" : "bg-amber-100 text-amber-900 border border-amber-200"}>{overdue ? "Overdue" : dueToday ? "Today" : "Upcoming"}</Badge></div><p className="text-xs text-slate-600 mt-1">{titleCase(followUp.action_type)} · {format(new Date(followUp.scheduled_at), "MMM d, h:mm a")}{lead?.estate_interest ? ` · ${lead.estate_interest}` : ""}</p></div>{lead?.phone && <span className="text-xs text-slate-600">{lead.phone}</span>}</div>; })}</div>}</CardContent></Card>}
      {activeSection === "crm-ai" && <div id="crm-ai" className="min-w-0"><AdminLeadAIAssistant /></div>}
      {canViewPerformance && activeSection === "crm-performance" && <div id="crm-performance" className="min-w-0"><AdminCRMPerformance /></div>}
      {activeSection === "crm-analytics" && <div id="crm-analytics" className="min-w-0"><AdminInquiryAnalytics /></div>}
      {activeSection === "crm-attribution" && <div id="crm-attribution" className="min-w-0"><AdminCRMAttribution /></div>}
      {activeSection === "crm-leads" && <div id="crm-leads" className="min-w-0"><AdminCRMLeads /></div>}
      {activeSection === "crm-customer360" && <div id="crm-customer360" className="min-w-0"><AdminCustomer360 /></div>}
      {canManagePeople && activeSection === "crm-admin-hrit" && <div id="crm-admin-hrit" className="min-w-0"><AdminHRITWorkspace /></div>}
      </div>
    </div>
      </div>
  );
};

export default AdminCRMWorkspace;
