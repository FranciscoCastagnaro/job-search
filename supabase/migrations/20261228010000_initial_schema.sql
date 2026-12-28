-- The first tables of the app.
--
-- Shared data (companies, jobs, job_boards) is stored once and written only by the agents.
-- Private data always has a user_id, and Row Level Security (RLS) lets each person reach only
-- their own rows. Deleting a user deletes all their private data.

-- Lists of allowed values --------------------------------------------------------------------

create type public.fit as enum ('high', 'medium', 'low');
create type public.decision as enum ('pending', 'liked', 'rejected');
create type public.application_status as enum
  ('to_send', 'sent', 'test', 'interview', 'offer', 'closed');
create type public.closed_reason as enum
  ('rejected_by_company', 'posting_closed', 'withdrawn', 'unknown');
create type public.event_type as enum
  ('status_change', 'interview', 'test', 'deadline', 'email', 'other');
create type public.run_kind as enum ('search', 'evaluation');

-- Shared data --------------------------------------------------------------------------------

create table public.companies (
  id bigint generated always as identity primary key,
  name text not null check (name <> ''),
  created_at timestamptz not null default now()
);
create unique index companies_name_key on public.companies (lower(name));

create table public.jobs (
  id bigint generated always as identity primary key,
  company_id bigint references public.companies,
  -- The recruiter that published it for another company, such as Silver.dev.
  via_company_id bigint references public.companies,
  title text not null check (title <> ''),
  location text not null default '',
  salary text not null default '',
  description text not null default '',
  url text not null check (url like 'https://%'),
  source text not null default '',
  -- The same key means the same link. The same fingerprint means the same job on two sites.
  url_key text not null unique,
  fingerprint text not null,
  posted_on date,
  is_open boolean not null default true,
  last_checked_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index jobs_fingerprint_idx on public.jobs (fingerprint);
create index jobs_company_id_idx on public.jobs (company_id);
create index jobs_via_company_id_idx on public.jobs (via_company_id);

-- Company pages the search agent checks. Internal: nobody sees them in the app.
create table public.job_boards (
  id bigint generated always as identity primary key,
  url text not null unique check (url like 'https://%'),
  created_at timestamptz not null default now()
);

-- Private data -------------------------------------------------------------------------------

create table public.search_targets (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  goal text not null check (goal <> ''),
  country char(2) not null check (country = upper(country)),
  location text not null default '',
  min_salary text not null default '',
  exclude text[] not null default '{}',
  updated_at timestamptz not null default now()
);

create table public.cvs (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (name <> ''),
  content text not null check (content <> ''),
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  unique (id, user_id)
);
create index cvs_user_id_idx on public.cvs (user_id);
-- At most one active CV per person: the one the agents use.
create unique index cvs_one_active_per_user on public.cvs (user_id) where is_active;

-- One person and one job. Without a match, that person cannot see the job.
create table public.matches (
  user_id uuid not null references auth.users on delete cascade,
  job_id bigint not null references public.jobs on delete cascade,
  -- What the evaluator says. Empty until the job is evaluated.
  fit public.fit,
  score numeric(4, 3) check (score between 0 and 1),
  reasons text[] not null default '{}',
  evaluation jsonb,
  evaluated_at timestamptz,
  -- What the person says.
  decision public.decision not null default 'pending',
  decision_reason text not null default '',
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (user_id, job_id),
  check ((fit is null) = (evaluation is null))
);
create index matches_job_id_idx on public.matches (job_id);

create table public.applications (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid(),
  job_id bigint not null,
  cv_id bigint,
  status public.application_status not null default 'to_send',
  closed_reason public.closed_reason,
  next_step text not null default '',
  applied_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, job_id),
  -- These keys include user_id, so nobody can apply to a job they were not matched with, or
  -- use another person's CV.
  foreign key (user_id, job_id) references public.matches on delete cascade,
  foreign key (cv_id, user_id) references public.cvs (id, user_id) on delete set null (cv_id),
  check ((status = 'closed') = (closed_reason is not null))
);
create index applications_cv_id_idx on public.applications (cv_id, user_id);

create table public.events (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid(),
  application_id bigint not null,
  type public.event_type not null,
  title text not null check (title <> ''),
  details text not null default '',
  happens_at timestamptz not null,
  ends_at timestamptz check (ends_at >= happens_at),
  created_at timestamptz not null default now(),
  foreign key (application_id, user_id) references public.applications (id, user_id)
    on delete cascade
);
create index events_application_id_idx on public.events (application_id, user_id);
create index events_user_id_happens_at_idx on public.events (user_id, happens_at);

