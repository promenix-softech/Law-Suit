-- Document worker queue, hardening before the worker first runs on a server (ADR 0003):
--  1. Lease: a long job (OCR of many annexures) outlived the 15-minute stale window and would have
--     been handed out twice. The worker now renews its lease while it works, and a worker that lost
--     its lease can no longer complete or fail the job.
--  2. A job whose worker died on its third attempt stayed "running" for ever and, through the
--     one-active-job indexes, blocked the case from ever queueing another. It is closed as failed.
--     Same for bulk-intake batches.
--  3. Retries wait (1, then 4 minutes) instead of burning all three attempts within seconds, and a
--     failure that a retry cannot cure (an annexure too long, no court chosen) fails at once.
--  4. A worker that is being shut down hands its job back without using up an attempt.
-- All functions stay service-role only. Callers that leave the new arguments out behave as before.

alter table public.doc_jobs add column run_after timestamptz not null default now();

-- Signed-in users never choose when a job runs (a far-future date would block the case).
create or replace function public.doc_jobs_run_after() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.run_after := now();
  return new;
end $$;
revoke execute on function public.doc_jobs_run_after() from public, anon, authenticated;
create trigger doc_jobs_run_after before insert on public.doc_jobs
for each row execute function public.doc_jobs_run_after();

-- ---------------------------------------------------------------- doc_jobs
create or replace function public.claim_doc_job() returns setof public.doc_jobs
language plpgsql security definer set search_path = '' as $$
begin
  update public.doc_jobs
     set status = 'failed', locked_at = null, error = 'The document server stopped while working on this. Please try again.'
   where status = 'running' and attempts >= 3 and locked_at < now() - interval '15 minutes';

  return query
  update public.doc_jobs j
     set status = 'running', attempts = j.attempts + 1, locked_at = now(), error = null
   where j.id = (
     select q.id from public.doc_jobs q
      where (q.status = 'queued' and q.run_after <= now())
         or (q.status = 'running' and q.locked_at < now() - interval '15 minutes' and q.attempts < 3)
      order by q.created_at
      for update skip locked
      limit 1)
  returning j.*;
end $$;

-- True while the caller still holds the job.
create function public.heartbeat_doc_job(job_id uuid, p_attempt int) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.doc_jobs set locked_at = now()
   where id = job_id and status = 'running' and attempts = p_attempt;
  return found;
end $$;

