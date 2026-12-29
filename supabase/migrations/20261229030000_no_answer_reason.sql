-- Companies often never answer. It is not the same as saying no.
-- Alone in its file: Postgres does not let a new value be used where it is created.
alter type public.closed_reason add value 'no_answer' before 'unknown';
