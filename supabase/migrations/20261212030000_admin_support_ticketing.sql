-- Bridgefort Admin Console support tickets.
-- This migration is intentionally PR-only; do not apply to production until reviewed.
CREATE TABLE IF NOT EXISTS public.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_number text NOT NULL UNIQUE DEFAULT ('BF-IT-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  requester_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  subject text NOT NULL CHECK (char_length(trim(subject)) BETWEEN 3 AND 160),
  category text NOT NULL CHECK (category IN ('inquiry', 'complaint', 'help', 'suggestion')),
  description text NOT NULL CHECK (char_length(trim(description)) BETWEEN 10 AND 8000),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'waiting_on_user', 'resolved', 'closed')),
  assigned_to uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  resolution_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
CREATE INDEX IF NOT EXISTS support_tickets_requester_created_idx ON public.support_tickets (requester_id, created_at DESC);
CREATE INDEX IF NOT EXISTS support_tickets_status_created_idx ON public.support_tickets (status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.support_ticket_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.support_tickets(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(trim(body)) BETWEEN 1 AND 8000),
  is_internal boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS support_ticket_messages_ticket_created_idx ON public.support_ticket_messages (ticket_id, created_at ASC);

CREATE OR REPLACE FUNCTION public.is_it_support_admin(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT _user_id = auth.uid() AND (
    COALESCE(public.is_global_admin(_user_id), false)
    OR EXISTS (
      SELECT 1 FROM public.admin_roles ar
      WHERE ar.user_id = _user_id
        AND ar.role_name IN ('admin_it', 'admin_dir', 'super_admin', 'admin')
        AND (ar.expires_at IS NULL OR ar.expires_at > now())
    )
  );
$$;
REVOKE ALL ON FUNCTION public.is_it_support_admin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_it_support_admin(uuid) TO authenticated;

ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_ticket_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.support_tickets, public.support_ticket_messages FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.support_tickets TO authenticated;
REVOKE INSERT, UPDATE ON public.support_tickets FROM authenticated;
GRANT INSERT (requester_id, subject, category, description, priority) ON public.support_tickets TO authenticated;
GRANT UPDATE (status, assigned_to, resolution_note) ON public.support_tickets TO authenticated;
GRANT SELECT ON public.support_ticket_messages TO authenticated;
REVOKE INSERT ON public.support_ticket_messages FROM authenticated;
GRANT INSERT (ticket_id, author_id, body, is_internal) ON public.support_ticket_messages TO authenticated;

DROP POLICY IF EXISTS support_tickets_read_own_or_it ON public.support_tickets;
CREATE POLICY support_tickets_read_own_or_it ON public.support_tickets
FOR SELECT TO authenticated
USING (requester_id = auth.uid() OR public.is_it_support_admin(auth.uid()));

DROP POLICY IF EXISTS support_tickets_create_own ON public.support_tickets;
CREATE POLICY support_tickets_create_own ON public.support_tickets
FOR INSERT TO authenticated
WITH CHECK (requester_id = auth.uid() AND assigned_to IS NULL AND status = 'open');

DROP POLICY IF EXISTS support_tickets_update_it_only ON public.support_tickets;
CREATE POLICY support_tickets_update_it_only ON public.support_tickets
FOR UPDATE TO authenticated
USING (public.is_it_support_admin(auth.uid()))
WITH CHECK (public.is_it_support_admin(auth.uid()));

DROP POLICY IF EXISTS support_ticket_messages_read_visible ON public.support_ticket_messages;
CREATE POLICY support_ticket_messages_read_visible ON public.support_ticket_messages
FOR SELECT TO authenticated
USING (
  public.is_it_support_admin(auth.uid())
  OR (
    is_internal = false
    AND EXISTS (SELECT 1 FROM public.support_tickets t WHERE t.id = ticket_id AND t.requester_id = auth.uid())
  )
);

DROP POLICY IF EXISTS support_ticket_messages_create_visible ON public.support_ticket_messages;
CREATE POLICY support_ticket_messages_create_visible ON public.support_ticket_messages
FOR INSERT TO authenticated
WITH CHECK (
  author_id = auth.uid()
  AND (
    (is_internal = false AND EXISTS (SELECT 1 FROM public.support_tickets t WHERE t.id = ticket_id AND t.requester_id = auth.uid()))
    OR public.is_it_support_admin(auth.uid())
  )
);

CREATE OR REPLACE FUNCTION public.set_support_ticket_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  IF NEW.status IN ('resolved', 'closed') AND OLD.status NOT IN ('resolved', 'closed') THEN
    NEW.resolved_at := now();
  ELSIF NEW.status NOT IN ('resolved', 'closed') THEN
    NEW.resolved_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS support_ticket_updated_at ON public.support_tickets;
CREATE TRIGGER support_ticket_updated_at BEFORE UPDATE ON public.support_tickets
FOR EACH ROW EXECUTE FUNCTION public.set_support_ticket_updated_at();
