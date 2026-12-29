-- The views and actions of the web app. Run with: supabase test db

begin;
create extension if not exists pgtap with schema extensions;
select plan(78);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'ana@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'beto@example.com');
insert into public.jobs (title, url, url_key, fingerprint) values
  ('Ana 1', 'https://x.com/1', 'test-ana-1', '1'), ('Ana 2', 'https://x.com/2', 'test-ana-2', '2'),
  ('Beto', 'https://x.com/3', 'test-beto', '3');
insert into public.matches (user_id, job_id)
select case when url_key = 'test-beto' then '00000000-0000-0000-0000-00000000000b'::uuid
  else '00000000-0000-0000-0000-00000000000a'::uuid end, id
from public.jobs where url_key like 'test-%';
insert into public.applications (user_id, job_id, status)
select user_id, job_id, 'sent' from public.matches
where user_id = '00000000-0000-0000-0000-00000000000b';
insert into public.events (user_id, application_id, type, title, happens_at)
select user_id, id, 'interview', 'Interview of Beto', now() + interval '1 day'
from public.applications where user_id = '00000000-0000-0000-0000-00000000000b';

create temporary table ids on commit drop as
select
  (select id from public.jobs where url_key = 'test-ana-1') as ana_1,
  (select id from public.jobs where url_key = 'test-beto') as beto,
  (select id from public.applications
    where user_id = '00000000-0000-0000-0000-00000000000b') as application_beto;
grant select on ids to authenticated, anon;

set local role anon;
select throws_ok('select * from public.my_jobs', '42501', null, 'a visitor cannot read my_jobs');
select throws_ok('select * from public.next_steps', '42501', null,
  'a visitor cannot read next_steps');
select throws_ok($$select public.decide_job(1, 'liked')$$, '42501', null,
  'a visitor cannot decide');
select throws_ok($$select public.set_application_status(1, 'offer')$$, '42501', null,
  'a visitor cannot change a status');

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000a"}';
select results_eq('select title from public.my_jobs order by title', array['Ana 1', 'Ana 2'],
  'the view shows only her jobs');
select is_empty('select * from public.next_steps', 'she does not see the interview of Beto');
select throws_ok($$select public.decide_job((select beto from ids), 'liked')$$, 'P0002', null,
  'she cannot decide on a job of Beto');
select throws_ok(
  $$select public.set_application_status((select application_beto from ids), 'offer')$$,
  'P0002', null, 'she cannot change the application of Beto');

select lives_ok($$select public.decide_job((select ana_1 from ids), 'liked', ' Django ')$$,
  'she likes a job');
select results_eq(
  $$select status::text, decision_reason from public.my_jobs where title = 'Ana 1'$$,
  $$values ('to_send', 'Django')$$, 'liking it puts it in the list to apply');
select lives_ok($$select public.decide_job((select ana_1 from ids), 'rejected', 'No')$$,
  'she changes her mind');
select is((select count(*) from public.applications), 0::bigint, 'it leaves the list to apply');

select public.decide_job((select ana_1 from ids), 'liked');
select lives_ok($$select public.set_application_status(
  (select application_id from public.my_jobs where title = 'Ana 1'), 'sent')$$, 'she applies');
select is((select applied_on from public.applications), current_date, 'the date is saved');
select public.decide_job((select ana_1 from ids), 'rejected', 'No');
select is((select count(*) from public.applications), 1::bigint,
  'an application already sent is not deleted');
update public.applications set applied_on = null;
select public.set_application_status(
  (select application_id from public.my_jobs where title = 'Ana 1'), 'sent', null,
  current_date - 1);
select is((select applied_on from public.my_jobs where title = 'Ana 1'), current_date - 1,
  'the day is the one of the person, not the one of the server');
select public.set_application_status(
  (select application_id from public.my_jobs where title = 'Ana 1'), 'test', null, current_date);
select is((select applied_on from public.applications), current_date - 1,
  'moving it later does not change the day');
