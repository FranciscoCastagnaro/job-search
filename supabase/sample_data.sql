-- Invented data, to see the app full: the person, the companies and the jobs do not exist.
--
-- 1. Create the user demo@example.com in Studio: Authentication > Users > Add user.
-- 2. From the root of the project:
--    docker exec -i supabase_db_job-search psql -U postgres < supabase/sample_data.sql
--
-- The dates are counted from today, so it always looks recent.
\set ON_ERROR_STOP on
begin;

do $$
begin
  if not exists (select from auth.users where email = 'demo@example.com') then
    raise exception 'Create the user demo@example.com in Studio first';
  end if;
  if exists (
    select from public.matches join auth.users on users.id = user_id
    where email = 'demo@example.com'
  ) then
    raise exception 'demo@example.com already has data';
  end if;
end;
$$;

create temporary table person on commit drop as
select id from auth.users where email = 'demo@example.com';

insert into public.cvs (user_id, name, content, is_active)
select id, 'maya-cv.pdf', $cv$Maya Rivers
Backend engineer. Montevideo, Uruguay. English C1, Spanish native.

Experience
Oakline, Backend Engineer, 2023 to today
- Built the payments API with Python, Django and PostgreSQL.
- Moved slow reports to background tasks with Celery and Redis.
- Added an assistant that answers support questions, with the Claude API and tool use.

Riverbend, Junior Developer, 2021 to 2023
- Internal tools with Django and React.
- Wrote the first tests of the project and its CI with GitHub Actions.

Skills: Python, Django, FastAPI, PostgreSQL, Redis, Celery, Docker, AWS, React.$cv$, true
from person;

insert into public.search_targets (user_id, goal, country, location, min_salary, exclude)
select id, 'Backend or AI engineer, building products with Python', 'UY',
  'Remote, or an office in Montevideo', '3,000 USD per month', array['Betting', 'On call at night']
from person;

create temporary table sample on commit drop as
select * from (values
  -- key, title, company, location, salary, stage, days since applying, why closed, fit, score,
  -- strengths, gaps
  ('n1', 'Backend Engineer, Payments', 'Paper Boat', 'Remote; Latin America', 'USD 4,000 - 5,500 per month',
    null, null, null, 'high', 0.91, array['Python and Django', 'PostgreSQL', 'Payment systems', '3+ years of experience'], array['Kafka']),
  ('n2', 'AI Engineer', 'Small Fox', 'Remote; worldwide', 'USD 60,000 - 85,000 per year',
    null, null, null, 'high', 0.78, array['Python', 'Products with language models', 'Tool use'], array['Evaluation of models']),
  ('n3', 'Platform Engineer', 'Plainsong', 'Remote; Americas', '',
    null, null, null, 'medium', 0.5, array['Docker', 'CI with GitHub Actions'], array['Kubernetes', 'Terraform']),
  ('n4', 'Full Stack Developer', 'Tall Grass', 'Montevideo; hybrid', 'USD 3,200 per month',
    null, null, null, 'medium', 0.46, array['React', 'Python APIs'], array['Next.js', 'Design systems']),
  ('a1', 'Senior Backend Developer', 'Kite & Thread', 'Remote; Latin America', '',
    'to_send', null, null, 'high', 0.83, array['Django', 'Celery'], array['GraphQL']),
  ('a2', 'Integrations Engineer', 'Blue Kettle', 'Remote; worldwide', 'USD 4,500 per month',
    'to_send', null, null, 'high', 0.75, array['Third-party APIs', 'Python'], array['Client calls']),
  ('a3', 'Software Engineer, Backend', 'Marlow', 'Remote; Americas', '',
    'sent', 17, null, 'high', 0.8, array['Python', 'AWS'], array['Go']),
  ('a4', 'Python Developer', 'Lantern', 'Remote; Uruguay', 'USD 3,500 per month',
    'sent', 6, null, 'high', 0.88, array['Django', 'PostgreSQL'], array['Scrapy']),
  ('a5', 'Forward Deployed Engineer', 'Northbank', 'Remote; Latin America', '',
    'sent', 2, null, 'medium', 0.55, array['Python', 'English C1'], array['Travel', 'Pre-sales']),
  ('a6', 'Backend Engineer', 'Copper Lane', 'Remote; worldwide', 'USD 5,000 per month',
    'test', 9, null, 'high', 0.86, array['FastAPI', 'Redis'], array['Elasticsearch']),
  ('a7', 'AI Product Engineer', 'Harvest Moon', 'Remote; Americas', 'USD 70,000 per year',
    'interview', 12, null, 'high', 0.92, array['Claude API', 'Django', 'React'], array['Mobile apps']),
  ('a8', 'Backend Developer', 'Quiet Harbor', 'Montevideo', '',
    'closed', 24, 'no_answer', 'medium', 0.52, array['Python'], array['Java']),
  ('a9', 'Data Engineer', 'Fern & Co', 'Remote; Latin America', '',
    'closed', 20, 'rejected_by_company', 'medium', 0.41, array['PostgreSQL'], array['Spark', 'Airflow'])
) as job (key, title, company, location, salary, stage, days_ago, closed_reason, fit, score, strengths, gaps);

