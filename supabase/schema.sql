-- StudyOS search index (pgvector), built around your existing public.document_chunks table.
-- Run once in the Supabase dashboard: SQL Editor > New query > paste > Run. Safe to re-run.
-- Vectors are 768-dimensional (the app's defaults: Gemini embeddings with GEMINI_EMBED_DIMENSIONS=768, and Ollama's embeddinggemma).
-- If you change the dimension, change every "768" below.

create extension if not exists vector with schema extensions;

-- Fresh installs get this table; an existing one is adapted by the ALTERs below.
create table if not exists public.document_chunks (
  id          uuid primary key default gen_random_uuid(),
  user_id     text not null,                       -- the signed-in user's id (a Firebase uid: NOT a Supabase auth user)
  material_id uuid not null,
  content     text not null,                       -- the chunk itself
  embedding   extensions.vector(768),
  metadata    jsonb default '{}'::jsonb,           -- { "source": file name, "provider": embedding model tag, "chunk": number }
  created_at  timestamptz default now()
);

-- Remove any existing row-level-security policies on this table. They were written for Supabase Auth ("auth.uid() = user_id") and
-- StudyOS doesn't use Supabase Auth, so they never match; they also block changing user_id's type. Access is instead limited to the
-- server's secret key (RLS stays ON below with no policies, so the public/anon API can't touch the table).
do $$
declare p record;
begin
  for p in select polname from pg_policy where polrelid = 'public.document_chunks'::regclass loop
    execute format('drop policy %I on public.document_chunks', p.polname);
  end loop;
end $$;

-- StudyOS signs users in with Firebase, so user_id holds Firebase uids (plain strings), not auth.users ids:
-- drop the foreign key to auth.users and make the column text.
alter table public.document_chunks drop constraint if exists document_chunks_user_id_fkey;
alter table public.document_chunks alter column user_id type text using user_id::text;

-- An HNSW index needs a fixed vector size: give the column 768 dimensions (any existing rows must already be 768-d).
drop index if exists public.document_chunks_embedding_idx;
alter table public.document_chunks alter column embedding type extensions.vector(768);
create index if not exists document_chunks_embedding_idx on public.document_chunks using hnsw (embedding extensions.vector_cosine_ops);

create index if not exists document_chunks_user_idx     on public.document_chunks (user_id);
create index if not exists document_chunks_material_idx on public.document_chunks (material_id);

-- Row-level security ON with no policies: nobody can read or write through the public (publishable/anon) API.
-- The StudyOS server uses the secret key, which bypasses RLS, and always filters by user_id.
alter table public.document_chunks enable row level security;

-- Nearest chunks for one user and one embedding model (vectors from different models aren't comparable), most similar first.
-- similarity = 1 - cosine distance.
create or replace function public.match_document_chunks(
  query_embedding    extensions.vector(768),
  match_user         text,
  match_provider     text,
  match_count        int default 4,
  match_material_ids uuid[] default null
)
returns table (source text, content text, similarity float)
language sql stable
set search_path = public, extensions
as $$
  select c.metadata->>'source', c.content, 1 - (c.embedding <=> query_embedding)
  from public.document_chunks c
  where c.user_id = match_user
    and c.metadata->>'provider' = match_provider
    and (match_material_ids is null or c.material_id = any (match_material_ids))
  order by c.embedding <=> query_embedding
  limit match_count;
$$;

-- Only the server (secret / service role key) may call the search function. (Revoking from PUBLIC also removes the default access,
-- so service_role must be granted explicitly or the server gets "permission denied for function".)
revoke execute on function public.match_document_chunks(extensions.vector, text, text, int, uuid[]) from public, anon, authenticated;
grant execute on function public.match_document_chunks(extensions.vector, text, text, int, uuid[]) to service_role;
