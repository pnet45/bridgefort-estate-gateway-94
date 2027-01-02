import React from 'react';
import SavedCartItems from '../SavedCartItems';
import ProfileCompletionDashboard from '../ProfileCompletionDashboard';
import ClientAnnouncements from './ClientAnnouncements';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ArrowRight, Building2, CalendarDays, ClipboardList, FileText, Mail, Sprout, Wallet } from 'lucide-react';

interface OverviewTabProps {
  inspections: any[];
  orders: any[];
  loading: boolean;
  onNavigate: (tab: string) => void;
}

const quickLinks = [
  { title: 'My properties', description: 'View purchases and plot allocations', tab: 'properties', icon: Building2 },
  { title: 'Service journey', description: 'Follow progress and recent updates', tab: 'service-journey', icon: ClipboardList },
  { title: 'Documents', description: 'Check document prices and delivery', tab: 'documentation', icon: FileText },
  { title: 'Payments', description: 'Review development fees and payments', tab: 'payments', icon: Wallet },
  { title: 'Inspections', description: 'View or request a property inspection', tab: 'inspections', icon: CalendarDays },
  { title: 'Agrovest', description: 'Track your Agrovest services', tab: 'agrovest', icon: Sprout },
  { title: 'Email preferences', description: 'Choose which marketing emails and newsletters you receive', tab: 'email-preferences', icon: Mail },
];

const OverviewTab: React.FC<OverviewTabProps> = ({ inspections, orders, loading, onNavigate }) => {
  const recentInspections = inspections.slice(0, 3);
  const recentOrders = orders.slice(0, 3);

  return (
    <div className="min-w-0 space-y-4 sm:space-y-6">
      <section className="relative overflow-hidden rounded-3xl border border-violet-200/70 bg-gradient-to-br from-violet-950 via-violet-900 to-slate-950 px-4 py-5 text-white shadow-[0_12px_30px_rgba(40,20,75,0.18)] sm:px-6 sm:py-7">
        <div className="pointer-events-none absolute -right-10 -top-16 h-48 w-48 rounded-full border border-white/10" aria-hidden="true" />
        <div className="pointer-events-none absolute -bottom-24 right-20 h-48 w-48 rounded-full border border-amber-300/20" aria-hidden="true" />
        <div className="relative max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-violet-200">Bridgefort Client Workspace</p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">Welcome to your dashboard</h1>
          <p className="mt-2 max-w-xl text-sm leading-6 text-violet-100 sm:text-base">Your properties, service requests, documents and payments — organised in one place.</p>
          <button type="button" onClick={() => onNavigate('service-journey')} className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-violet-950 shadow-sm transition hover:bg-violet-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:ring-offset-2 focus-visible:ring-offset-violet-950">
            View service progress <ArrowRight size={16} aria-hidden="true" />
          </button>
        </div>
      </section>

      <div className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
        <Card className="min-w-0 rounded-2xl border-border/70 shadow-sm">
          <CardContent className="p-3 sm:p-4">
            <div className="flex items-center gap-2 text-muted-foreground"><Building2 size={17} /><span className="text-xs font-medium sm:text-sm">Orders</span></div>
            <p className="mt-2 text-2xl font-bold tabular-nums">{loading ? '—' : orders.length}</p>
            <p className="mt-1 text-xs text-muted-foreground">Your recorded purchases</p>
          </CardContent>
        </Card>
        <Card className="min-w-0 rounded-2xl border-border/70 shadow-sm">
          <CardContent className="p-3 sm:p-4">
            <div className="flex items-center gap-2 text-muted-foreground"><CalendarDays size={17} /><span className="text-xs font-medium sm:text-sm">Inspections</span></div>
            <p className="mt-2 text-2xl font-bold tabular-nums">{loading ? '—' : inspections.length}</p>
            <p className="mt-1 text-xs text-muted-foreground">Your inspection requests</p>
          </CardContent>
        </Card>
        <Card className="col-span-2 min-w-0 rounded-2xl border-border/70 shadow-sm sm:col-span-1">
          <CardContent className="p-3 sm:p-4">
            <div className="flex items-center gap-2 text-muted-foreground"><ClipboardList size={17} /><span className="text-xs font-medium sm:text-sm">Account support</span></div>
            <p className="mt-2 text-sm font-semibold">We're here to help</p>
            <p className="mt-1 text-xs text-muted-foreground">Get help with your Bridgefort services.</p>
          </CardContent>
        </Card>
      </div>

      <section aria-labelledby="client-quick-actions" className="space-y-3">
        <div>
          <h2 id="client-quick-actions" className="text-lg font-bold tracking-tight sm:text-xl">What would you like to do?</h2>
          <p className="mt-1 text-sm text-muted-foreground">Go directly to the service you need.</p>
        </div>
        <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {quickLinks.map(({ title, description, tab, icon: Icon }) => (
            <button key={tab} type="button" onClick={() => onNavigate(tab)} className="group flex min-w-0 min-h-[5.25rem] items-center gap-3 rounded-2xl border border-border/70 bg-card p-3 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-violet-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 sm:p-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200"><Icon size={20} aria-hidden="true" /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{title}</span>
                <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">{description}</span>
              </span>
              <ArrowRight size={16} className="shrink-0 text-muted-foreground transition group-hover:translate-x-0.5" aria-hidden="true" />
            </button>
          ))}
        </div>
      </section>

      <ClientAnnouncements />
      <div className="grid min-w-0 grid-cols-1 gap-3 sm:gap-4 lg:grid-cols-3 lg:gap-5">
        <div className="min-w-0 lg:col-span-1"><ProfileCompletionDashboard /></div>
        <div className="min-w-0 lg:col-span-2"><SavedCartItems /></div>
      </div>

      <Card className="min-w-0 overflow-hidden rounded-3xl border border-border/70 bg-card/90 shadow-sm">
        <CardHeader className="border-b border-border/60">
          <CardTitle className="flex items-center gap-2 text-base sm:text-lg"><CalendarDays size={19} /> Recent Activity</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 p-3 sm:p-5">
          {recentInspections.length === 0 && recentOrders.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border/70 px-3 py-7 text-center text-sm text-muted-foreground">{loading ? 'Loading your activity…' : 'Your recent orders and inspection requests will appear here.'}</p>
          ) : (
            <div className="space-y-2.5">
              {recentOrders.map((order: any) => (
                <div key={order.id} className="flex min-w-0 flex-col gap-2 rounded-xl border border-border/70 bg-muted/30 p-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0"><p className="text-sm font-semibold">Order update</p><p className="mt-0.5 text-xs text-muted-foreground">{order.created_at ? new Date(order.created_at).toLocaleDateString() : 'Date unavailable'}</p></div>
                  <Badge variant="secondary">{String(order.payment_status || 'Recorded').replace(/_/g, ' ')}</Badge>
                </div>
              ))}
              {recentInspections.map((inspection: any) => (
                <div key={inspection.id} className="flex min-w-0 flex-col gap-2 rounded-xl border border-border/70 bg-muted/30 p-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0"><p className="break-words text-sm font-semibold">{inspection.estate_name || 'Property inspection'}</p><p className="mt-0.5 text-xs text-muted-foreground">{inspection.inspection_date ? new Date(inspection.inspection_date).toLocaleDateString() : 'Date unavailable'}</p></div>
                  <Badge variant={String(inspection.status).toLowerCase() === 'confirmed' ? 'default' : 'secondary'}>{String(inspection.status || 'Received').replace(/_/g, ' ')}</Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default OverviewTab;
