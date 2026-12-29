import React from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { CreditCard, ShoppingBag } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

const ORDER_STATUS_LABELS: Record<string, string> = {
  pending: 'Pending payment',
  awaiting_approval: 'Awaiting Bridgefort verification',
  paid: 'Approved & paid',
  completed: 'Completed',
  rejected: 'Payment rejected',
  cancelled: 'Cancelled',
};

const orderStatusClass = (status: string) =>
  status === 'rejected' || status === 'cancelled'
    ? 'bg-destructive/15 text-destructive border-destructive/30'
    : status === 'paid' || status === 'completed'
      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30'
      : 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30';

const OrdersTab: React.FC<{ orders: any[] }> = ({ orders }) => (
  <Card className="overflow-hidden rounded-3xl border border-border/70 bg-card/90 shadow-sm">
    <CardHeader className="border-b border-border/60">
      <CardTitle className="flex items-center gap-2"><ShoppingBag size={20} className="text-primary"/> My Orders</CardTitle>
      <p className="text-sm text-muted-foreground">Review your property orders, payment status and order dates.</p>
    </CardHeader>
    <CardContent className="space-y-3 p-3 sm:p-5">
      {orders.length === 0 ? <div className="rounded-xl border border-dashed border-border px-4 py-8 text-center"><CreditCard className="mx-auto h-8 w-8 text-muted-foreground"/><p className="mt-2 font-semibold">No orders found</p><p className="mt-1 text-sm text-muted-foreground">Your orders will appear here after you complete a purchase.</p></div> :
        orders.map((order: any) => {
          const status = String(order.payment_status || 'pending').toLowerCase();
          const amount = Number(order.total_amount || 0);
          return <article key={order.id} className="rounded-2xl border border-border/70 bg-muted/25 p-3 sm:p-4">
            <div className="flex min-w-0 flex-wrap items-start justify-between gap-2"><div className="min-w-0"><p className="font-semibold">Order #{String(order.id || '').slice(0, 8)}</p><p className="mt-1 text-xs text-muted-foreground">{order.created_at ? new Date(order.created_at).toLocaleDateString('en-NG', { dateStyle: 'medium' }) : 'Date unavailable'}</p></div><Badge variant="outline" className={orderStatusClass(status)}>{ORDER_STATUS_LABELS[status] || status.replace(/_/g, ' ')}</Badge></div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3"><span className="text-xs text-muted-foreground">Order total</span><span className="text-lg font-bold tabular-nums">₦{amount.toLocaleString('en-NG', { maximumFractionDigits: 0 })}</span></div>
          </article>;
        })}
    </CardContent>
  </Card>
);
export default OrdersTab;