insert into public.companies (name) select company from sample on conflict (lower(name)) do nothing;

insert into public.jobs
  (company_id, title, location, salary, url, source, url_key, fingerprint, description)
select companies.id, sample.title, sample.location, sample.salary,
  'https://example.com/jobs/' || sample.key, 'example.com', 'sample/' || sample.key,
  'sample ' || sample.key, 'An invented job, only to see how the app looks.'
from sample join public.companies on lower(companies.name) = lower(sample.company);

insert into public.matches
  (user_id, job_id, fit, score, reasons, evaluation, evaluated_at, decision, decided_at)
select person.id, jobs.id, sample.fit::public.fit, sample.score,
  array[format('%s%% of the important requirements', round(sample.score * 100))],
  jsonb_build_object('blockers', '[]'::jsonb, 'requirements', (
    select jsonb_agg(jsonb_build_object(
      'name', item.name, 'kind', 'skill', 'importance', 'required', 'match', item.match,
      'posting_quote', item.name, 'cv_quote', case when item.match = 'full' then item.name end,
      'years_required', null, 'years_shown', null))
    from (
      select unnest(sample.strengths) as name, 'full' as match
      union all select unnest(sample.gaps), 'none'
    ) as item
  )),
  now(), case when sample.stage is null then 'pending' else 'liked' end::public.decision,
  case when sample.stage is not null then now() end
from sample cross join person join public.jobs on jobs.url_key = 'sample/' || sample.key;

insert into public.applications (user_id, job_id, status, applied_on, closed_reason)
select person.id, jobs.id, sample.stage::public.application_status,
  current_date - sample.days_ago, sample.closed_reason::public.closed_reason
from sample cross join person join public.jobs on jobs.url_key = 'sample/' || sample.key
where sample.stage is not null;

insert into public.events (user_id, application_id, type, title, happens_at, ends_at, has_time, url)
select person.id, applications.id, step.type::public.event_type, step.title,
  current_date + step.after, current_date + step.after + step.length, step.has_time, step.url
from (values
  ('a7', 'interview', 'Interview with the team', interval '3 days 18 hours',
    interval '45 minutes', true, 'https://meet.example.com/harvest-moon'),
  ('a6', 'test', 'Deliver the technical test', interval '6 days 23 hours', null, false, '')
) as step (key, type, title, after, length, has_time, url)
cross join person
join public.jobs on jobs.url_key = 'sample/' || step.key
join public.applications on applications.job_id = jobs.id and applications.user_id = person.id;

commit;
\echo 'Done. Log in as demo@example.com.'