update public.applications set applied_on = null;
select public.set_application_status(
  (select application_id from public.my_jobs where title = 'Ana 1'), 'sent', null, '1999-01-01');
select is((select applied_on from public.applications), current_date, 'an impossible day is ignored');
select lives_ok($$select public.set_application_status(
  (select application_id from public.my_jobs where title = 'Ana 1'), 'closed', 'no_answer')$$,
  'she closes it because they never answered');
select lives_ok($$select public.set_application_status(
  (select application_id from public.my_jobs where title = 'Ana 1'),
  'closed', 'rejected_by_company')$$, 'she closes it with a reason');
select lives_ok($$select public.set_application_status(
  (select application_id from public.my_jobs where title = 'Ana 1'), 'interview')$$,
  'she can reopen it');
select is((select closed_reason from public.applications), null, 'reopening clears the reason');

-- Next steps
insert into public.events (application_id, type, title, happens_at, has_time)
select application_id, 'interview', step.title, step.happens_at, step.has_time
from public.my_jobs, (values
  ('Tomorrow', now() + interval '1 day', true),
  ('Started 30 minutes ago', now() - interval '30 minutes', true),
  ('Two hours ago', now() - interval '2 hours', true),
  ('The day ended', now() - interval '1 minute', false)
) as step (title, happens_at, has_time)
where my_jobs.title = 'Ana 1';
select results_eq('select title, is_past from public.next_steps order by title',
  $$values ('Started 30 minutes ago', false), ('The day ended', true), ('Tomorrow', false),
    ('Two hours ago', true)$$, 'she sees her steps, and which ones have passed');
select is((select count(*) from public.next_steps where company is null and job_title = 'Ana 1'),
  4::bigint, 'each step says which job it is for');
update public.events set done_at = now() where title = 'Two hours ago';
select is_empty($$select from public.next_steps where title = 'Two hours ago'$$,
  'a step that is done leaves the list');
select isnt_empty($$select from public.events where title = 'Two hours ago'$$,
  'but it stays in the history');
select throws_ok($$insert into public.events (application_id, type, title, happens_at)
  values ((select application_beto from ids), 'other', 'x', now())$$, '23503', null,
  'she cannot add a step to an application of Beto');
select throws_ok($$insert into public.events (user_id, application_id, type, title, happens_at)
  values ('00000000-0000-0000-0000-00000000000b', (select application_beto from ids), 'other',
    'x', now())$$, '42501', null, 'not even saying she is Beto');
update public.events set done_at = now();
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-0000-0000-00000000000b"}', true);
select results_eq('select title from public.next_steps', array['Interview of Beto'],
  'she cannot mark a step of Beto as done');
select is((select count(*) from public.events where title = 'Tomorrow'), 0::bigint,
  'Beto does not see the steps of Ana');
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-0000-0000-00000000000a"}', true);
update public.events set done_at = null where title = 'Tomorrow';
select isnt_empty('select from public.next_steps', 'she undoes one');
select public.set_application_status(
  (select application_id from public.my_jobs where title = 'Ana 1'), 'closed', 'withdrawn');
select is_empty('select from public.next_steps', 'a closed application has no next steps');

-- Adding a job she found
select lives_ok($$select public.add_own_job('https://x.com/new', 'test-new', 'x.com', 'new',
  ' Backend ', ' Test Orchard ', 'interview')$$, 'she adds a job');
select results_eq(
  $$select company, status::text, decision::text, fit::text from public.my_jobs
    where title = 'Backend'$$,
  $$values ('Test Orchard', 'interview', 'liked', null)$$, 'it is in her applications');
select is(
  public.add_own_job('https://x.com/new', 'test-new', 'x.com', 'new', 'Other', 'Other', 'sent'),
  (select application_id from public.my_jobs where title = 'Backend'),
  'adding it again returns the same one');
