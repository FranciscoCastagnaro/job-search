-- Two invented people, Ana and Beto, try to reach each other's data.
-- Run with: supabase test db

begin;
create extension if not exists pgtap with schema extensions;
select plan(37);

-- Data, created as the administrator -----------------------------------------------------------

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'ana@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'beto@example.com');
insert into public.companies (name) values ('Acme'), ('Recruiter'), ('Hidden Inc');
insert into public.jobs (company_id, via_company_id, title, url, url_key, fingerprint)
select company.id, recruiter.id, item.title, 'https://x.com/' || item.key, item.key, item.key
from (values
  ('ana', 'Job for Ana', 'Acme', 'Recruiter'),
  ('beto', 'Job for Beto', 'Hidden Inc', null)
) as item (key, title, company, recruiter)
join public.companies company on company.name = item.company
left join public.companies recruiter on recruiter.name = item.recruiter;
insert into public.matches (user_id, job_id)
select '00000000-0000-0000-0000-00000000000a'::uuid, id from public.jobs where url_key = 'ana'
union all
select '00000000-0000-0000-0000-00000000000b'::uuid, id from public.jobs where url_key = 'beto';
insert into public.cvs (user_id, name, content, is_active) values
  ('00000000-0000-0000-0000-00000000000a', 'Ana CV', 'Django', true),
  ('00000000-0000-0000-0000-00000000000b', 'Beto CV', 'React', true);
insert into public.search_targets (user_id, goal, country) values
  ('00000000-0000-0000-0000-00000000000b', 'Frontend', 'AR');
insert into public.applications (user_id, job_id, status)
select user_id, job_id, 'sent' from public.matches;
insert into public.notes (user_id, application_id, body)
select user_id, id, 'private' from public.applications;
insert into public.contacts (user_id, application_id, name)
select user_id, id, 'Someone' from public.applications;
insert into public.agent_runs (user_id, kind, model, spending_limit) values
  ('00000000-0000-0000-0000-00000000000b', 'search', 'model', 2);
insert into public.job_boards (url) values ('https://jobs.example.com/acme');

-- What Ana will try to touch. Temporary tables, because she cannot see these ids herself.
create temporary table beto on commit drop as
select job_id, id as application_id, (select id from public.cvs where name = 'Beto CV') as cv_id
from public.applications where user_id = '00000000-0000-0000-0000-00000000000b';
grant select on beto to authenticated;

-- Every table ----------------------------------------------------------------------------------

select is_empty(
  $$select tablename from pg_tables where schemaname = 'public' and not rowsecurity$$,
  'every table has RLS on');
select is_empty(
  $$select table_name, privilege_type from information_schema.role_table_grants
    where table_schema = 'public' and grantee = 'anon'$$,
  'a visitor has no permission on any table');

-- A visitor without login ------------------------------------------------------------------------

set local role anon;
select throws_ok('select * from public.jobs', '42501', null, 'a visitor cannot read jobs');
select throws_ok('select * from public.cvs', '42501', null, 'a visitor cannot read CVs');
select throws_ok('select * from public.matches', '42501', null, 'a visitor cannot read matches');
select throws_ok('select * from public.applications', '42501', null,
  'a visitor cannot read applications');
select throws_ok('select * from public.notes', '42501', null, 'a visitor cannot read notes');
select throws_ok($$update public.applications set next_step = 'x'$$, '42501', null,
  'a visitor cannot change applications');
select throws_ok('delete from public.notes', '42501', null, 'a visitor cannot delete notes');

-- Ana reads --------------------------------------------------------------------------------------

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000a"}';
select results_eq('select title from public.jobs', array['Job for Ana'], 'she sees only her job');
select results_eq('select name from public.companies order by name', array['Acme', 'Recruiter'],
  'she sees only the companies of her job');
select results_eq('select name from public.cvs', array['Ana CV'], 'she sees only her CV');
select is((select count(*) from public.matches), 1::bigint, 'she sees only her match');
select is((select count(*) from public.applications), 1::bigint, 'she sees only her application');
select is((select count(*) from public.events), 1::bigint, 'she sees only her history');
select is((select count(*) from public.notes), 1::bigint, 'she sees only her notes');
select is((select count(*) from public.contacts), 1::bigint, 'she sees only her contacts');
select is_empty('select * from public.search_targets', 'she does not see the target of Beto');
select is_empty('select * from public.agent_runs', 'she does not see the runs of Beto');
select throws_ok('select * from public.job_boards', '42501', null, 'the boards are internal');

-- Ana attacks ------------------------------------------------------------------------------------

select is_empty($$update public.notes set body = 'hacked' where body = 'private'
  and application_id = (select application_id from beto) returning id$$,
  'she cannot change the notes of Beto');
select is_empty($$delete from public.applications
  where id = (select application_id from beto) returning id$$,
  'she cannot delete the application of Beto');
select throws_ok($$insert into public.cvs (user_id, name, content)
  values ('00000000-0000-0000-0000-00000000000b', 'Fake', 'Fake')$$, '42501', null,
  'she cannot create data in the name of Beto');
select throws_ok($$update public.cvs set user_id = '00000000-0000-0000-0000-00000000000b'$$,
  '42501', null, 'she cannot give her data to Beto');
select throws_ok($$insert into public.notes (application_id, body)
  select application_id, 'hello' from beto$$, '23503', null,
  'she cannot add a note to the application of Beto');
select throws_ok($$insert into public.applications (job_id) select job_id from beto$$,
  '23503', null, 'she cannot apply to a job she was not matched with');
select throws_ok($$update public.applications set cv_id = (select cv_id from beto)$$,
  '23503', null, 'she cannot use the CV of Beto');
select throws_ok($$update public.matches set fit = 'high'$$, '42501', null,
  'she cannot change an evaluation');
select throws_ok($$insert into public.matches (user_id, job_id)
  select '00000000-0000-0000-0000-00000000000a', job_id from beto$$, '42501', null,
  'she cannot give herself access to a job');
select throws_ok($$update public.jobs set title = 'x'$$, '42501', null, 'she cannot change jobs');

-- Ana uses the app -------------------------------------------------------------------------------

select lives_ok($$update public.matches set decision = 'liked', decision_reason = 'Django'$$,
  'she can decide');
select isnt((select decided_at from public.matches), null, 'the date of the decision is saved');
select lives_ok($$update public.applications set status = 'interview'$$,
  'she can change the status');
select results_eq(
  $$select title from public.events where type = 'status_change' order by id$$,
  array['sent', 'sent -> interview'], 'the history writes itself');
select throws_ok($$update public.applications set status = 'closed'$$, '23514', null,
  'closing needs a reason');

-- Deleting a person ------------------------------------------------------------------------------

reset role;
delete from auth.users where email = 'beto@example.com';
select is(
  (select count(*) from public.cvs) + (select count(*) from public.applications)
    + (select count(*) from public.notes) + (select count(*) from public.contacts)
    + (select count(*) from public.matches) + (select count(*) from public.agent_runs)
    + (select count(*) from public.search_targets),
  5::bigint, 'deleting Beto deletes all his data and none of the data of Ana');
select is((select count(*) from public.jobs), 2::bigint, 'the shared jobs stay');

select * from finish();
rollback;
