create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'Reader',
  preferred_language text not null default 'en'
    check (preferred_language in ('en', 'hi', 'bn')),
  created_at timestamptz not null default now()
);

create table public.progress (
  user_id uuid not null references auth.users (id) on delete cascade,
  story_id text not null,
  unlocked_scene integer not null default 1 check (unlocked_scene > 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, story_id)
);

create table public.theories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  story_id text not null,
  scene integer not null check (scene > 0),
  theory text not null check (length(theory) between 1 and 2000),
  reply text not null,
  created_at timestamptz not null default now()
);

create index theories_user_story_created_idx
  on public.theories (user_id, story_id, created_at desc);

create table public.call_schedule (
  user_id uuid primary key references auth.users (id) on delete cascade,
  call_time time not null,
  timezone text not null default 'UTC',
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.progress enable row level security;
alter table public.theories enable row level security;
alter table public.call_schedule enable row level security;

create policy "Users can read their profile"
  on public.profiles for select to authenticated
  using (auth.uid() = user_id);
create policy "Users can create their profile"
  on public.profiles for insert to authenticated
  with check (auth.uid() = user_id);
create policy "Users can update their profile"
  on public.profiles for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "Users can read their progress"
  on public.progress for select to authenticated
  using (auth.uid() = user_id);
create policy "Users can create their progress"
  on public.progress for insert to authenticated
  with check (auth.uid() = user_id);
create policy "Users can update their progress"
  on public.progress for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "Users can read their theories"
  on public.theories for select to authenticated
  using (auth.uid() = user_id);
create policy "Users can create their theories"
  on public.theories for insert to authenticated
  with check (auth.uid() = user_id);
create policy "Users can delete their theories"
  on public.theories for delete to authenticated
  using (auth.uid() = user_id);

create policy "Users can read their call schedule"
  on public.call_schedule for select to authenticated
  using (auth.uid() = user_id);
create policy "Users can create their call schedule"
  on public.call_schedule for insert to authenticated
  with check (auth.uid() = user_id);
create policy "Users can update their call schedule"
  on public.call_schedule for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

grant select, insert, update on public.profiles, public.progress, public.call_schedule
  to authenticated;
grant select, insert, delete on public.theories to authenticated;

create function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (user_id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'name', 'Reader'))
  on conflict (user_id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.create_profile_for_new_user();

create table public.rate_limit_buckets (
  bucket_key text primary key,
  window_started_at timestamptz not null,
  request_count integer not null check (request_count > 0)
);

alter table public.rate_limit_buckets enable row level security;
revoke all on public.rate_limit_buckets from public, anon, authenticated;

create function public.consume_rate_limit(
  p_user_id uuid,
  p_ip_hash text,
  p_user_limit integer,
  p_ip_limit integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  user_key text := 'user:' || p_user_id::text;
  ip_key text := 'ip:' || p_ip_hash;
  user_requests integer;
  ip_requests integer;
  window_start timestamptz := now();
begin
  if auth.role() is distinct from 'service_role'
    or p_user_id is null
    or p_ip_hash is null
    or p_user_limit < 1
    or p_ip_limit < 1
    or p_window_seconds < 1 then
    raise exception 'Invalid rate limit request';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(least(user_key, ip_key), 0)
  );
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(greatest(user_key, ip_key), 0)
  );

  delete from public.rate_limit_buckets
  where window_started_at < window_start - interval '1 day';

  insert into public.rate_limit_buckets (bucket_key, window_started_at, request_count)
  values (user_key, window_start, 1)
  on conflict (bucket_key) do update
    set window_started_at = case
      when public.rate_limit_buckets.window_started_at <=
        window_start - make_interval(secs => p_window_seconds)
      then window_start
      else public.rate_limit_buckets.window_started_at
    end,
    request_count = case
      when public.rate_limit_buckets.window_started_at <=
        window_start - make_interval(secs => p_window_seconds)
      then 1
      else public.rate_limit_buckets.request_count + 1
    end
  returning request_count into user_requests;

  insert into public.rate_limit_buckets (bucket_key, window_started_at, request_count)
  values (ip_key, window_start, 1)
  on conflict (bucket_key) do update
    set window_started_at = case
      when public.rate_limit_buckets.window_started_at <=
        window_start - make_interval(secs => p_window_seconds)
      then window_start
      else public.rate_limit_buckets.window_started_at
    end,
    request_count = case
      when public.rate_limit_buckets.window_started_at <=
        window_start - make_interval(secs => p_window_seconds)
      then 1
      else public.rate_limit_buckets.request_count + 1
    end
  returning request_count into ip_requests;

  return user_requests <= p_user_limit and ip_requests <= p_ip_limit;
end;
$$;

revoke all on function public.consume_rate_limit(uuid, text, integer, integer, integer)
  from public, anon, authenticated;
grant execute on function public.consume_rate_limit(uuid, text, integer, integer, integer)
  to service_role;
