import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { z } from 'zod';
import { motion } from 'framer-motion';
import { Send, CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { captureEvent, captureException } from '@/lib/posthog';

/* reCAPTCHA is temporarily disabled.
   Keep these imports so it can be enabled again later.
   import ReCaptcha from '@/components/ui/ReCaptcha';
   import type ReCAPTCHA from 'react-google-recaptcha';*/

const schema = z.object({
  name: z.string().trim().min(2, 'Please enter your full name').max(100),
  email: z.string().trim().email('Enter a valid email').max(255),
  phone: z.string().trim().min(7, 'Enter a valid phone number').max(20),
  departure: z.string().min(1, 'Select a departure date'),
  return: z.string().min(1, 'Select a return date'),
  travelers: z.coerce
    .number()
    .int()
    .min(1, 'At least 1 traveler')
    .max(50),
  package: z.string().min(1, 'Choose a package'),
  destination: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(1000).optional(),
});

interface Props {
  initialPackage?: string;
  initialDestination?: string;
}

interface Blackout {
  package: string;
  start_date: string;
  end_date: string;
  reason: string | null;
}

const formatDateForInput = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const getNextDate = (value: string) => {
  if (!value) return '';
  const [year, month, day] = value.split('-').map(Number);
  return formatDateForInput(new Date(year, month - 1, day + 1));
};

const TravelsBookingForm: React.FC<Props> = ({
  initialPackage = '',
  initialDestination = '',
}) => {
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const bmcReferralCode = useMemo(() => new URLSearchParams(location.search).get('bmc_ref')?.trim().toUpperCase() || '', [location.search]);

  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [blackouts, setBlackouts] = useState<Blackout[]>([]);
  const honeypotRef = useRef<HTMLInputElement>(null);

  // ============================================================
  // reCAPTCHA TEMPORARILY DISABLED
  // ============================================================
  // const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  // const captchaRef = useRef<ReCAPTCHA>(null);

  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    departure: '',
    return: '',
    travelers: '1',
    package: initialPackage,
    destination: initialDestination,
    notes: '',
  });

  // ============================================================
  // LOAD PACKAGE BLACKOUT DATES
  // ============================================================

  useEffect(() => {
    (async () => {
      const { data, error } = await supabase
        .from('travel_package_blackouts')
        .select('package,start_date,end_date,reason');

      if (!error && data) {
        setBlackouts(data as Blackout[]);
      }
    })();
  }, []);

  // ============================================================
  // UPDATE INITIAL PACKAGE / DESTINATION
  // ============================================================

  useEffect(() => {
    setForm((f) => ({
      ...f,
      package: initialPackage || f.package,
      destination: initialDestination || f.destination,
    }));
  }, [initialPackage, initialDestination]);

  // ============================================================
  // FORM FIELD HELPER
  // ============================================================

  const set = (k: string, v: string) => {
    setForm((f) => ({
      ...f,
      [k]: v,
    }));

    // Clear the field error once the user starts correcting it
    setErrors((current) => {
      if (!current[k]) return current;

      const updated = { ...current };
      delete updated[k];

      return updated;
    });
  };

  // ============================================================
  // PACKAGE AVAILABILITY / BLACKOUT CHECK
  // ============================================================

  const availabilityWarning = useMemo(() => {
    if (!form.package || !form.departure || !form.return) {
      return null;
    }

    // ISO date input values sort chronologically as YYYY-MM-DD strings.
    // Return dates must be strictly later than departure dates.
    if (form.return <= form.departure) return null;

    const conflict = blackouts.find((b) => {
      if (b.package !== form.package) return false;
      return form.departure <= b.end_date && form.return >= b.start_date;
    });

    if (!conflict) {
      return null;
    }

    return `The ${form.package} package isn't available between ${conflict.start_date} and ${conflict.end_date}${
      conflict.reason ? ` — ${conflict.reason}` : ''
    }.`;
  }, [
    form.package,
    form.departure,
    form.return,
    blackouts,
  ]);

  // ============================================================
  // FORM SUBMISSION
  // ============================================================

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // ----------------------------------------------------------
    // CLIENT-SIDE VALIDATION
    // ----------------------------------------------------------

    const result = schema.safeParse(form);

    if (!result.success) {
      const fieldErrors: Record<string, string> = {};

      result.error.issues.forEach((issue) => {
        if (issue.path[0]) {
          fieldErrors[issue.path[0] as string] = issue.message;
        }
      });

      setErrors(fieldErrors);

      toast({
        title: 'Please fix the highlighted fields',
        variant: 'destructive',
      });

      return;
    }

    // ----------------------------------------------------------
    // DATE VALIDATION
    // ----------------------------------------------------------

    if (result.data.return <= result.data.departure) {
      setErrors({
        return: 'Return date must be after departure',
      });

      toast({
        title: 'Invalid travel dates',
        description:
          'Your return date must be after your departure date.',
        variant: 'destructive',
      });

      return;
    }

    // ----------------------------------------------------------
    // PACKAGE BLACKOUT VALIDATION
    // ----------------------------------------------------------

    if (availabilityWarning) {
      toast({
        title: 'Selected dates unavailable',
        description: availabilityWarning,
        variant: 'destructive',
      });

      return;
    }

    // ==========================================================
    // reCAPTCHA TEMPORARILY DISABLED
    // ==========================================================
    //
    // The following check is intentionally disabled.
    //
    // if (!captchaToken) {
    //   toast({
    //     title: 'Please complete the CAPTCHA',
    //     variant: 'destructive',
    //   });
    //   return;
    // }

    setErrors({});
    setSubmitting(true);

    try {
      // --------------------------------------------------------
      // SUBMIT TO SUPABASE EDGE FUNCTION
      // --------------------------------------------------------

      const { data, error } = await supabase.functions.invoke(
        'submit-travel-booking',
        {
          body: {
            name: result.data.name,
            email: result.data.email,
            phone: result.data.phone,
            departure_date: result.data.departure,
            return_date: result.data.return,
            travelers: result.data.travelers,
            package: result.data.package,
            destination: result.data.destination || null,
            notes: result.data.notes || null,
            bmc_referral_code: bmcReferralCode || null,
            website: honeypotRef.current?.value ?? "",

            // ==================================================
            // reCAPTCHA TEMPORARILY DISABLED
            // ==================================================
            // captchaToken,
          },
        }
      );

      // --------------------------------------------------------
      // HANDLE EDGE FUNCTION ERROR
      // --------------------------------------------------------

      if (error) {
        const ctx: any = (error as any).context;

        let msg = error.message;

        try {
          const responseJson =
            ctx && typeof ctx.json === 'function'
              ? await ctx.json()
              : null;

          if (responseJson?.message) {
            msg = responseJson.message;
          } else if (responseJson?.error) {
            msg = responseJson.error;
          }
        } catch {
          // Ignore JSON parsing errors
        }

        throw new Error(msg);
      }

      // --------------------------------------------------------
      // HANDLE APPLICATION ERROR RETURNED BY EDGE FUNCTION
      // --------------------------------------------------------

      if (data?.error) {
        throw new Error(
          data.message || data.error
        );
      }

      // --------------------------------------------------------
      // SUCCESS
      // --------------------------------------------------------

      setSubmitted(true);
      captureEvent('travel_enquiry_submitted', {
        package: result.data.package,
        traveler_count: result.data.travelers,
        trip_length_days: Math.ceil((new Date(result.data.return).getTime() - new Date(result.data.departure).getTime()) / 86400000),
        has_destination: Boolean(result.data.destination),
      });

      toast({
        title: 'Enquiry received ✈️',
        description:
          "We've emailed you a confirmation. Redirecting to your booking status…",
      });

      // --------------------------------------------------------
      // CONFIRMATION TOKEN REDIRECT
      // --------------------------------------------------------

      if (data?.token) {
        setTimeout(() => {
          navigate(`/travels/booking/${data.token}`);
        }, 1200);
      }
    } catch (err: any) {
      captureException(err, { workflow: 'travel_enquiry' });
      // ========================================================
      // reCAPTCHA RESET TEMPORARILY DISABLED
      // ========================================================
      //
      // captchaRef.current?.reset();
      // setCaptchaToken(null);

      toast({
        title: 'Could not submit enquiry',
        description:
          err?.message ||
          'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setSubmitting(false);
    }
  };

  // ============================================================
  // TODAY'S DATE
  // ============================================================

  const today = formatDateForInput(new Date());

  // ============================================================
  // RENDER
  // ============================================================

  return (
    <section
      id="booking"
      className="section-padding bg-gradient-to-br from-muted/40 to-background"
    >
      <div className="container-custom max-w-4xl">

        {/* =====================================================
            HEADER
        ====================================================== */}

        <div className="text-center mb-10">
          <h2 className="font-display text-3xl md:text-4xl font-bold mb-3">
            Book or Enquire
          </h2>

          <p className="text-muted-foreground max-w-2xl mx-auto">
            Tell us about your trip — our consultants reply within 24 hours.
          </p>
        </div>

        {/* =====================================================
            FORM CARD
        ====================================================== */}

        <motion.div
          initial={{
            opacity: 0,
            y: 24,
          }}
          whileInView={{
            opacity: 1,
            y: 0,
          }}
          viewport={{
            once: true,
          }}
          transition={{
            duration: 0.5,
          }}
          className="bg-card border rounded-2xl shadow-xl p-4 sm:p-6 md:p-10"
        >

          {/* ===================================================
              SUCCESS MESSAGE
          ==================================================== */}

          {submitted ? (
            <div className="text-center py-10">

              <div className="w-16 h-16 mx-auto rounded-full bg-estate-blue/10 flex items-center justify-center mb-4">
                <CheckCircle2
                  className="text-estate-blue"
                  size={32}
                />
              </div>

              <h3 className="font-display text-2xl font-bold mb-2">
                Thank you, {form.name.split(' ')[0]}!
              </h3>

              <p className="text-muted-foreground mb-6">
                Your enquiry has been received. A Bridgefort travel consultant will contact you at{' '}
                <strong>{form.email}</strong>{' '}
                within 24 hours.
              </p>

              <Button
                variant="outline"
                onClick={() => {
                  setSubmitted(false);
                  setForm({
                    ...form,
                    notes: '',
                  });
                }}
              >
                Submit another enquiry
              </Button>
            </div>
          ) : (

            /* =================================================
               BOOKING FORM
            ================================================== */

            <form
              onSubmit={handleSubmit}
              className="grid grid-cols-1 md:grid-cols-2 gap-5"
            >
              <div
                aria-hidden="true"
                className="absolute -left-[10000px] top-auto h-px w-px overflow-hidden"
              >
                <Label htmlFor="travel-website">Leave this field empty</Label>
                <Input
                  ref={honeypotRef}
                  id="travel-website"
                  name="website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                />
              </div>

              {/* =================================================
                  FULL NAME
              ================================================== */}

              <div>
                <Label htmlFor="name">
                  Full name *
                </Label>

                <Input
                  id="name"
                  value={form.name}
                  onChange={(e) =>
                    set('name', e.target.value)
                  }
                  maxLength={100}
                  className="mt-1.5 h-11 text-base"
                  autoComplete="name"
                />

                {errors.name && (
                  <p className="text-xs text-destructive mt-1">
                    {errors.name}
                  </p>
                )}
              </div>

              {/* =================================================
                  EMAIL
              ================================================== */}

              <div>
                <Label htmlFor="email">
                  Email *
                </Label>

                <Input
                  id="email"
                  type="email"
                  value={form.email}
                  onChange={(e) =>
                    set('email', e.target.value)
                  }
                  maxLength={255}
                  className="mt-1.5 h-11 text-base"
                  autoComplete="email"
                />

                {errors.email && (
                  <p className="text-xs text-destructive mt-1">
                    {errors.email}
                  </p>
                )}
              </div>

              {/* =================================================
                  PHONE
              ================================================== */}

              <div>
                <Label htmlFor="phone">
                  Phone *
                </Label>

                <Input
                  id="phone"
                  type="tel"
                  value={form.phone}
                  onChange={(e) =>
                    set('phone', e.target.value)
                  }
                  maxLength={20}
                  placeholder="+234…"
                  className="mt-1.5 h-11"
                  autoComplete="tel"
                />

                {errors.phone && (
                  <p className="text-xs text-destructive mt-1">
                    {errors.phone}
                  </p>
                )}
              </div>

              {/* =================================================
                  DESTINATION
              ================================================== */}

              <div>
                <Label htmlFor="destination">
                  Preferred destination
                </Label>

                <Input
                  id="destination"
                  value={form.destination}
                  onChange={(e) =>
                    set(
                      'destination',
                      e.target.value
                    )
                  }
                  maxLength={120}
                  placeholder="e.g. Dubai"
                  className="mt-1.5 h-11"
                />
              </div>

              {/* =================================================
                  DEPARTURE DATE
              ================================================== */}

              <div>
                <Label htmlFor="departure">
                  Departure date *
                </Label>

                <Input
                  id="departure"
                  type="date"
                  min={today}
                  value={form.departure}
                  onChange={(e) =>
                    set(
                      'departure',
                      e.target.value
                    )
                  }
                  className="mt-1.5 h-11"
                />

                {errors.departure && (
                  <p className="text-xs text-destructive mt-1">
                    {errors.departure}
                  </p>
                )}
              </div>

              {/* =================================================
                  RETURN DATE
              ================================================== */}

              <div>
                <Label htmlFor="return">
                  Return date *
                </Label>

                <Input
                  id="return"
                  type="date"
                  min={form.departure ? getNextDate(form.departure) : today}
                  value={form.return}
                  onChange={(e) =>
                    set(
                      'return',
                      e.target.value
                    )
                  }
                  className="mt-1.5 h-11"
                />

                {errors.return && (
                  <p className="text-xs text-destructive mt-1">
                    {errors.return}
                  </p>
                )}
              </div>

              {/* =================================================
                  NUMBER OF TRAVELERS
              ================================================== */}

              <div>
                <Label htmlFor="travelers">
                  Number of travelers *
                </Label>

                <Input
                  id="travelers"
                  type="number"
                  min={1}
                  max={50}
                  value={form.travelers}
                  onChange={(e) =>
                    set(
                      'travelers',
                      e.target.value
                    )
                  }
                  className="mt-1.5 h-11"
                />

                {errors.travelers && (
                  <p className="text-xs text-destructive mt-1">
                    {errors.travelers}
                  </p>
                )}
              </div>

              {/* =================================================
                  PACKAGE
              ================================================== */}

              <div>
                <Label>
                  Preferred package *
                </Label>

                <Select
                  value={form.package}
                  onValueChange={(v) =>
                    set('package', v)
                  }
                >
                  <SelectTrigger className="mt-1.5 h-11">
                    <SelectValue placeholder="Select a package" />
                  </SelectTrigger>

                  <SelectContent>
                    <SelectItem value="Explorer">
                      Explorer
                    </SelectItem>

                    <SelectItem value="Premium">
                      Premium
                    </SelectItem>

                    <SelectItem value="Luxury">
                      Luxury
                    </SelectItem>

                    <SelectItem value="Custom">
                      Custom / Bespoke
                    </SelectItem>

                    <SelectItem value="Visa Only">
                      Visa assistance only
                    </SelectItem>

                    <SelectItem value="Flight Only">
                      Flight booking only
                    </SelectItem>
                  </SelectContent>
                </Select>

                {errors.package && (
                  <p className="text-xs text-destructive mt-1">
                    {errors.package}
                  </p>
                )}
              </div>

              {/* =================================================
                  AVAILABILITY WARNING
              ================================================== */}

              {availabilityWarning && (
                <div className="md:col-span-2 flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">

                  <AlertTriangle
                    className="shrink-0 mt-0.5"
                    size={18}
                  />

                  <span>
                    {availabilityWarning}{' '}
                    Please pick different dates or choose another package.
                  </span>
                </div>
              )}

              {/* =================================================
                  ADDITIONAL NOTES
              ================================================== */}

              <div className="md:col-span-2">
                <Label htmlFor="notes">
                  Additional notes
                </Label>

                <Textarea
                  id="notes"
                  value={form.notes}
                  onChange={(e) =>
                    set(
                      'notes',
                      e.target.value
                    )
                  }
                  maxLength={1000}
                  rows={4}
                  placeholder="Special requirements, preferred airline, hotel preferences…"
                  className="mt-1.5"
                />
              </div>

              {/* =================================================
                  CAPTCHA - TEMPORARILY DISABLED
              ================================================== */}

              {/*
              <div className="md:col-span-2">
                <ReCaptcha
                  ref={captchaRef}
                  onChange={setCaptchaToken}
                  onExpired={() =>
                    setCaptchaToken(null)
                  }
                  onError={() =>
                    setCaptchaToken(null)
                  }
                />
              </div>
              */}

              {/* =================================================
                  SUBMIT BUTTON
              ================================================== */}

              <div className="md:col-span-2 flex flex-col sm:flex-row sm:justify-end gap-3 pt-3 border-t">

                <Button
                  type="submit"
                  variant="cta"
                  size="lg"
                  className="gap-2 w-full sm:w-auto min-h-11"
                  disabled={
                    submitting ||
                    !!availabilityWarning
                  }
                >
                  {submitting ? (
                    <>
                      <Loader2
                        className="animate-spin"
                        size={18}
                      />
                      Submitting…
                    </>
                  ) : (
                    <>
                      <Send size={18} />
                      Submit Enquiry
                    </>
                  )}
                </Button>

              </div>

            </form>
          )}
        </motion.div>
      </div>
    </section>
  );
};

export default TravelsBookingForm;