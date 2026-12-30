
import React from 'react';
import { ScrollArea } from '@/components/ui/scroll-area';

interface OrderSummaryProps {
  cart: { plot: any; quantity: number }[];
  getTotalAmount: () => number;
}

const OrderSummary: React.FC<OrderSummaryProps> = ({ cart, getTotalAmount }) => (
  <div className="w-full md:w-1/3 bg-muted/40 md:border-r border-border p-4">
    <h3 className="font-semibold mb-4 text-estate-blue">Order Summary</h3>
    <ScrollArea className="max-h-64 md:h-[calc(100vh-200px)] md:max-h-none">
      <div className="space-y-3">
        {cart.map((item) => (
          <div key={item.plot.id} className="bg-card border border-border p-3 rounded-lg shadow-sm break-words">
            <div className="text-sm font-medium text-estate-blue whitespace-normal break-words">{item.plot.propertyName}</div>
            <div className="text-xs text-muted-foreground">Quantity: {item.quantity} {item.plot.unit || (item.plot.propertyName?.toLowerCase().includes("aquaculture") ? "pond" : item.plot.propertyName?.toLowerCase().includes("livestock") ? "pair" : "plot")}{item.quantity === 1 ? "" : "s"}</div>
            <div className="text-sm font-semibold">₦{(item.plot.pricePerPlot * item.quantity).toLocaleString()}</div>
          </div>
        ))}
      </div>
      <div className="border-t pt-4 mt-4 bg-card border border-border p-3 rounded-lg shadow-sm">
        <div className="flex flex-wrap justify-between gap-1 font-bold text-lg text-estate-blue">
          <span>Total:</span>
          <span>₦{getTotalAmount().toLocaleString()}</span>
        </div>
      </div>
    </ScrollArea>
  </div>
);

export default OrderSummary;
