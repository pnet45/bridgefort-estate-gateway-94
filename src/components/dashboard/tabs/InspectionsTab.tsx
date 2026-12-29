import React from 'react';
import { Badge } from '@/components/ui/badge';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import InspectionBookingForm from '../InspectionBookingForm';
import { CalendarDays, Clock3, MapPin } from 'lucide-react';

const statusLabel = (status: string) => {
  const key = String(status || 'pending').toLowerCase();
  const labels: Record<string, string> = {
    pending: 'Received — awaiting confirmation',
    confirmed: 'Confirmed',
    completed: 'Completed',
    cancelled: 'Cancelled',
    declined: 'Not approved',
  };
  return labels[key] || key.replace(/_/g, ' ');
};

const InspectionsTab: React.FC<{ inspections: any[]; fetchUserData: () => void }> = ({ inspections, fetchUserData }) => (
  <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-6">
    <InspectionBookingForm onBookingCreated={fetchUserData} />
    <Card className="min-w-0 overflow-hidden rounded-3xl border border-border/70 bg-card/90 shadow-sm">
      <CardHeader className="border-b border-border/60">
        <CardTitle className="flex items-center gap-2"><CalendarDays className="h-5 w-5 text-primary"/> My Inspection Bookings</CardTitle>
        <p className="text-sm text-muted-foreground">Your request is not confirmed until Bridgefort contacts you with confirmation.</p>
      </CardHeader>
      <CardContent className="space-y-3 p-3 sm:p-5">
        {inspections.length === 0 ? <div className="rounded-xl border border-dashed border-border px-4 py-8 text-center"><MapPin className="mx-auto h-8 w-8 text-muted-foreground"/><p className="mt-2 font-semibold">No inspection bookings yet</p><p className="mt-1 text-sm text-muted-foreground">Use the form to request a visit to one of our estates.</p></div> :
          inspections.map((inspection: any) => <article key={inspection.id} className="rounded-2xl border border-border/70 bg-muted/25 p-3 sm:p-4">
            <div className="flex min-w-0 flex-wrap items-start justify-between gap-2"><h3 className="min-w-0 break-words font-semibold">{inspection.estate_name || 'Property inspection'}</h3><Badge variant={inspection.status === 'confirmed' ? 'default' : inspection.status === 'cancelled' || inspection.status === 'declined' ? 'destructive' : 'secondary'}>{statusLabel(inspection.status)}</Badge></div>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted-foreground"><span className="inline-flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5"/>{inspection.inspection_date ? new Date(inspection.inspection_date + 'T00:00:00').toLocaleDateString('en-NG', { dateStyle: 'medium' }) : 'Date pending'}</span><span className="inline-flex items-center gap-1"><Clock3 className="h-3.5 w-3.5"/>{inspection.inspection_time || 'Time pending'}</span></div>
            {inspection.message && <p className="mt-3 whitespace-pre-wrap break-words border-t border-border/60 pt-3 text-sm text-muted-foreground">{inspection.message}</p>}
          </article>)}
      </CardContent>
    </Card>
  </div>
);
export default InspectionsTab;