create table public.notes (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid(),
  application_id bigint not null,
  body text not null check (body <> ''),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (application_id, user_id) references public.applications (id, user_id)
    on delete cascade
);
create index notes_application_id_idx on public.notes (application_id, user_id);

create table public.contacts (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid(),
  application_id bigint not null,
  name text not null check (name <> ''),
  role text not null default '',
  email text not null default '',
  link text not null default '',
  created_at timestamptz not null default now(),
  foreign key (application_id, user_id) references public.applications (id, user_id)
    on delete cascade
);
create index contacts_application_id_idx on public.contacts (application_id, user_id);

-- What each run of the agents did and cost.
create table public.agent_runs (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  kind public.run_kind not null,
  model text not null,
  spending_limit numeric(8, 4) not null check (spending_limit > 0),
  spent numeric(10, 6) not null default 0 check (spent >= 0),
  error_count integer not null default 0 check (error_count >= 0),
  log jsonb not null default '{}',
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
create index agent_runs_user_id_idx on public.agent_runs (user_id, started_at desc);

-- Automatic changes --------------------------------------------------------------------------

create function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger search_targets_updated_at before update on public.search_targets
  for each row execute function public.set_updated_at();
create trigger applications_updated_at before update on public.applications
  for each row execute function public.set_updated_at();
create trigger notes_updated_at before update on public.notes
  for each row execute function public.set_updated_at();

create function public.set_decided_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.decided_at = case when new.decision = 'pending' then null else now() end;
  return new;
end;
$$;

create trigger matches_decided_at before update of decision on public.matches
  for each row when (old.decision is distinct from new.decision)
  execute function public.set_decided_at();

-- The history of an application writes itself: nobody has to remember to do it.
create function public.log_status_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  insert into public.events (user_id, application_id, type, title, happens_at)
  values (
    new.user_id,
    new.id,
    'status_change',
    case when tg_op = 'INSERT' then new.status::text else old.status || ' -> ' || new.status end,
    now()
  );
  return null;
end;
$$;

create trigger applications_log_insert after insert on public.applications
  for each row execute function public.log_status_change();
create trigger applications_log_update after update of status on public.applications
  for each row when (old.status is distinct from new.status)
  execute function public.log_status_change();

-- Permissions --------------------------------------------------------------------------------
--
-- Two locks: GRANT says which tables and columns a role can touch, RLS says which rows.
--   anon           a visitor without login: nothing at all
--   authenticated  a logged-in person: only their own rows
--   service_role   the agents, with the secret key: everything, RLS does not apply to them

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

grant select on public.companies, public.jobs, public.matches, public.agent_runs to authenticated;
-- A person can decide about a job, but cannot change its evaluation.
grant update (decision, decision_reason) on public.matches to authenticated;
grant select, insert, update, delete
  on public.search_targets, public.cvs, public.applications, public.events, public.notes,
    public.contacts
  to authenticated;

alter table public.companies enable row level security;
alter table public.jobs enable row level security;
alter table public.job_boards enable row level security;
alter table public.search_targets enable row level security;
alter table public.cvs enable row level security;
alter table public.matches enable row level security;
alter table public.applications enable row level security;
alter table public.events enable row level security;
alter table public.notes enable row level security;
alter table public.contacts enable row level security;
alter table public.agent_runs enable row level security;

-- job_boards has no policy on purpose: with RLS on and no policy, nobody gets in.

create policy "People see the jobs they were matched with" on public.jobs
  for select to authenticated
  using (
    exists (
      select from public.matches
      where matches.job_id = jobs.id and matches.user_id = (select auth.uid())
    )
  );

create policy "People see the companies of their jobs" on public.companies
  for select to authenticated
  using (
    -- The policy of jobs applies here too, so these are only their own jobs.
    exists (select from public.jobs where companies.id in (jobs.company_id, jobs.via_company_id))
  );

create policy "People see their own matches" on public.matches
  for select to authenticated using (user_id = (select auth.uid()));
create policy "People decide on their own matches" on public.matches
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "People see their own runs" on public.agent_runs
  for select to authenticated using (user_id = (select auth.uid()));

create policy "People manage their own target" on public.search_targets
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "People manage their own CVs" on public.cvs
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "People manage their own applications" on public.applications
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "People manage their own events" on public.events
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "People manage their own notes" on public.notes
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "People manage their own contacts" on public.contacts
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
