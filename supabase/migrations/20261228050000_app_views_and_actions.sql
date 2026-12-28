-- What the web app reads (views) and the changes that touch several tables (functions).
--
-- security_invoker makes a view obey the RLS of the person who reads it. Without it, a view
-- runs as its owner and would show everyone's rows.

create view public.my_jobs with (security_invoker = true) as
select
  jobs.id as job_id,
  jobs.title,
  company.name as company,
  via.name as via_company,
  jobs.location,
  jobs.salary,
  jobs.url,
  jobs.source,
  jobs.is_open,
  jobs.last_checked_at,
  matches.fit,
  matches.score,
  matches.reasons,
  matches.evaluation,
  matches.decision,
  matches.decision_reason,
  matches.created_at as found_at,
  applications.id as application_id,
  applications.status,
  applications.closed_reason,
  applications.next_step,
  applications.updated_at as application_updated_at
from public.matches
join public.jobs on jobs.id = matches.job_id
left join public.companies company on company.id = jobs.company_id
left join public.companies via on via.id = jobs.via_company_id
left join public.applications
  on applications.user_id = matches.user_id and applications.job_id = matches.job_id;

create view public.upcoming_events with (security_invoker = true) as
select
  events.id as event_id,
  events.type,
  events.title,
  events.details,
  events.happens_at,
  events.ends_at,
  applications.job_id,
  jobs.title as job_title,
  company.name as company
from public.events
join public.applications on applications.id = events.application_id
join public.jobs on jobs.id = applications.job_id
left join public.companies company on company.id = jobs.company_id
where events.type in ('interview', 'test', 'deadline')
  and coalesce(events.ends_at, events.happens_at) >= now()
  and applications.status <> 'closed';

revoke all on public.my_jobs, public.upcoming_events from anon, authenticated;
grant select on public.my_jobs, public.upcoming_events to authenticated, service_role;

-- Liking a job puts it in the list to apply. Changing one's mind takes it out, unless the
-- application was already sent: that history is not deleted.
create function public.decide_job(
  p_job_id bigint, p_decision public.decision, p_reason text default ''
) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  update public.matches
  set decision = p_decision, decision_reason = trim(p_reason)
  where user_id = me and job_id = p_job_id;
  if not found then
    raise exception 'job % is not in your list', p_job_id using errcode = 'P0002';
  end if;

  if p_decision = 'liked' then
    insert into public.applications (user_id, job_id) values (me, p_job_id)
    on conflict (user_id, job_id) do nothing;
  else
    delete from public.applications
    where user_id = me and job_id = p_job_id and status = 'to_send';
  end if;
end;
$$;

create function public.set_application_status(
  p_application_id bigint,
  p_status public.application_status,
  p_closed_reason public.closed_reason default null
) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  update public.applications
  set
    status = p_status,
    closed_reason = p_closed_reason,
    applied_on = case
      when p_status in ('sent', 'test', 'interview', 'offer') then coalesce(applied_on, current_date)
      else applied_on
    end
  where id = p_application_id and user_id = auth.uid();
  if not found then
    raise exception 'application % is not yours', p_application_id using errcode = 'P0002';
  end if;
end;
$$;

revoke execute on function
  public.decide_job(bigint, public.decision, text),
  public.set_application_status(bigint, public.application_status, public.closed_reason)
from public, anon;
grant execute on function
  public.decide_job(bigint, public.decision, text),
  public.set_application_status(bigint, public.application_status, public.closed_reason)
to authenticated;
