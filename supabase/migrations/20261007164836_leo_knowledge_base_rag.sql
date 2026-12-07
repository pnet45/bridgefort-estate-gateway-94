
create extension if not exists pg_trgm;

create table if not exists public.leo_knowledge_documents (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  source_url text,
  audience text not null default 'public' check (audience in ('public','staff','restricted')),
  topics text[] not null default '{}',
  status text not null default 'published' check (status in ('draft','published','archived')),
  content text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.leo_knowledge_chunks (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.leo_knowledge_documents(id) on delete cascade,
  chunk_index integer not null,
  heading text,
  content text not null,
  search_vector tsvector generated always as (
    to_tsvector('simple', coalesce(heading,'') || ' ' || content)
  ) stored,
  created_at timestamptz not null default now(),
  unique(document_id, chunk_index)
);

create index if not exists leo_kb_chunks_search_idx on public.leo_knowledge_chunks using gin(search_vector);
create index if not exists leo_kb_documents_status_idx on public.leo_knowledge_documents(status, audience);
create index if not exists leo_kb_documents_topics_idx on public.leo_knowledge_documents using gin(topics);

alter table public.leo_knowledge_documents enable row level security;
alter table public.leo_knowledge_chunks enable row level security;
revoke all on public.leo_knowledge_documents, public.leo_knowledge_chunks from anon, authenticated;
grant all on public.leo_knowledge_documents, public.leo_knowledge_chunks to service_role;

create or replace function public.search_leo_knowledge(
  p_query text,
  p_allowed_audiences text[] default array['public']::text[],
  p_limit integer default 6
)
returns table (
  id uuid,
  document_id uuid,
  title text,
  source_url text,
  audience text,
  topics text[],
  heading text,
  content text,
  rank real
)
language sql
security definer
set search_path = public
as $$
  with q as (
    select websearch_to_tsquery('simple', nullif(trim(p_query), '')) as query
  )
  select
    c.id,
    d.id as document_id,
    d.title,
    d.source_url,
    d.audience,
    d.topics,
    c.heading,
    c.content,
    ts_rank(c.search_vector, q.query) as rank
  from public.leo_knowledge_chunks c
  join public.leo_knowledge_documents d on d.id = c.document_id
  cross join q
  where d.status = 'published'
    and d.audience = any(p_allowed_audiences)
    and q.query is not null
    and c.search_vector @@ q.query
  order by rank desc, d.updated_at desc, c.chunk_index
  limit greatest(1, least(coalesce(p_limit, 6), 12));
$$;

revoke all on function public.search_leo_knowledge(text, text[], integer) from public, anon, authenticated;
grant execute on function public.search_leo_knowledge(text, text[], integer) to service_role;