select results_eq($$select title, status::text from public.my_jobs where url = 'https://x.com/new'$$,
  $$values ('Backend', 'interview')$$, 'and changes nothing in it');
select lives_ok($$select public.add_own_job('https://x.com/3', 'test-beto', 'x.com', '3',
  'Hacked', 'Hacked')$$, 'she adds a job that Beto has too');
select results_eq($$select title from public.my_jobs where url = 'https://x.com/3'$$,
  array['Beto'], 'she cannot change the title that Beto sees');
select is((select count(*) from public.applications where status = 'sent'), 0::bigint,
  'she gets her own application, not the one of Beto');
select throws_ok($$select public.add_own_job('http://x.com', 'k', 'x', 'f', 'T', 'C')$$, '23514',
  null, 'the link must be https');
select throws_ok($$select public.add_own_job('https://x.com', 'k', 'x', 'f', ' ', 'C')$$, '22023',
  null, 'the title is required');
select throws_ok(
  $$select public.add_own_job('https://x.com', 'k', 'x', 'f', repeat('x', 201), 'C')$$, '22023',
  null, 'the title has a limit');
select set_config('request.jwt.claims', '{}', true);
select throws_ok($$select public.add_own_job('https://x.com', 'k', 'x', 'f', 'T', 'C')$$, '42501',
  null, 'nobody without a user');
set local role anon;
select throws_ok($$select public.add_own_job('https://x.com', 'k', 'x', 'f', 'T', 'C')$$, '42501',
  null, 'a visitor cannot add jobs');

-- The day of an application
select throws_ok($$select public.set_application_status(1, 'sent', null, current_date)$$, '42501',
  null, 'a visitor cannot change a status with a date');
select throws_ok($$select public.day_of_person(current_date)$$, '42501', null,
  'a visitor has no functions');

-- My profile
select throws_ok($$select public.save_profile('cv.pdf', 'Django', 'Backend', 'AR')$$, '42501',
  null, 'a visitor cannot save a profile');
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-0000-0000-00000000000b"}', true);
select public.save_profile('beto.pdf', 'React', 'Frontend', 'ES');
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-0000-0000-00000000000a"}', true);
select lives_ok($$select public.save_profile('cv.pdf', 'Django', 'Backend', 'AR', 'Remote',
  '2,500 USD', array['On call'])$$, 'she saves her profile');
select results_eq(
  'select goal, country::text, location, min_salary, exclude from public.search_targets',
  $$values ('Backend', 'AR', 'Remote', '2,500 USD', array['On call'])$$, 'the target is saved');
select public.save_profile('cv.pdf', 'Django', 'AI engineer', 'AR');
select results_eq('select goal from public.search_targets', array['AI engineer'],
  'she changes what she wants');
select is((select count(*) from public.cvs), 1::bigint, 'the same CV is not saved twice');
select public.save_profile('new.pdf', 'Django and Go', 'AI engineer', 'AR');
select results_eq('select name, is_active from public.cvs order by id',
  $$values ('cv.pdf', false), ('new.pdf', true)$$, 'a new CV is the active one, the old one stays');
select throws_ok($$select public.save_profile('big.pdf', repeat('x', 50001), 'Other', 'AR')$$,
  '23514', null, 'a CV has a limit');
select results_eq('select goal from public.search_targets', array['AI engineer'],
  'if the CV fails, the target does not change either');
select throws_ok($$select public.save_profile('cv.pdf', 'Django', 'Backend', 'ar')$$, '23514',
  null, 'the country is two capital letters');
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-0000-0000-00000000000b"}', true);
select results_eq(
  'select cvs.content, goal from public.cvs join public.search_targets using (user_id)',
  $$values ('React', 'Frontend')$$, 'the profile of Beto did not change');