drop function public.complete_doc_job(uuid, text, jsonb);
create function public.complete_doc_job(job_id uuid, out_path text, meta jsonb, p_attempt int default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  j public.doc_jobs;
begin
  select * into j from public.doc_jobs
   where id = job_id and status = 'running' and (p_attempt is null or attempts = p_attempt) for update;
  if not found then raise exception 'job is not running'; end if;
  if not public.path_in_case(out_path, j.org_id, j.case_id) then
    raise exception 'output path outside the case folder';
  end if;
  update public.doc_jobs
     set status = 'done', output_path = out_path, output_meta = coalesce(meta, '{}'), locked_at = null
   where id = job_id;
  if j.kind = 'draft_pdf' then
    update public.draft_versions set pdf_path = out_path
     where id = (j.payload ->> 'draft_version_id')::uuid;
  end if;
end $$;

drop function public.fail_doc_job(uuid, text);
create function public.fail_doc_job(job_id uuid, err text, p_attempt int default null, p_retry boolean default true)
returns void language sql security definer set search_path = '' as $$
  update public.doc_jobs
     set status = case when attempts >= 3 or not p_retry then 'failed' else 'queued' end,
         run_after = now() + make_interval(mins => attempts * attempts),
         error = left(err, 500), locked_at = null
   where id = job_id and status = 'running' and (p_attempt is null or attempts = p_attempt)
$$;

-- Shutdown: back to the queue at once, the interrupted attempt is not counted.
create function public.release_doc_job(job_id uuid, p_attempt int) returns void
language sql security definer set search_path = '' as $$
  update public.doc_jobs
     set status = 'queued', attempts = greatest(attempts - 1, 0), run_after = now(), locked_at = null
   where id = job_id and status = 'running' and attempts = p_attempt
$$;

-- ---------------------------------------------------------------- batches
create or replace function public.claim_batch() returns setof public.batches
language plpgsql security definer set search_path = '' as $$
begin
  update public.batches
     set status = 'failed', locked_at = null, error = 'The document server stopped while working on this. Please upload the scan again.'
   where status in ('splitting', 'applying') and attempts >= 3 and locked_at < now() - interval '30 minutes';

  return query
  update public.batches b
     set status = case when b.status = 'uploaded' then 'splitting' else b.status end,
         attempts = b.attempts + 1, locked_at = now()
   where b.id = (
     select q.id from public.batches q
      where q.attempts < 3
        and ((q.status in ('uploaded', 'applying') and (q.locked_at is null or q.locked_at < now() - interval '30 minutes'))
             or (q.status = 'splitting' and q.locked_at < now() - interval '30 minutes'))
      order by q.created_at
      for update skip locked
      limit 1)
  returning b.*;
end $$;

create function public.heartbeat_batch(p_batch uuid, p_attempt int) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.batches set locked_at = now()
   where id = p_batch and status in ('splitting', 'applying') and attempts = p_attempt;
  return found;
end $$;

create function public.release_batch(p_batch uuid, p_attempt int) returns void
language sql security definer set search_path = '' as $$
  update public.batches
     set status = case when status = 'splitting' then 'uploaded' else status end,
         attempts = greatest(attempts - 1, 0), locked_at = null
   where id = p_batch and status in ('splitting', 'applying') and attempts = p_attempt
$$;

-- ---------------------------------------------------------------- audit
-- A renewed lease is not an event worth keeping for ever (one row a minute per running job).
drop trigger doc_jobs_audit on public.doc_jobs;
create trigger doc_jobs_audit after insert or delete on public.doc_jobs
for each row execute function public.audit_row();
create trigger doc_jobs_audit_update after update on public.doc_jobs for each row
when ((to_jsonb(old) - 'locked_at' - 'updated_at') is distinct from (to_jsonb(new) - 'locked_at' - 'updated_at'))
execute function public.audit_row();

drop trigger batches_audit on public.batches;
create trigger batches_audit after insert or delete on public.batches
for each row execute function public.audit_row();
create trigger batches_audit_update after update on public.batches for each row
when ((to_jsonb(old) - 'locked_at' - 'updated_at') is distinct from (to_jsonb(new) - 'locked_at' - 'updated_at'))
execute function public.audit_row();

-- ---------------------------------------------------------------- privileges
revoke execute on function public.claim_doc_job() from public, anon, authenticated;
revoke execute on function public.heartbeat_doc_job(uuid, int) from public, anon, authenticated;
revoke execute on function public.complete_doc_job(uuid, text, jsonb, int) from public, anon, authenticated;
revoke execute on function public.fail_doc_job(uuid, text, int, boolean) from public, anon, authenticated;
revoke execute on function public.release_doc_job(uuid, int) from public, anon, authenticated;
revoke execute on function public.claim_batch() from public, anon, authenticated;
revoke execute on function public.heartbeat_batch(uuid, int) from public, anon, authenticated;
revoke execute on function public.release_batch(uuid, int) from public, anon, authenticated;
grant execute on function public.claim_doc_job() to service_role;
grant execute on function public.heartbeat_doc_job(uuid, int) to service_role;
grant execute on function public.complete_doc_job(uuid, text, jsonb, int) to service_role;
grant execute on function public.fail_doc_job(uuid, text, int, boolean) to service_role;
grant execute on function public.release_doc_job(uuid, int) to service_role;
grant execute on function public.claim_batch() to service_role;
grant execute on function public.heartbeat_batch(uuid, int) to service_role;
grant execute on function public.release_batch(uuid, int) to service_role;
