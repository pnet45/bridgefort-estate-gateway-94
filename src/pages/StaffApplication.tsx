import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import Navbar from '@/components/Navbar';
import { PropertyProvider } from '@/contexts/property';
import Footer from '@/components/Footer';
import WhatsAppChat from '@/components/WhatsAppChat';
import { Button } from '@/components/ui/button';
import { toast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { ArrowLeft, CheckCircle2, FileText, Loader2, Plus, Trash2 } from 'lucide-react';

type Education = { institution: string; qualification: string; course: string; year: string };
type Work = { employer: string; position: string; start_date: string; end_date: string; duties: string };
type Referee = { name: string; relationship: string; organization: string; phone: string; email: string };
const emptyEducation: Education = { institution: '', qualification: '', course: '', year: '' };
const emptyWork: Work = { employer: '', position: '', start_date: '', end_date: '', duties: '' };
const emptyReferee: Referee = { name: '', relationship: '', organization: '', phone: '', email: '' };
const fieldClass = 'w-full min-w-0 rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary';
const labelClass = 'mb-1.5 block text-sm font-medium text-foreground';

const StaffApplication = () => {
  const [education, setEducation] = useState<Education[]>([{ ...emptyEducation }]);
  const [workHistory, setWorkHistory] = useState<Work[]>([{ ...emptyWork }]);
  const [referees, setReferees] = useState<Referee[]>([{ ...emptyReferee }, { ...emptyReferee }]);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [applicationReference, setApplicationReference] = useState('');

  const updateEducation = (index: number, field: keyof Education, value: string) =>
    setEducation((current) => current.map((item, i) => i === index ? { ...item, [field]: value } : item));
  const updateWork = (index: number, field: keyof Work, value: string) =>
    setWorkHistory((current) => current.map((item, i) => i === index ? { ...item, [field]: value } : item));
  const updateReferee = (index: number, field: keyof Referee, value: string) =>
    setReferees((current) => current.map((item, i) => i === index ? { ...item, [field]: value } : item));

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const formData = new FormData(formElement);
    formData.set('education', JSON.stringify(education));
    formData.set('work_history', JSON.stringify(workHistory));
    formData.set('referees', JSON.stringify(referees));
    formData.set('interview_readiness', JSON.stringify({
      available_for_interview: formData.get('available_for_interview') === 'yes',
      preferred_interview_mode: formData.get('preferred_interview_mode') || '',
      preferred_interview_time: formData.get('preferred_interview_time') || '',
    }));
    setSubmitting(true);
    const { data, error } = await supabase.functions.invoke('submit-staff-application', { body: formData });
    setSubmitting(false);
    if (error || !data?.success) {
      toast({ title: 'Application not submitted', description: data?.error || error?.message || 'Please review the form and try again.', variant: 'destructive' });
      return;
    }
    setApplicationReference(String(data.application_id || '').slice(0, 8).toUpperCase());
    setSubmitted(true);
    toast({
      title: 'Staff application received',
      description: data.acknowledgement_queued ? 'Your acknowledgement email has been queued.' : 'Your application is saved. The acknowledgement email is awaiting processing.',
    });
    formElement.reset();
    setEducation([{ ...emptyEducation }]);
    setWorkHistory([{ ...emptyWork }]);
    setReferees([{ ...emptyReferee }, { ...emptyReferee }]);
  };

  return (
    <PropertyProvider>
    <div className="flex min-h-screen flex-col bg-muted/20">
      <Navbar />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-12 pt-28 sm:px-6 lg:pt-36">
        <Link to="/career" className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline"><ArrowLeft className="h-4 w-4" /> Back to Careers</Link>
        <div className="mb-7 max-w-3xl">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Human Resources · Bridgefort Group</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">Group Applicant Information Form</h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground sm:text-base">Complete the information accurately. Your application and supporting documents are private and will be reviewed by authorised Bridgefort Human Resources personnel.</p>
        </div>

        {submitted && <div className="mb-6 flex items-start gap-3 rounded-xl border border-emerald-600/30 bg-emerald-600/10 p-4 text-foreground">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
          <div><p className="font-semibold">Your application has been received.</p><p className="mt-1 text-sm text-muted-foreground">Reference: {applicationReference}. It is pending Global Admin review. Please keep this reference for your records.</p></div>
        </div>}

        <form onSubmit={handleSubmit} className="space-y-6">
          <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
          <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-6">
            <div className="mb-4"><h2 className="text-lg font-semibold text-foreground">1. Position and employment preference</h2><p className="text-sm text-muted-foreground">Tell us the role and work arrangement you are applying for.</p></div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label><span className={labelClass}>Position applied for *</span><input name="position_applied" required maxLength={150} className={fieldClass} placeholder="e.g. Accountant, Sales Executive" /></label>
              <label><span className={labelClass}>Employment preference *</span><select name="employment_preference" required className={fieldClass}><option value="">Select preference</option><option value="full_time">Full-time</option><option value="part_time">Part-time</option><option value="contract">Contract</option><option value="internship">Internship</option></select></label>
              <label><span className={labelClass}>Available start date</span><input name="availability_date" type="date" className={fieldClass} /></label>
              <label><span className={labelClass}>Currently employed?</span><select name="currently_employed" className={fieldClass}><option value="">Select</option><option value="yes">Yes</option><option value="no">No</option></select></label>
              <label className="sm:col-span-2"><span className={labelClass}>Notice period / availability details</span><input name="notice_period" maxLength={150} className={fieldClass} placeholder="e.g. Immediate, two weeks, one month" /></label>
            </div>
          </section>

          <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-6">
            <div className="mb-4"><h2 className="text-lg font-semibold text-foreground">2. Personal information</h2></div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <label><span className={labelClass}>First name *</span><input name="first_name" required maxLength={80} className={fieldClass} /></label>
              <label><span className={labelClass}>Middle name</span><input name="middle_name" maxLength={80} className={fieldClass} /></label>
              <label><span className={labelClass}>Surname *</span><input name="last_name" required maxLength={80} className={fieldClass} /></label>
              <label><span className={labelClass}>Email address *</span><input name="email" type="email" required maxLength={254} className={fieldClass} /></label>
              <label><span className={labelClass}>Phone number *</span><input name="phone" type="tel" required maxLength={30} className={fieldClass} /></label>
              <label><span className={labelClass}>Date of birth</span><input name="date_of_birth" type="date" className={fieldClass} /></label>
              <label><span className={labelClass}>Gender</span><select name="gender" className={fieldClass}><option value="">Select</option><option>Female</option><option>Male</option><option>Prefer not to say</option></select></label>
              <label><span className={labelClass}>Nationality</span><input name="nationality" maxLength={80} className={fieldClass} /></label>
              <label><span className={labelClass}>Marital status</span><select name="marital_status" className={fieldClass}><option value="">Select</option><option>Single</option><option>Married</option><option>Other</option><option>Prefer not to say</option></select></label>
              <label className="sm:col-span-2 lg:col-span-3"><span className={labelClass}>Residential address</span><input name="residential_address" maxLength={400} className={fieldClass} /></label>
              <label><span className={labelClass}>State of origin</span><input name="state_of_origin" maxLength={80} className={fieldClass} /></label>
            </div>
          </section>

          <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-6">
            <div className="mb-4"><h2 className="text-lg font-semibold text-foreground">3. Emergency contact</h2></div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label><span className={labelClass}>Full name *</span><input name="emergency_contact_name" required maxLength={150} className={fieldClass} /></label>
              <label><span className={labelClass}>Relationship *</span><input name="emergency_contact_relationship" required maxLength={80} className={fieldClass} /></label>
              <label><span className={labelClass}>Phone number *</span><input name="emergency_contact_phone" type="tel" required maxLength={30} className={fieldClass} /></label>
              <label><span className={labelClass}>Address</span><input name="emergency_contact_address" maxLength={300} className={fieldClass} /></label>
            </div>
          </section>

          <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold text-foreground">4. Educational background</h2><p className="text-sm text-muted-foreground">Add your schools, qualifications and courses.</p></div><Button type="button" variant="outline" size="sm" onClick={() => setEducation((current) => [...current, { ...emptyEducation }])}><Plus className="mr-1 h-4 w-4" /> Add education</Button></div>
            <div className="space-y-4">{education.map((item,index) => <div key={index} className="grid gap-3 rounded-xl border border-border/70 p-3 sm:grid-cols-2">
              <label><span className={labelClass}>Institution</span><input value={item.institution} onChange={(event) => updateEducation(index,'institution',event.target.value)} className={fieldClass} /></label>
              <label><span className={labelClass}>Qualification</span><input value={item.qualification} onChange={(event) => updateEducation(index,'qualification',event.target.value)} className={fieldClass} /></label>
              <label><span className={labelClass}>Course / field</span><input value={item.course} onChange={(event) => updateEducation(index,'course',event.target.value)} className={fieldClass} /></label>
              <label><span className={labelClass}>Year completed</span><input value={item.year} onChange={(event) => updateEducation(index,'year',event.target.value)} className={fieldClass} /></label>
            </div>)}</div>
          </section>

          <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold text-foreground">5. Employment history</h2><p className="text-sm text-muted-foreground">List your previous and current work experience.</p></div><Button type="button" variant="outline" size="sm" onClick={() => setWorkHistory((current) => [...current, { ...emptyWork }])}><Plus className="mr-1 h-4 w-4" /> Add work history</Button></div>
            <div className="space-y-4">{workHistory.map((item,index) => <div key={index} className="grid gap-3 rounded-xl border border-border/70 p-3 sm:grid-cols-2">
              <label><span className={labelClass}>Employer</span><input value={item.employer} onChange={(event) => updateWork(index,'employer',event.target.value)} className={fieldClass} /></label>
              <label><span className={labelClass}>Position held</span><input value={item.position} onChange={(event) => updateWork(index,'position',event.target.value)} className={fieldClass} /></label>
              <label><span className={labelClass}>Start date</span><input value={item.start_date} onChange={(event) => updateWork(index,'start_date',event.target.value)} className={fieldClass} /></label>
              <label><span className={labelClass}>End date</span><input value={item.end_date} onChange={(event) => updateWork(index,'end_date',event.target.value)} className={fieldClass} /></label>
              <label className="sm:col-span-2"><span className={labelClass}>Responsibilities / reason for leaving</span><textarea value={item.duties} onChange={(event) => updateWork(index,'duties',event.target.value)} rows={3} className={fieldClass} /></label>
            </div>)}</div>
          </section>

          <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-6">
            <div className="mb-4"><h2 className="text-lg font-semibold text-foreground">6. Referees</h2><p className="text-sm text-muted-foreground">Provide two referees who can confirm your character or work history.</p></div>
            <div className="space-y-4">{referees.map((item,index) => <div key={index} className="grid gap-3 rounded-xl border border-border/70 p-3 sm:grid-cols-2">
              <p className="sm:col-span-2 font-semibold text-foreground">Referee {index+1}</p>
              <label><span className={labelClass}>Full name *</span><input value={item.name} onChange={(event) => updateReferee(index,'name',event.target.value)} required className={fieldClass} /></label>
              <label><span className={labelClass}>Relationship *</span><input value={item.relationship} onChange={(event) => updateReferee(index,'relationship',event.target.value)} required className={fieldClass} /></label>
              <label><span className={labelClass}>Organisation</span><input value={item.organization} onChange={(event) => updateReferee(index,'organization',event.target.value)} className={fieldClass} /></label>
              <label><span className={labelClass}>Phone *</span><input value={item.phone} onChange={(event) => updateReferee(index,'phone',event.target.value)} required className={fieldClass} /></label>
              <label className="sm:col-span-2"><span className={labelClass}>Email</span><input type="email" value={item.email} onChange={(event) => updateReferee(index,'email',event.target.value)} className={fieldClass} /></label>
            </div>)}</div>
          </section>

          <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-6">
            <div className="mb-4"><h2 className="text-lg font-semibold text-foreground">7. Interview readiness and supporting documents</h2></div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label><span className={labelClass}>Available for interview?</span><select name="available_for_interview" className={fieldClass}><option value="yes">Yes</option><option value="no">No</option></select></label>
              <label><span className={labelClass}>Preferred interview mode</span><select name="preferred_interview_mode" className={fieldClass}><option value="">Select</option><option value="in_person">In person</option><option value="video">Video call</option><option value="phone">Phone call</option></select></label>
              <label className="sm:col-span-2"><span className={labelClass}>Preferred interview time</span><input name="preferred_interview_time" maxLength={150} className={fieldClass} placeholder="e.g. Weekdays after 10am" /></label>
              <label><span className={labelClass}>Resume / CV (PDF, DOC or DOCX)</span><input name="resume" type="file" accept=".pdf,.doc,.docx" className={fieldClass} /></label>
              <label><span className={labelClass}>Identity document (PDF/JPG/PNG)</span><input name="identity_document" type="file" accept=".pdf,.jpg,.jpeg,.png" className={fieldClass} /></label>
              <label><span className={labelClass}>Certificates (up to 3 files)</span><input name="certificates" type="file" multiple accept=".pdf,.doc,.docx,.jpg,.jpeg,.png" className={fieldClass} /></label>
              <label><span className={labelClass}>Other supporting documents (up to 3 files)</span><input name="other_documents" type="file" multiple accept=".pdf,.doc,.docx,.jpg,.jpeg,.png" className={fieldClass} /></label>
            </div>
            <div className="mt-4 flex items-start gap-2 rounded-lg bg-muted/40 p-3 text-sm text-muted-foreground"><FileText className="mt-0.5 h-4 w-4 shrink-0" /> Files are stored in a private HR folder and can only be opened by authorised Global Administrators.</div>
          </section>

          <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-6">
            <h2 className="text-lg font-semibold text-foreground">8. Applicant declaration</h2>
            <label className="mt-3 flex items-start gap-3 text-sm leading-6 text-foreground"><input type="checkbox" name="declaration" value="true" required className="mt-1 h-4 w-4 shrink-0 rounded border-border" /><span>I declare that the information supplied in this application is accurate and complete to the best of my knowledge. I understand that Bridgefort may verify the information and contact my referees where appropriate. I consent to the processing of this information for recruitment and HR purposes under the company privacy notice.</span></label>
          </section>

          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="max-w-xl text-xs leading-5 text-muted-foreground">The HR / office-use section is completed internally after submission. Submitting this form does not automatically create an employee login or administrator access.</p>
            <Button type="submit" disabled={submitting} className="min-h-11 px-7">{submitting ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Submitting…</> : 'Submit Staff Application'}</Button>
          </div>
        </form>
      </main>
      <Footer />
      <WhatsAppChat />
    </div>
    </PropertyProvider>
  );
};

export default StaffApplication;
