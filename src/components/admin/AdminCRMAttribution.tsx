import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/auth';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { toast } from '@/hooks/use-toast';
import { BarChart3, BookmarkPlus, RefreshCw, Trash2 } from 'lucide-react';

type Lead = { id: string; name: string; status: string; source: string | null; priority: string; conversion_value: number | null; campaign_id: string | null; campaign_name: string | null; utm_source: string | null; utm_medium: string | null; utm_campaign: string | null; created_at: string };
type Filters = { status: string; source: string; priority: string };
type Segment = { id: string; name: string; description: string | null; filters: Filters; is_shared: boolean; created_by: string };

const EMPTY_FILTERS: Filters = { status: 'all', source: 'all', priority: 'all' };
const titleCase = (value: string) => value.replace(/[_-]/g, ' ').replace(/\\b\\w/g, char => char.toUpperCase());\nconst matchesFilters = (lead: Lead, selected: Filters) =>\n  (selected.status === 'all' || lead.status === selected.status) &&\n  (selected.source === 'all' || (lead.source || 'other') === selected.source) &&\n  (selected.priority === 'all' || lead.priority === selected.priority);

const AdminCRMAttribution: React.FC = () => {
  const { user } = useAuth();
  const [leads, setLeads] = useState<Lead[]>([]);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const [{ data: leadRows, error: leadError }, { data: segmentRows, error: segmentError }] = await Promise.all([
      supabase.from('crm_leads').select('id,name,status,source,priority,conversion_value,campaign_id,campaign_name,utm_source,utm_medium,utm_campaign,created_at').order('created_at', { ascending: false }).limit(2000),
      supabase.from('crm_saved_segments').select('id,name,description,filters,is_shared,created_by').order('updated_at', { ascending: false }),
    ]);
    if (leadError) toast({ title: 'Unable to load CRM attribution', description: leadError.message, variant: 'destructive' });
    else setLeads((leadRows || []) as Lead[]);
    if (segmentError) toast({ title: 'Unable to load saved segments', description: segmentError.message, variant: 'destructive' });
    else setSegments((segmentRows || []) as Segment[]);
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const matches = (lead: Lead, selected: Filters) =>
    (selected.status === 'all' || lead.status === selected.status) &&
    (selected.source === 'all' || (lead.source || 'other') === selected.source) &&
    (selected.priority === 'all' || lead.priority === selected.priority);

  const filtered = useMemo(() => leads.filter(lead => matches(lead, filters)), [leads, filters]);
  const campaigns = useMemo(() => {
    const grouped = new Map<string, { name: string; leads: number; won: number; value: number; sources: Set<string> }>();
    leads.forEach(lead => {
      const key = lead.campaign_id || lead.utm_campaign || lead.campaign_name;
      if (!key) return;
      const row = grouped.get(key) || { name: lead.campaign_name || lead.utm_campaign || key, leads: 0, won: 0, value: 0, sources: new Set<string>() };
      row.leads += 1;
      if (lead.status === 'won') { row.won += 1; row.value += Number(lead.conversion_value || 0); }
      if (lead.utm_source) row.sources.add(lead.utm_source);
      grouped.set(key, row);
    });
    return [...grouped.entries()].map(([id, row]) => ({ id, ...row })).sort((a, b) => b.leads - a.leads);
  }, [leads]);

  const saveSegment = async () => {
    if (!name.trim() || !user?.id) return;
    setSaving(true);
    const { error } = await supabase.from('crm_saved_segments').insert({
      name: name.trim(), description: description.trim() || null, filters, created_by: user.id, is_shared: false,
    });
    setSaving(false);
    if (error) { toast({ title: 'Segment not saved', description: error.message, variant: 'destructive' }); return; }
    toast({ title: 'Customer segment saved' });
    setName(''); setDescription(''); await load();
  };

  const deleteSegment = async (segment: Segment) => {
    if (!confirm(`Delete saved segment "${segment.name}"?`)) return;
    const { error } = await supabase.from('crm_saved_segments').delete().eq('id', segment.id);
    if (error) { toast({ title: 'Unable to delete segment', description: error.message, variant: 'destructive' }); return; }
    toast({ title: 'Segment deleted' }); await load();
  };

  const formatNaira = (value: number) => new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 }).format(value);

  return <div className="space-y-4">
    <Card className="border-slate-200 bg-white shadow-sm">
      <CardHeader className="flex flex-row items-center justify-between gap-2"><div><CardTitle className="flex items-center gap-2 text-slate-900"><BarChart3 className="h-5 w-5 text-primary" />Campaign attribution</CardTitle><p className="mt-1 text-sm text-slate-600">Lead and won-value reporting from recorded campaign and UTM attribution.</p></div><Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}><RefreshCw className={`mr-2 h-4 w-4 ${loading ? 'animate-spin' : ''}`} />Refresh</Button></CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          <div className="rounded-xl border bg-slate-50 p-3"><p className="text-xs text-slate-600">Leads tracked</p><p className="text-xl font-semibold text-slate-900">{leads.filter(l => l.campaign_id || l.campaign_name || l.utm_campaign).length}</p></div>
          <div className="rounded-xl border bg-slate-50 p-3"><p className="text-xs text-slate-600">Campaigns</p><p className="text-xl font-semibold text-slate-900">{campaigns.length}</p></div>
          <div className="rounded-xl border bg-slate-50 p-3"><p className="text-xs text-slate-600">Won leads</p><p className="text-xl font-semibold text-slate-900">{campaigns.reduce((sum, c) => sum + c.won, 0)}</p></div>
          <div className="rounded-xl border bg-slate-50 p-3"><p className="text-xs text-slate-600">Won value</p><p className="text-lg font-semibold text-slate-900">{formatNaira(campaigns.reduce((sum, c) => sum + c.value, 0))}</p></div>
        </div>
        {campaigns.length ? <div className="overflow-x-auto rounded-xl border"><table className="w-full min-w-[620px] text-sm"><thead className="bg-slate-50 text-left text-slate-600"><tr><th className="p-3">Campaign</th><th className="p-3">Leads</th><th className="p-3">Won</th><th className="p-3">Won value</th><th className="p-3">UTM sources</th></tr></thead><tbody>{campaigns.map(c => <tr key={c.id} className="border-t"><td className="p-3"><span className="font-medium text-slate-900">{c.name}</span><span className="block text-xs text-slate-500">{c.id}</span></td><td className="p-3">{c.leads}</td><td className="p-3">{c.won}</td><td className="p-3">{formatNaira(c.value)}</td><td className="p-3">{[...c.sources].join(', ') || '—'}</td></tr>)}</tbody></table></div> : <p className="rounded-xl border border-dashed p-5 text-center text-sm text-slate-500">No campaign attribution has been recorded yet. Existing leads remain unchanged.</p>}
      </CardContent>
    </Card>

    <Card className="border-slate-200 bg-white shadow-sm">
      <CardHeader><CardTitle className="text-slate-900">Reusable customer segments</CardTitle><p className="text-sm text-slate-600">Save common lead filters and reopen them whenever you need a focused customer list.</p></CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div><Label>Lead status</Label><Select value={filters.status} onValueChange={value => setFilters(old => ({ ...old, status: value }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All statuses</SelectItem>{['new','contacted','qualified','proposal','won','lost'].map(v => <SelectItem key={v} value={v}>{titleCase(v)}</SelectItem>)}</SelectContent></Select></div>
          <div><Label>Lead source</Label><Select value={filters.source} onValueChange={value => setFilters(old => ({ ...old, source: value }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All sources</SelectItem>{[...new Set(leads.map(l => l.source).filter((v): v is string => Boolean(v)))].sort().map(v => <SelectItem key={v} value={v}>{titleCase(v)}</SelectItem>)}</SelectContent></Select></div>
          <div><Label>Priority</Label><Select value={filters.priority} onValueChange={value => setFilters(old => ({ ...old, priority: value }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All priorities</SelectItem>{['low','medium','high','urgent'].map(v => <SelectItem key={v} value={v}>{titleCase(v)}</SelectItem>)}</SelectContent></Select></div>
        </div>
        <div className="flex flex-wrap items-end gap-2"><div className="min-w-[180px] flex-1"><Label>Segment name</Label><Input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. High-priority qualified leads" /></div><div className="min-w-[180px] flex-1"><Label>Description (optional)</Label><Input value={description} onChange={e => setDescription(e.target.value)} placeholder="What this segment is for" /></div><Button onClick={() => void saveSegment()} disabled={saving || !name.trim()}><BookmarkPlus className="mr-2 h-4 w-4" />Save segment</Button></div>
        <div className="flex items-center justify-between text-sm"><span className="font-medium text-slate-800">Matching leads</span><Badge variant="secondary">{filtered.length}</Badge></div>
        <div className="max-h-64 space-y-2 overflow-y-auto">{filtered.slice(0, 40).map(lead => <div key={lead.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2"><div><p className="text-sm font-medium text-slate-900">{lead.name}</p><p className="text-xs text-slate-500">{titleCase(lead.status)} · {titleCase(lead.source || 'other')} · {titleCase(lead.priority)}</p></div>{lead.campaign_name && <Badge variant="outline">{lead.campaign_name}</Badge>}</div>)}{filtered.length === 0 && <p className="py-4 text-center text-sm text-slate-500">No leads match these filters.</p>}</div>
        <div className="border-t pt-3"><h3 className="mb-2 text-sm font-semibold text-slate-900">Saved segments</h3>{segments.length ? <div className="space-y-2">{segments.map(segment => <div key={segment.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"><button type="button" className="min-w-0 flex-1 text-left" onClick={() => setFilters({ ...EMPTY_FILTERS, ...segment.filters })}><span className="block font-medium text-slate-900">{segment.name}</span><span className="block text-xs text-slate-500">{segment.description || 'No description'}</span><span className="mt-1 block text-xs text-violet-700">Apply segment</span></button>{segment.created_by === user?.id && <Button variant="ghost" size="icon" aria-label={`Delete ${segment.name}`} onClick={() => void deleteSegment(segment)}><Trash2 className="h-4 w-4" /></Button>}</div>)}</div> : <p className="text-sm text-slate-500">No saved segments yet.</p>}</div>
      </CardContent>
    </Card>
  </div>;
};

export default AdminCRMAttribution;
