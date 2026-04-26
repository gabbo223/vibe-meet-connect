
-- Anonymous matching queue and reports
CREATE TABLE public.waiting_users (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  session_id TEXT NOT NULL UNIQUE,
  gender TEXT NOT NULL DEFAULT 'any',
  looking_for TEXT NOT NULL DEFAULT 'any',
  country TEXT,
  interests TEXT[] DEFAULT '{}',
  matched_with TEXT,
  room_id TEXT,
  is_initiator BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_waiting_unmatched ON public.waiting_users (created_at) WHERE matched_with IS NULL;
CREATE INDEX idx_waiting_session ON public.waiting_users (session_id);

CREATE TABLE public.reports (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  reporter_session TEXT NOT NULL,
  reported_session TEXT NOT NULL,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.waiting_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;

-- Anonymous app: anyone can read/write the queue (no PII stored, sessions are random ids)
CREATE POLICY "anyone read queue" ON public.waiting_users FOR SELECT USING (true);
CREATE POLICY "anyone insert queue" ON public.waiting_users FOR INSERT WITH CHECK (true);
CREATE POLICY "anyone update queue" ON public.waiting_users FOR UPDATE USING (true);
CREATE POLICY "anyone delete queue" ON public.waiting_users FOR DELETE USING (true);

CREATE POLICY "anyone insert report" ON public.reports FOR INSERT WITH CHECK (true);

-- Auto-cleanup stale waiting entries (older than 5 min)
CREATE OR REPLACE FUNCTION public.cleanup_stale_waiting()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  DELETE FROM public.waiting_users WHERE created_at < now() - interval '5 minutes';
$$;

-- Enable realtime for signaling
ALTER PUBLICATION supabase_realtime ADD TABLE public.waiting_users;
