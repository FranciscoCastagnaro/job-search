-- When the person applied, to see how long they have been waiting.

create or replace view public.my_jobs with (security_invoker = true) as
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
  applications.updated_at as application_updated_at,
  applications.applied_on
from public.matches
join public.jobs on jobs.id = matches.job_id
left join public.companies company on company.id = jobs.company_id
left join public.companies via on via.id = jobs.via_company_id
left join public.applications
  on applications.user_id = matches.user_id and applications.job_id = matches.job_id;

-- The database uses UTC: at 21:00 in Buenos Aires, its date is already tomorrow. So the browser
-- says which day it is for the person. It can only be one day away: anything else is a mistake.
create function public.day_of_person(p_today date) returns date
language sql stable set search_path = '' as $$
  select case when abs(p_today - current_date) <= 1 then p_today else current_date end;
$$;
revoke execute on function public.day_of_person(date) from public, anon;
grant execute on function public.day_of_person(date) to authenticated;

-- The same functions as before, with p_today. A new parameter needs a new function.
drop function public.set_application_status(
  bigint, public.application_status, public.closed_reason);
create function public.set_application_status(
  p_application_id bigint,
  p_status public.application_status,
  p_closed_reason public.closed_reason default null,
  p_today date default current_date
) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  update public.applications
  set
    status = p_status,
    closed_reason = p_closed_reason,
    applied_on = case
      when p_status in ('sent', 'test', 'interview', 'offer') then coalesce(applied_on, public.day_of_person(p_today))
      else applied_on
    end
  where id = p_application_id and user_id = auth.uid();
  if not found then
    raise exception 'application % is not yours', p_application_id using errcode = 'P0002';
  end if;
end;
$$;

drop function public.add_own_job(
  text, text, text, text, text, text, public.application_status);
create function public.add_own_job(
  p_url text,
  p_url_key text,
  p_source text,
  p_fingerprint text,
  p_title text,
  p_company text,
  p_status public.application_status default 'to_send',
  p_today date default current_date
) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  my_company_id bigint;
  my_job_id bigint;
  my_application_id bigint;
begin
  if me is null then
    raise exception 'log in first' using errcode = '42501';
  end if;
  if p_status = 'closed' or trim(p_url_key) = '' or trim(p_title) = '' or trim(p_company) = ''
    or length(p_url) > 2000 or length(p_url_key) > 2000 or length(p_source) > 200
    or length(p_fingerprint) > 500 or length(p_title) > 200 or length(p_company) > 200 then
    raise exception 'the job is not valid' using errcode = '22023';
  end if;

  select id into my_job_id from public.jobs where url_key = p_url_key;
  if my_job_id is null then
    insert into public.companies (name) values (trim(p_company))
    on conflict (lower(name)) do nothing;
    select id into my_company_id from public.companies where lower(name) = lower(trim(p_company));
    insert into public.jobs (company_id, title, url, url_key, source, fingerprint)
    values (my_company_id, trim(p_title), p_url, p_url_key, p_source, p_fingerprint)
    returning id into my_job_id;
  end if;

  insert into public.matches (user_id, job_id, decision, decided_at)
  values (me, my_job_id, 'liked', now())
  on conflict (user_id, job_id) do update set decision = 'liked';

  -- An application that already exists stays in its stage.
  insert into public.applications (user_id, job_id, status, applied_on)
  values (me, my_job_id, p_status, case when p_status <> 'to_send' then public.day_of_person(p_today) end)
  on conflict (user_id, job_id) do nothing;
  select id into my_application_id from public.applications
  where user_id = me and job_id = my_job_id;
  return my_application_id;
end;
$$;

revoke execute on function
  public.set_application_status(bigint, public.application_status, public.closed_reason, date),
  public.add_own_job(text, text, text, text, text, text, public.application_status, date)
from public, anon;
grant execute on function
  public.set_application_status(bigint, public.application_status, public.closed_reason, date),
  public.add_own_job(text, text, text, text, text, text, public.application_status, date)
to authenticated;
