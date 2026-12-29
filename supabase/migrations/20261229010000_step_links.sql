-- A step can have a link, such as the video call of an interview.
alter table public.events
  add column url text not null default '' check (url = '' or url like 'https://%'),
  add constraint events_length check (length(title) <= 200 and length(url) <= 2000);

create or replace view public.next_steps with (security_invoker = true) as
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
  company.name as company,
  events.url
from public.events
join public.applications on applications.id = events.application_id
join public.jobs on jobs.id = applications.job_id
left join public.companies company on company.id = jobs.company_id
where events.type in ('interview', 'test', 'deadline', 'other')
  and events.done_at is null
  and applications.status <> 'closed';
