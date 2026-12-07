
alter table public.leo_conversations
  alter column owner_id drop not null,
  drop constraint if exists leo_conversations_actor_type_check,
  add constraint leo_conversations_actor_type_check check (actor_type in ('visitor','customer','realtor','admin')),
  add column if not exists visitor_session_id uuid;

alter table public.leo_messages
  alter column owner_id drop not null,
  add column if not exists visitor_session_id uuid;

create index if not exists leo_conversations_visitor_session_idx
  on public.leo_conversations(visitor_session_id, updated_at desc);
create index if not exists leo_messages_visitor_session_idx
  on public.leo_messages(visitor_session_id, created_at);

alter table public.leo_knowledge_documents
  add column if not exists allowed_roles text[] not null default '{}';

create table if not exists public.leo_public_rate_limits (
  rate_key text primary key,
  window_started_at timestamptz not null,
  message_count integer not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.leo_public_rate_limits enable row level security;
revoke all on public.leo_public_rate_limits from anon, authenticated;
grant all on public.leo_public_rate_limits to service_role;

drop function if exists public.search_leo_knowledge(text,text[],integer);
create or replace function public.search_leo_knowledge(
  p_query text,
  p_allowed_audiences text[] default array['public']::text[],
  p_role text default 'customer',
  p_limit integer default 6
)
returns table (
  id uuid, document_id uuid, title text, source_url text, audience text,
  topics text[], heading text, content text, rank real
)
language sql security definer set search_path=public
as $$
  with q as (select websearch_to_tsquery('simple', nullif(trim(p_query), '')) as query)
  select c.id,c.document_id,d.title,d.source_url,d.audience,d.topics,c.heading,c.content,
         ts_rank(c.search_vector,q.query) as rank
  from public.leo_knowledge_chunks c
  join public.leo_knowledge_documents d on d.id=c.document_id
  cross join q
  where d.status='published'
    and d.audience = any(p_allowed_audiences)
    and (
      d.audience='public'
      or (d.audience='staff' and p_role='admin')
      or (d.audience='restricted' and p_role = any(d.allowed_roles))
    )
    and q.query is not null
    and c.search_vector @@ q.query
  order by rank desc,d.updated_at desc,c.chunk_index
  limit greatest(1,least(coalesce(p_limit,6),12));
$$;
revoke all on function public.search_leo_knowledge(text,text[],text,integer) from public,anon,authenticated;
grant execute on function public.search_leo_knowledge(text,text[],text,integer) to service_role;