-- The link of a step
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-0000-0000-00000000000a"}', true);
insert into public.events (application_id, type, title, happens_at, url)
select application_id, 'interview', 'Call', now() + interval '1 day', 'https://meet.example.com/1'
from public.my_jobs where title = 'Backend';
select results_eq($$select url from public.next_steps where title = 'Call'$$,
  array['https://meet.example.com/1'], 'a step shows its link');
select throws_ok($$update public.events set url = 'javascript:alert(1)' where title = 'Call'$$,
  '23514', null, 'the link must be https');

-- Running the agents
select lives_ok('select public.start_search(3)', 'she starts a search');
select results_eq('select status::text, spending_limit from public.agent_runs',
  $$values ('waiting', 3::numeric)$$, 'it waits for the worker');
select throws_ok('select public.start_search(3)', '23505', null, 'only one at a time');
select throws_ok('select public.start_search(100)', '22023', null, 'the spending has a maximum');
select throws_ok('select public.start_search(null)', '22023', null, 'and it is required');
select throws_ok($$update public.agent_runs set spending_limit = 100$$, '42501', null,
  'she cannot raise the limit by herself');
select throws_ok($$insert into public.agent_runs (user_id, kind, model, spending_limit)
  values ('00000000-0000-0000-0000-00000000000a', 'search', '', 100)$$, '42501', null,
  'she cannot create a run without the function');
select throws_ok($$insert into public.worker default values$$, '42501', null,
  'she cannot pretend to be the worker');
select is((select is_on from public.worker_status), false, 'the worker is off')
where not exists (select from public.worker)
union all
select pass('the worker of this computer has been on')
where exists (select from public.worker);

select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-0000-0000-00000000000b"}', true);
select is_empty('select * from public.agent_runs', 'Beto does not see her search');
select public.stop_search();
reset role;
select is((select status::text from public.agent_runs
  where user_id = '00000000-0000-0000-0000-00000000000a'), 'waiting', 'Beto cannot stop it');

insert into public.agent_log (run_id, user_id, agent, kind, text)
select id, user_id, 'search', 'query', 'django remote' from public.agent_runs
where user_id = '00000000-0000-0000-0000-00000000000a';
update public.agent_runs set status = 'running', spent = 0.5
where user_id = '00000000-0000-0000-0000-00000000000a';
set local role authenticated;
select is_empty('select * from public.agent_log', 'Beto does not see what her agents do');
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-0000-0000-00000000000a"}', true);
select results_eq('select text from public.agent_log', array['django remote'], 'she sees it');
select throws_ok('delete from public.agent_log', '42501', null, 'she cannot change the log');
select public.stop_search();
select results_eq('select status::text, stop_requested from public.agent_runs',
  $$values ('running', true)$$, 'stopping a running search asks the worker');

reset role;
update public.agent_runs set status = 'done'
where user_id = '00000000-0000-0000-0000-00000000000a';
insert into public.agent_runs (user_id, kind, model, spending_limit, spent, status)
select '00000000-0000-0000-0000-00000000000a', 'search', '', 1, 0.5, 'done'
from generate_series(1, 3);
insert into public.agent_runs (user_id, kind, model, spending_limit, spent, status)
values ('00000000-0000-0000-0000-00000000000a', 'evaluation', '', 1, 0.5, 'done');
set local role authenticated;
select lives_ok('select public.start_search(1)', 'only searches count for the daily limit');
select public.stop_search();
reset role;
insert into public.agent_runs (user_id, kind, model, spending_limit, spent, status)
values ('00000000-0000-0000-0000-00000000000a', 'search', '', 1, 0.5, 'done');
set local role authenticated;
select throws_ok('select public.start_search(1)', '54000', null, 'five searches in one day');
select set_config('request.jwt.claims', '{}', true);
select throws_ok('select public.start_search(1)', '42501', null, 'nobody without a user starts');
set local role anon;
select throws_ok('select public.start_search(1)', '42501', null, 'a visitor cannot start');
select throws_ok('select public.stop_search()', '42501', null, 'a visitor cannot stop');

reset role;
select * from finish();
rollback;
