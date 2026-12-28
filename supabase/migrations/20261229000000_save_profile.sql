-- My profile: the CV and the work the person wants. The agents need both.

-- The agents pay for each letter they read, so the texts have a limit.
alter table public.cvs add constraint cvs_content_length check (length(content) <= 50000);
alter table public.search_targets add constraint search_targets_length check (
  length(goal) <= 2000 and length(location) <= 200 and length(min_salary) <= 100
  and cardinality(exclude) <= 30 and length(array_to_string(exclude, '')) <= 3000
);

-- Saves both or nothing. A different CV is added as a new one: the applications keep the CV that
-- was used for each of them.
create function public.save_profile(
  p_cv_name text,
  p_cv text,
  p_goal text,
  p_country text,
  p_location text default '',
  p_min_salary text default '',
  p_exclude text[] default '{}'
) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  insert into public.search_targets (user_id, goal, country, location, min_salary, exclude)
  values (me, p_goal, p_country, p_location, p_min_salary, p_exclude)
  on conflict (user_id) do update set
    goal = excluded.goal,
    country = excluded.country,
    location = excluded.location,
    min_salary = excluded.min_salary,
    exclude = excluded.exclude;

  if not exists (
    select from public.cvs where user_id = me and is_active and content = p_cv
  ) then
    update public.cvs set is_active = false where user_id = me and is_active;
    insert into public.cvs (user_id, name, content, is_active) values (me, p_cv_name, p_cv, true);
  end if;
end;
$$;

revoke execute on function public.save_profile(text, text, text, text, text, text, text[])
from public, anon;
grant execute on function public.save_profile(text, text, text, text, text, text, text[])
to authenticated;
