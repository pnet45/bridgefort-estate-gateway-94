import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, Clock3, MailCheck, MailOpen, RefreshCw, Search, UserRound } from 'lucide-react';
import { format, differenceInHours } from 'date-fns';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { toast } from 'sonner';

type ContactEnquiry = {
  id: string;
  name: string;
  email: string;
  subject: string;
  created_at: string | null;
  responded: boolean | null;
  responded_at: string | null;
  responded_by: string | null;
};

type StaffProfile = { id: string; first_name: string | null; last_name: string | null };
type OutboundLog = { id: string; recipient_email: string; subject: string; sent_at: string; sender_id: string | null; status: string };

const displayName = (profile?: StaffProfile) =>
  profile ? [profile.first_name, profile.last_name].filter(Boolean).join(' ').trim() || 'Bridgefort administrator' : 'Former / unavailable account';

const hoursLabel = (hours: number) => {
  if (hours < 1) return 'Less than 1 hour';
  if (hours < 24) return `${Math.round(hours)}h`;
  const days = Math.floor(hours / 24);
  const remainder = Math.round(hours % 24);
  return remainder ? `${days}d ${remainder}h` : `${days}d`;
};

export default function AdminEmailAccountability() {
  const [enquiries, setEnquiries] = useState<ContactEnquiry[]>([]);
  const [outbound, setOutbound] = useState<OutboundLog[]>([]);
  const [profiles, setProfiles] = useState<StaffProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'all' | 'pending' | 'responded'>('all');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
      const [enquiryResult, outboundResult] = await Promise.all([
        supabase.from('contact_messages')
          .select('id,name,email,subject,created_at,responded,responded_at,responded_by')
          .gte('created_at', since)
          .order('created_at', { ascending: false })
          .limit(1000),
        supabase.from('email_logs')
          .select('id,recipient_email,subject,sent_at,sender_id,status')
          .gte('sent_at', since)
          .order('sent_at', { ascending: false })
          .limit(1000),
      ]);
      if (enquiryResult.error) throw enquiryResult.error;
      if (outboundResult.error) throw outboundResult.error;

      const nextEnquiries = (enquiryResult.data || []) as ContactEnquiry[];
      const nextOutbound = (outboundResult.data || []) as OutboundLog[];
      const staffIds = [...new Set([
        ...nextEnquiries.map(item => item.responded_by),
        ...nextOutbound.map(item => item.sender_id),
      ].filter((id): id is string => !!id))];

      let nextProfiles: StaffProfile[] = [];
      if (staffIds.length) {
        const { data, error } = await supabase.from('profiles').select('id,first_name,last_name').in('id', staffIds);
        if (error) throw error;
        nextProfiles = (data || []) as StaffProfile[];
      }
      setEnquiries(nextEnquiries);
      setOutbound(nextOutbound);
      setProfiles(nextProfiles);
    } catch (error: any) {
      toast.error(error?.message || 'Unable to load email accountability records');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const profileById = useMemo(() => new Map(profiles.map(profile => [profile.id, profile])), [profiles]);
  const recentEnquiries = useMemo(() => {
    const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
    return enquiries.filter(item => item.created_at && new Date(item.created_at).getTime() >= cutoff);
  }, [enquiries]);

  const stats = useMemo(() => {
    const pending = recentEnquiries.filter(item => !item.responded);
    const responded = recentEnquiries.filter(item => item.responded && item.responded_at && item.created_at);
    const responseHours = responded.map(item => Math.max(0, (new Date(item.responded_at!).getTime() - new Date(item.created_at!).getTime()) / 3600000));
    const average = responseHours.length ? responseHours.reduce((sum, value) => sum + value, 0) / responseHours.length : null;
    const now = Date.now();
    return {
      received: recentEnquiries.length,
      pending: pending.length,
      responded: recentEnquiries.filter(item => item.responded).length,
      average,
      overdue24h: pending.filter(item => item.created_at && differenceInHours(now, new Date(item.created_at)) >= 24).length,
      outbound: outbound.filter(item => item.status === 'sent').length,
    };
  }, [recentEnquiries, outbound]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return enquiries.filter(item => {
      if (status === 'pending' && item.responded) return false;
      if (status === 'responded' && !item.responded) return false;
      if (!query) return true;
      return [item.name, item.email, item.subject].some(value => String(value || '').toLowerCase().includes(query));
    });
  }, [enquiries, search, status]);

  const staffRows = useMemo(() => {
    const ids = new Set<string>();
    enquiries.forEach(item => { if (item.responded_by) ids.add(item.responded_by); });
    outbound.forEach(item => { if (item.sender_id) ids.add(item.sender_id); });
    return [...ids].map(id => ({
      id,
      name: displayName(profileById.get(id)),
      handled: recentEnquiries.filter(item => item.responded_by === id).length,
      sent: outbound.filter(item => item.sender_id === id && item.status === 'sent').length,
    })).sort((a, b) => (b.handled + b.sent) - (a.handled + a.sent));
  }, [recentEnquiries, outbound, profileById]);

  return (
    <div className="min-w-0 flex-1 overflow-auto bg-slate-50 p-4 md:p-6">
      <div className="mx-auto max-w-7xl space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Activity className="h-5 w-5 text-[#5b2a86]" />
              <h2 className="text-xl font-semibold text-slate-900">Email Accountability</h2>
              <Badge variant="outline" className="rounded-full">Management</Badge>
            </div>
            <p className="mt-1 text-sm text-slate-500">Track website enquiries, response ownership and staff email activity using existing records.</p>
          </div>
          <Button variant="outline" onClick={load} disabled={loading} className="rounded-xl">
            <RefreshCw className={`mr-2 h-4 w-4 ${loading ? 'animate-spin' : ''}`} />Refresh
          </Button>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          {[
            { label: 'Enquiries · 30 days', value: stats.received, icon: MailOpen },
            { label: 'Responded', value: stats.responded, icon: MailCheck },
            { label: 'Awaiting response', value: stats.pending, icon: Clock3 },
            { label: 'Pending over 24h', value: stats.overdue24h, icon: Clock3 },
            { label: 'Average response', value: stats.average === null ? '—' : hoursLabel(stats.average), icon: Activity },
            { label: 'Logged sends · 30 days', value: stats.outbound, icon: UserRound },
          ].map(item => {
            const Icon = item.icon;
            return <Card key={item.label} className="rounded-2xl border-slate-200 shadow-sm"><CardContent className="p-4">
              <div className="flex items-center justify-between gap-2"><span className="text-xs text-slate-500">{item.label}</span><Icon className="h-4 w-4 shrink-0 text-[#5b2a86]" /></div>
              <div className="mt-2 text-2xl font-bold text-slate-900">{item.value}</div>
            </CardContent></Card>;
          })}
        </div>

        {stats.overdue24h > 0 && <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <strong>{stats.overdue24h} enquir{stats.overdue24h === 1 ? 'y' : 'ies'}</strong> have remained unanswered for at least 24 hours. This is an age indicator, not a formally approved service-level deadline.
        </div>}

        <div className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(280px,.8fr)]">
          <Card className="min-w-0 rounded-2xl border-slate-200 shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">Website enquiry register</CardTitle>
              <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_160px]">
                <div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><Input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search name, email or subject" className="rounded-xl pl-9" /></div>
                <select value={status} onChange={event => setStatus(event.target.value as typeof status)} className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700">
                  <option value="all">All enquiries</option><option value="pending">Awaiting response</option><option value="responded">Responded</option>
                </select>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="max-h-[560px] overflow-auto">
                <table className="w-full min-w-[680px] text-sm">
                  <thead className="sticky top-0 bg-slate-50 text-left text-xs text-slate-500"><tr>
                    <th className="px-4 py-3 font-medium">Enquirer</th><th className="px-4 py-3 font-medium">Subject</th><th className="px-4 py-3 font-medium">Received</th><th className="px-4 py-3 font-medium">Handled by</th><th className="px-4 py-3 font-medium">Status</th><th className="px-4 py-3 font-medium">Response time</th>
                  </tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {loading && !enquiries.length ? <tr><td colSpan={6} className="px-4 py-12 text-center text-slate-400">Loading enquiry records…</td></tr>
                    : filtered.length === 0 ? <tr><td colSpan={6} className="px-4 py-12 text-center text-slate-400">No enquiries match these filters.</td></tr>
                    : filtered.map(item => {
                      const responseHours = item.responded_at && item.created_at ? Math.max(0, (new Date(item.responded_at).getTime() - new Date(item.created_at).getTime()) / 3600000) : null;
                      return <tr key={item.id} className="align-top hover:bg-slate-50">
                        <td className="max-w-[220px] px-4 py-3"><div className="truncate font-medium text-slate-800">{item.name}</div><div className="break-all text-xs text-slate-500">{item.email}</div></td>
                        <td className="max-w-[220px] px-4 py-3"><div className="break-words text-slate-700">{item.subject || '—'}</div></td>
                        <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">{item.created_at ? format(new Date(item.created_at), 'dd MMM yyyy, HH:mm') : '—'}</td>
                        <td className="px-4 py-3 text-xs text-slate-600">{item.responded_by ? displayName(profileById.get(item.responded_by)) : '—'}</td>
                        <td className="px-4 py-3"><Badge variant="outline" className={item.responded ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-amber-200 bg-amber-50 text-amber-800'}>{item.responded ? 'Responded' : 'Pending'}</Badge></td>
                        <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">{responseHours === null ? '—' : hoursLabel(responseHours)}</td>
                      </tr>;
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          <Card className="min-w-0 rounded-2xl border-slate-200 shadow-sm">
            <CardHeader><CardTitle className="text-sm">Staff activity summary</CardTitle><p className="text-xs text-slate-500">Enquiries handled and sent emails recorded in the last 30 days.</p></CardHeader>
            <CardContent className="space-y-3">
              {staffRows.length ? staffRows.map(staff => <div key={staff.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 p-3">
                <div className="min-w-0"><div className="truncate text-sm font-medium text-slate-800">{staff.name}</div><div className="mt-1 text-xs text-slate-500">{staff.handled} enquiries handled · {staff.sent} logged sends</div></div>
                <Badge variant="secondary">{staff.handled + staff.sent}</Badge>
              </div>) : <p className="py-8 text-center text-sm text-slate-400">No staff activity records available for this period.</p>}
              <p className="border-t border-slate-100 pt-3 text-xs leading-5 text-slate-400">Counts are based on recorded actions. Gmail messages not written to the Bridgefort email log are not included in staff send totals.</p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
