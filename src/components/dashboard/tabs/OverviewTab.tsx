
import React from 'react';
import SavedCartItems from '../SavedCartItems';
import ProfileCompletionDashboard from '../ProfileCompletionDashboard';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Calendar } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

interface OverviewTabProps {
  inspections: any[];
  fetchUserData: () => void;
}

const OverviewTab: React.FC<OverviewTabProps> = ({ inspections }) => (
  <div className="min-w-0 space-y-4 sm:space-y-6">
    <div className="grid min-w-0 grid-cols-1 gap-3 sm:gap-4 lg:grid-cols-3 lg:gap-5">
      <div className="min-w-0 lg:col-span-1">
        <ProfileCompletionDashboard />
      </div>
      <div className="min-w-0 lg:col-span-2">
        <SavedCartItems />
      </div>
    </div>
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Calendar size={20} />
          Recent Activity
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-3">
          {inspections.slice(0, 3).map((inspection: any) => (
            <div key={inspection.id} className="flex min-w-0 flex-col gap-2 rounded-2xl border border-border/70 bg-muted/35 p-3 shadow-[inset_2px_2px_5px_rgba(35,25,55,0.04),3px_3px_9px_rgba(35,25,55,0.05)] sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-medium text-sm">{inspection.estate_name}</p>
                <p className="text-xs text-gray-600">
                  {new Date(inspection.inspection_date).toLocaleDateString()}
                </p>
              </div>
              <Badge variant={inspection.status === 'confirmed' ? 'default' : 'secondary'}>
                {inspection.status}
              </Badge>
            </div>
          ))}
          {inspections.length === 0 && (
            <p className="rounded-xl border border-dashed border-border/70 py-6 text-center text-sm text-muted-foreground">No recent activity</p>
          )}
        </div>
      </CardContent>
    </Card>
  </div>
);

export default OverviewTab;
