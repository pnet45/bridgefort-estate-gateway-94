import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/auth';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CalendarDays, Clock3, Compass, CreditCard, FileText, Headphones, Loader2, MapPin, Plane, RefreshCw, Sprout } from 'lucide-react';

type Journey = {
  id: string;
  service_type: string;
  status: string;
  priority: string;
  created_at: string;
  updated_at: string;
  outcome?: string | null;
  notes?: string | null;
};

const serviceLabels: Record<string, string> = {
  PROPERTY: 'Property purchase & allocation',
  INSPECTION: 'Property inspection',
  DOCUMENTATION: 'Property documentation',
  TRAVEL: 'Travel & tours',
  AGROVEST: 'Agrovest',
  TRAINING: 'Training',
  WEALTH_CONSULTATION: 'Wealth consultation',
  GENERAL_ENQUIRY: 'General enquiry',
};

const serviceIcon = (type: string) => {
  if (type === 'INSPECTION') return MapPin;
  if (type === 'DOCUMENTATION') return FileText;
  if (type === 'TRAVEL') return Plane;
  if (type === 'AGROVEST') return Sprout;
  if (type === 'TRAINING') return CalendarDays;
  if (type === 'GENERAL_ENQUIRY') return Headphones;
  return Compass;
};

const dateLabel = (value?: string | null) => {
  if (!value) return 'Not available';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Not available' : date.toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' });
};

const statusLabel = (status: string) => {
  const key = String(status || 'NEW').toUpperCase();
  const labels: Record<string, string> = {
    NEW: 'Request received',
    IN_PROGRESS: 'In progress',
    REVIEWING: 'Under review',
    QUOTATION: 'Preparing quotation',
    CUSTOMER_CONFIRMATION: 'Awaiting your confirmation',
    PAYMENT_PENDING: 'Payment pending',
    PROCESSING: 'Being processed',
    CONFIRMED: 'Confirmed',
    COMPLETED: 'Completed',
    APPROVED: 'Approved',
    CLOSED: 'Closed',
    CANCELLED: 'Cancelled',
    DECLINED: 'Declined',
    REJECTED: 'Not approved',
    EXPIRED: 'Expired',
  };
  return labels[key] || key.replace(/_/g, ' ').toLowerCase().replace(/^\\w/, (letter) => letter.toUpperCase());
};

const statusTone = (status: string) => {
  const value = status.toUpperCase();
  if (['COMPLETED', 'CONFIRMED', 'APPROVED', 'CLOSED'].includes(value)) return 'default' as const;
  if (['CANCELLED', 'DECLINED', 'REJECTED', 'EXPIRED'].includes(value)) return 'destructive' as const;
  return 'secondary' as const;
};

