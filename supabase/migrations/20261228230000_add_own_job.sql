-- A person adds a job they found themselves.
--
-- Jobs are shared data that people cannot write, so this function does it for them. It runs with
-- the permissions of its owner (security definer), so it checks everything itself.
--
-- If the job is already here, the person gets that one, and its data does not change. Before the
-- app is open to other people: the agents must check these jobs before showing them to anyone
-- else, because the title and the company are whatever the person wrote.
create function public.add_own_job(
  p_url text,
  p_url_key text,
  p_source text,
  p_fingerprint text,
  p_title text,
  p_company text,
  p_status public.application_status default 'to_send'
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
  values (me, my_job_id, p_status, case when p_status <> 'to_send' then current_date end)
  on conflict (user_id, job_id) do nothing;
  select id into my_application_id from public.applications
  where user_id = me and job_id = my_job_id;
  return my_application_id;
end;
$$;

revoke execute on function public.add_own_job(
  text, text, text, text, text, text, public.application_status) from public, anon;
grant execute on function public.add_own_job(
  text, text, text, text, text, text, public.application_status) to authenticated;
