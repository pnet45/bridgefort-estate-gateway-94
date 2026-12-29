import React, { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Calendar, Clock } from 'lucide-react';
import { useAuth } from '@/contexts/auth';
import { supabase } from '@/integrations/supabase/client';
import { toast } from '@/hooks/use-toast';
import EstateSelect from "./input/EstateSelect";
import DateInput from "./input/DateInput";
import TimeInput from "./input/TimeInput";
import MessageTextarea from "./input/MessageTextarea";
import { captureEvent, captureException } from '@/lib/posthog';

interface InspectionBookingFormProps {
  onBookingCreated?: () => void;
  /** Prefills the estate dropdown - e.g. when opened from that estate's own detail page. */
  initialEstateName?: string;
}

const InspectionBookingForm = ({ onBookingCreated, initialEstateName }: InspectionBookingFormProps) => {
  const { user } = useAuth();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [estates, setEstates] = useState<any[]>([]);
  const [estatesError, setEstatesError] = useState('');
  const [loadingEstates, setLoadingEstates] = useState(true);
  const [formData, setFormData] = useState({
    estate_name: initialEstateName || '',
    inspection_date: '',
    inspection_time: '',
    message: ''
  });

  useEffect(() => {
    fetchEstates();
  }, []);

  useEffect(() => {
    if (initialEstateName) {
      setFormData(prev => ({ ...prev, estate_name: initialEstateName }));
    }
  }, [initialEstateName]);

  const fetchEstates = async () => {
    setLoadingEstates(true);
    setEstatesError('');
    try {
      const { data, error } = await supabase
        .from('estate')
        .select('name')
        .order('name');

      if (error) throw error;
      setEstates(data || []);
      if (!data?.length) setEstatesError('No estates are currently available for inspection booking. Please contact Client Service.');
    } catch (error) {
      console.error('Error fetching estates:', error);
      setEstatesError('The estate list could not be loaded. Refresh it before booking your inspection.');
    } finally {
      setLoadingEstates(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!user) {
      toast({
        title: "Authentication required",
        description: "Please log in to book an inspection",
        variant: "destructive"
      });
      return;
    }

    if (!formData.estate_name || !formData.inspection_date || !formData.inspection_time) {
      toast({ title: "Missing information", description: "Please fill in all required fields", variant: "destructive" });
      return;
    }
    const selectedDate = new Date(formData.inspection_date + "T00:00:00");
    const earliestDate = new Date();
    earliestDate.setHours(0, 0, 0, 0);
    earliestDate.setDate(earliestDate.getDate() + 1);
    if (Number.isNaN(selectedDate.getTime()) || selectedDate < earliestDate) {
      toast({ title: "Choose a future date", description: "Inspection bookings must be scheduled from tomorrow onward.", variant: "destructive" });
      return;
    }

    setIsSubmitting(true);

    try {
      const { data: booking, error } = await supabase
        .from('inspection_bookings')
        .insert({
          user_id: user.id,
          email: user.email, // Include the client's email!
          estate_name: formData.estate_name,
          inspection_date: formData.inspection_date,
          inspection_time: formData.inspection_time,
          message: formData.message,
          status: 'pending'
        })
        .select('id')
        .single();

      if (error) {
        throw error;
      }

      const { data: emailResult, error: emailError } = await supabase.functions.invoke(
        'send-inspection-booking-email',
        { body: { bookingId: booking?.id ?? null } },
      );

      if (emailError) {
        console.warn('Inspection booking email could not be sent:', emailError);
      } else if (emailResult?.emailStatus === 'send_failed') {
        console.warn('Inspection booking email provider rejected the message.');
      }

      captureEvent('inspection_booked', {
        estate_name: formData.estate_name,
        days_until_inspection: Math.ceil((new Date(formData.inspection_date).getTime() - Date.now()) / 86400000),
        has_message: Boolean(formData.message),
      });

      toast({
        title: "Inspection booked successfully",
        description: "We'll contact you to confirm your inspection appointment"
      });

      // Reset form
      setFormData({
        estate_name: '',
        inspection_date: '',
        inspection_time: '',
        message: ''
      });

      // Call the callback to refresh the bookings list
      if (onBookingCreated) {
        onBookingCreated();
      }

    } catch (error) {
      captureException(error, { workflow: 'inspection_booking' });
      console.error('Error booking inspection:', error);
      toast({
        title: "Booking failed",
        description: "There was an error booking your inspection. Please try again.",
        variant: "destructive"
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleInputChange = (field: string, value: string) => {
    setFormData(prev => ({
      ...prev,
      [field]: value
    }));
  };

  // Get tomorrow's date as minimum date
  const tomorrow = new Date();
  tomorrow.setHours(0, 0, 0, 0);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const minDate = [tomorrow.getFullYear(), String(tomorrow.getMonth() + 1).padStart(2, '0'), String(tomorrow.getDate()).padStart(2, '0')].join('-');

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Calendar className="h-5 w-5" />
          Book Property Inspection
        </CardTitle>
        <CardDescription>
          Schedule a visit to view one of our properties
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          {estatesError && <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100"><span>{estatesError}</span><Button type="button" variant="outline" size="sm" onClick={() => void fetchEstates()}>Refresh estates</Button></div>}
          <EstateSelect
            estates={estates}
            value={formData.estate_name}
            onChange={(value) => handleInputChange("estate_name", value)}
          />
          <DateInput
            min={minDate}
            value={formData.inspection_date}
            onChange={(value) => handleInputChange("inspection_date", value)}
          />
          <TimeInput
            value={formData.inspection_time}
            onChange={(value) => handleInputChange("inspection_time", value)}
          />
          <MessageTextarea
            value={formData.message}
            onChange={(value) => handleInputChange("message", value)}
          />
          <Button 
            type="submit"
            className="w-full bg-estate-blue hover:bg-estate-darkBlue"
            disabled={isSubmitting || loadingEstates || Boolean(estatesError) || estates.length === 0}
          >
            {isSubmitting ? 'Booking...' : loadingEstates ? 'Loading estates…' : 'Book Inspection'}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
};

export default InspectionBookingForm;