export default function ServiceJourneyTab({ onNavigate }: { onNavigate: (tab: string) => void }) {
  const { user } = useAuth();
  const [journeys, setJourneys] = useState<Journey[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const userId = user?.id;

  const load = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    setError('');
    const { data, error: queryError } = await supabase
      .from('service_journeys')
      .select('id,service_type,status,priority,created_at,updated_at,outcome,notes')
      .eq('customer_id', userId)
      .order('updated_at', { ascending: false })
      .limit(100);
    if (queryError) {
      setError('Your service journey could not be loaded right now. Please refresh to try again.');
      console.error('Client service journey load failed:', queryError.message);
    } else {
      setJourneys((data || []) as Journey[]);
    }
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    void load();
    const channel = supabase.channel(`client-service-journey-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'service_journeys', filter: `customer_id=eq.${userId}` }, () => { void load(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [load, userId]);

  return (
    <div className="client-service-journey min-w-0 space-y-5">
      <Card className="overflow-hidden rounded-3xl border border-border/70 bg-card/90 shadow-[8px_8px_22px_rgba(35,25,55,.10),inset_0_1px_0_rgba(255,255,255,.7)] backdrop-blur-xl dark:shadow-[8px_8px_22px_rgba(0,0,0,.28)]">
        <CardHeader className="border-b border-border/70 bg-muted/40">
          <CardTitle className="flex items-center gap-2"><Compass className="h-5 w-5 text-primary" /> Your Bridgefort Service Journey</CardTitle>
          <p className="text-sm text-muted-foreground">Follow your property, inspection, documentation and other service requests from one place. Updates reflect records currently linked to your customer account.</p>
        </CardHeader>
        <CardContent className="space-y-4 p-3 sm:p-5">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              { label: 'All requests', value: journeys.length },
              { label: 'In progress', value: journeys.filter(j => !['COMPLETED','CANCELLED','DECLINED','REJECTED','EXPIRED','CONFIRMED','CLOSED'].includes(j.status.toUpperCase())).length },
              { label: 'Completed', value: journeys.filter(j => ['COMPLETED','CONFIRMED'].includes(j.status.toUpperCase())).length },
              { label: 'Service areas', value: new Set(journeys.map(j => j.service_type)).size },
            ].map(item => <div key={item.label} className="rounded-2xl border border-border/70 bg-muted/30 p-3 shadow-inner"><p className="text-[11px] text-muted-foreground">{item.label}</p><p className="mt-1 text-xl font-bold tabular-nums">{item.value}</p></div>)}
          </div>
          {loading ? <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /> Loading your service journey…</div>
          : error ? <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm"><p>{error}</p><Button size="sm" variant="outline" className="mt-3" onClick={() => void load()}><RefreshCw className="mr-2 h-3.5 w-3.5" />Try again</Button></div>
          : journeys.length === 0 ? <div className="rounded-2xl border border-dashed border-border p-8 text-center"><Compass className="mx-auto h-9 w-9 text-muted-foreground" /><h3 className="mt-3 font-semibold">Your journey starts here</h3><p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">When a service request, inspection, property purchase or documentation workflow is linked to your account, its progress will appear here.</p><Button className="mt-4 bg-primary text-primary-foreground" onClick={() => onNavigate('properties')}>View My Properties</Button></div>
          : <div className="space-y-3">{journeys.map(journey => {
            const Icon = serviceIcon(journey.service_type);
            return <article key={journey.id} className="rounded-2xl border border-border/70 bg-card p-4 shadow-[4px_5px_14px_rgba(35,25,55,.07),inset_0_1px_0_rgba(255,255,255,.65)] dark:shadow-[4px_5px_14px_rgba(0,0,0,.2)]">
              <div className="flex min-w-0 flex-wrap items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-primary/15 bg-primary/10 text-primary"><Icon className="h-5 w-5" /></div>
                <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{serviceLabels[journey.service_type] || journey.service_type.replace(/_/g, ' ')}</h3><Badge variant={statusTone(journey.status)}>{statusLabel(journey.status)}</Badge></div><p className="mt-1 text-xs text-muted-foreground">Updated {dateLabel(journey.updated_at)}</p>{journey.outcome && <p className="mt-2 text-sm leading-5 text-foreground">{journey.outcome}</p>}{journey.notes && <details className="mt-2 rounded-lg border border-border/60 bg-muted/30 p-2"><summary className="cursor-pointer text-xs font-semibold text-primary">View service notes</summary><p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-muted-foreground">{journey.notes}</p></details>}</div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border/60 pt-3 text-[11px] text-muted-foreground"><span className="inline-flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5" /> Opened {dateLabel(journey.created_at)}</span><span className="inline-flex items-center gap-1"><Clock3 className="h-3.5 w-3.5" /> Last update {dateLabel(journey.updated_at)}</span></div>
            </article>;
          })}</div>}
        </CardContent>
      </Card>
      <Card className="rounded-3xl border border-border/70 bg-card/80 backdrop-blur-xl">
        <CardHeader><CardTitle className="text-base">Quick access to your services</CardTitle><p className="text-sm text-muted-foreground">Open the relevant area to review your latest information or continue a task.</p></CardHeader>
        <CardContent className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Button variant="outline" className="h-auto min-h-16 justify-start whitespace-normal p-3 text-left" onClick={() => onNavigate('properties')}><Compass className="mr-2 h-4 w-4 shrink-0" />My Properties</Button>
          <Button variant="outline" className="h-auto min-h-16 justify-start whitespace-normal p-3 text-left" onClick={() => onNavigate('inspections')}><MapPin className="mr-2 h-4 w-4 shrink-0" />Inspections</Button>
          <Button variant="outline" className="h-auto min-h-16 justify-start whitespace-normal p-3 text-left" onClick={() => onNavigate('documentation')}><FileText className="mr-2 h-4 w-4 shrink-0" />Documentation</Button>
          <Button variant="outline" className="h-auto min-h-16 justify-start whitespace-normal p-3 text-left" onClick={() => onNavigate('payments')}><CreditCard className="mr-2 h-4 w-4 shrink-0" />Payments</Button>
        </CardContent>
      </Card>
    </div>
  );
}
