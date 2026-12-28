-- Next steps: what comes next in each application, written by the person in the app.
--
-- They are rows of events, so the history of an application stays in one place.

alter table public.events
  add column done_at timestamptz,
  -- False when only the day is known, such as "deliver the test on Friday".
  add column has_time boolean not null default true;

drop view public.upcoming_events;

create view public.next_steps with (security_invoker = true) as
select
  events.id as step_id,
  events.application_id,
  events.title,
  events.happens_at,
  events.ends_at,
  events.has_time,
  -- Without an end, a step gets one hour before the app asks how it went.
  coalesce(
    events.ends_at,
    events.happens_at + case when events.has_time then interval '1 hour' else interval '0' end
  ) < now() as is_past,
  jobs.title as job_title,
  company.name as company
from public.events
join public.applications on applications.id = events.application_id
join public.jobs on jobs.id = applications.job_id
left join public.companies company on company.id = jobs.company_id
where events.type in ('interview', 'test', 'deadline', 'other')
  and events.done_at is null
  and applications.status <> 'closed';

revoke all on public.next_steps from anon, authenticated;
grant select on public.next_steps to authenticated, service_role;
