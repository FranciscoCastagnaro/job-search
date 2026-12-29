-- Running the agents from the app, and watching them work.
--
-- The app only leaves a request here. The worker, a Python program, takes it, does the work and
-- writes what it is doing. So the API key never reaches the web app.

create type public.run_status as enum ('waiting', 'running', 'done', 'stopped', 'failed');
create type public.log_kind as enum ('stage', 'query', 'note', 'job', 'problem');

alter table public.agent_runs
  -- Runs copied from the files are finished. Only start_search leaves one waiting.
  add column status public.run_status not null default 'done',
  add column stop_requested boolean not null default false,
  -- What it is doing right now. It is replaced all the time, so it is not a row of agent_log.
  add column activity text not null default '',
  add column jobs_found integer not null default 0,
  add column jobs_evaluated integer not null default 0,
  add column jobs_to_evaluate integer not null default 0;
-- One search at a time for each person: a double click must not pay twice.
create unique index agent_runs_one_active_per_user on public.agent_runs (user_id)
  where status in ('waiting', 'running');

-- What the agents did, in order.
create table public.agent_log (
  id bigint generated always as identity primary key,
  run_id bigint not null references public.agent_runs on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  agent public.run_kind not null,
  kind public.log_kind not null,
  text text not null,
  job_id bigint references public.jobs on delete set null,
  created_at timestamptz not null default now()
);
create index agent_log_run_id_idx on public.agent_log (run_id, id);
create index agent_log_user_id_idx on public.agent_log (user_id);
create index agent_log_job_id_idx on public.agent_log (job_id);

-- The worker writes here every few seconds, so the app can say if nobody is going to answer.
create table public.worker (
  is_the_only_row boolean primary key default true check (is_the_only_row),
  seen_at timestamptz not null default now()
);

revoke all on public.agent_log, public.worker from anon, authenticated;
grant select on public.agent_log, public.worker to authenticated;
grant all on public.agent_log, public.worker to service_role;
alter table public.agent_log enable row level security;
alter table public.worker enable row level security;
create policy "People see their own log" on public.agent_log
  for select to authenticated using (user_id = (select auth.uid()));
create policy "People see if the worker is on" on public.worker
  for select to authenticated using (true);

create view public.worker_status with (security_invoker = true) as
select exists (
  select from public.worker where seen_at > now() - interval '20 seconds'
) as is_on;
revoke all on public.worker_status from anon, authenticated;
grant select on public.worker_status to authenticated, service_role;

-- People cannot write in agent_runs: these two functions do it for them, and check everything.
create function public.start_search(p_limit numeric) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  new_id bigint;
begin
  if me is null then
    raise exception 'log in first' using errcode = '42501';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 5 then
    raise exception 'the limit goes from 1 to 5 dollars' using errcode = '22023';
  end if;
  if not exists (select from public.cvs where user_id = me and is_active)
    or not exists (select from public.search_targets where user_id = me) then
    raise exception 'the profile is not complete' using errcode = 'P0002';
  end if;
  -- Each search costs real money, so there is a limit for each day too.
  if (select count(*) from public.agent_runs
      where user_id = me and kind = 'search' and spent > 0
        and started_at > now() - interval '1 day') >= 5 then
    raise exception 'five searches in one day is the maximum' using errcode = '54000';
  end if;
  insert into public.agent_runs (user_id, kind, model, spending_limit, status)
  values (me, 'search', '', p_limit, 'waiting')
  returning id into new_id;
  return new_id;
end;
$$;

create function public.stop_search() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'log in first' using errcode = '42501';
  end if;
  -- Nobody has started it yet: it can finish here.
  update public.agent_runs set status = 'stopped', finished_at = now()
  where user_id = auth.uid() and status = 'waiting';
  -- The worker reads this before each step.
  update public.agent_runs set stop_requested = true
  where user_id = auth.uid() and status = 'running';
end;
$$;

revoke execute on function public.start_search(numeric), public.stop_search() from public, anon;
grant execute on function public.start_search(numeric), public.stop_search() to authenticated;
