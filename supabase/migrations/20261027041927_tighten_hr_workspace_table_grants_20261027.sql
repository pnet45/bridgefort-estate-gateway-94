REVOKE DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.hr_daily_reports FROM authenticated;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.hr_staff_directory, public.hr_job_descriptions, public.hr_tasks FROM authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.hr_daily_reports TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.hr_staff_directory, public.hr_job_descriptions, public.hr_tasks TO authenticated;