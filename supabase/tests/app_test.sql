-- The views and actions of the web app. Run with: supabase test db

begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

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
select throws_ok('select * from public.upcoming_events', '42501', null,
  'a visitor cannot read upcoming_events');
select throws_ok($$select public.decide_job(1, 'liked')$$, '42501', null,
  'a visitor cannot decide');
select throws_ok($$select public.set_application_status(1, 'offer')$$, '42501', null,
  'a visitor cannot change a status');

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000a"}';
select results_eq('select title from public.my_jobs order by title', array['Ana 1', 'Ana 2'],
  'the view shows only her jobs');
select is_empty('select * from public.upcoming_events', 'she does not see the interview of Beto');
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
select lives_ok($$select public.set_application_status(
  (select application_id from public.my_jobs where title = 'Ana 1'),
  'closed', 'rejected_by_company')$$, 'she closes it with a reason');
select lives_ok($$select public.set_application_status(
  (select application_id from public.my_jobs where title = 'Ana 1'), 'interview')$$,
  'she can reopen it');
select is((select closed_reason from public.applications), null, 'reopening clears the reason');

select * from finish();
rollback;
