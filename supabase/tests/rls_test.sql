-- RLS + constraint tests. Run with scripts/test-db.sh. Synthetic data only.
\set ON_ERROR_STOP on

-- ---------------------------------------------------------------- fixtures (as superuser)
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@example.test'),
  ('00000000-0000-0000-0000-0000000000d1', 'drafter1@example.test'),
  ('00000000-0000-0000-0000-0000000000d2', 'drafter2@example.test'),
  ('00000000-0000-0000-0000-0000000000a1', 'approver@example.test'),
  ('00000000-0000-0000-0000-0000000000f1', 'field@example.test'),
  ('00000000-0000-0000-0000-0000000000b9', 'other-org@example.test');

insert into public.organizations (id, name) values
  ('11111111-1111-1111-1111-111111111111', 'Demo Advocates'),
  ('22222222-2222-2222-2222-222222222222', 'Other Office');

insert into public.profiles (id, org_id, full_name) values
  ('00000000-0000-0000-0000-00000000000a', '11111111-1111-1111-1111-111111111111', 'Admin'),
  ('00000000-0000-0000-0000-0000000000d1', '11111111-1111-1111-1111-111111111111', 'Drafter One'),
  ('00000000-0000-0000-0000-0000000000d2', '11111111-1111-1111-1111-111111111111', 'Drafter Two'),
  ('00000000-0000-0000-0000-0000000000a1', '11111111-1111-1111-1111-111111111111', 'Approver'),
  ('00000000-0000-0000-0000-0000000000f1', '11111111-1111-1111-1111-111111111111', 'Field'),
  ('00000000-0000-0000-0000-0000000000b9', '22222222-2222-2222-2222-222222222222', 'Outsider');

insert into public.user_roles (user_id, org_id, role) values
  ('00000000-0000-0000-0000-00000000000a', '11111111-1111-1111-1111-111111111111', 'admin'),
  ('00000000-0000-0000-0000-0000000000d1', '11111111-1111-1111-1111-111111111111', 'drafter'),
  ('00000000-0000-0000-0000-0000000000d2', '11111111-1111-1111-1111-111111111111', 'drafter'),
  ('00000000-0000-0000-0000-0000000000a1', '11111111-1111-1111-1111-111111111111', 'approver'),
  ('00000000-0000-0000-0000-0000000000f1', '11111111-1111-1111-1111-111111111111', 'field'),
  ('00000000-0000-0000-0000-0000000000b9', '22222222-2222-2222-2222-222222222222', 'admin');

insert into public.cases (id, org_id, case_no_internal, assigned_drafter, created_by) values
  ('c0000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'CS-1',
   '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-00000000000a'),
  ('c0000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'CS-2',
   '00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-00000000000a');

insert into public.tasks (org_id, case_id, assignee_id, role, kind) values
  ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000002',
   '00000000-0000-0000-0000-0000000000f1', 'field', 'notary');

insert into public.drafts (id, org_id, case_id, doc_kind, language, created_by, status) values
  ('d0000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111',
   'c0000000-0000-0000-0000-000000000001', 'plaint', 'en', '00000000-0000-0000-0000-0000000000d1', 'in_approval');
update public.cases set status = 'in_approval' where id = 'c0000000-0000-0000-0000-000000000001';

create or replace function pg_temp.act_as(u text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', u, true);
  execute 'set local role authenticated';
end $$;

create or replace function pg_temp.expect(cond boolean, msg text) returns void language plpgsql as $$
begin
  if not cond then raise exception 'FAIL: %', msg; end if;
  raise notice 'ok - %', msg;
end $$;

-- ---------------------------------------------------------------- tests
begin;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');
select pg_temp.expect((select count(*) from public.cases) = 1, 'drafter sees only assigned case');
select pg_temp.expect((select count(*) from public.cases where case_no_internal = 'CS-2') = 0,
                      'drafter cannot read another drafter''s case');
rollback;

begin;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect((select count(*) from public.cases) = 2, 'admin sees all org cases');
rollback;

begin;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b9');
select pg_temp.expect((select count(*) from public.cases) = 0, 'other org sees no cases');
select pg_temp.expect((select count(*) from public.organizations) = 1, 'other org sees only own org');
rollback;

begin;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f1');
select pg_temp.expect((select count(*) from public.tasks) = 1, 'field sees own task');
select pg_temp.expect((select count(*) from public.cases) = 1, 'field sees only case with own task');
select pg_temp.expect((select count(*) from public.drafts) = 0, 'field sees no drafts of other cases');
rollback;

-- maker-checker: drafter1 holds approver role too, still cannot approve own draft
insert into public.user_roles (user_id, org_id, role) values
  ('00000000-0000-0000-0000-0000000000d1', '11111111-1111-1111-1111-111111111111', 'approver');

do $$
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', true);
  set local role authenticated;
  begin
    insert into public.approvals (org_id, draft_id, decision)
    values ('11111111-1111-1111-1111-111111111111', 'd0000000-0000-0000-0000-000000000001', 'approved');
    raise exception 'FAIL: author approved own draft';
  exception when check_violation then
    raise notice 'ok - approver cannot approve own draft';
  end;
  reset role;
end $$;

do $$
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', true);
  set local role authenticated;
  begin
    insert into public.approvals (org_id, draft_id, decision)
    values ('11111111-1111-1111-1111-111111111111', 'd0000000-0000-0000-0000-000000000001', 'approved');
    raise exception 'FAIL: non-approver approved';
  exception when insufficient_privilege then
    raise notice 'ok - drafter without approver role cannot approve';
  end;
  reset role;
end $$;

-- the author cannot mark their own draft approved by a direct update
do $$
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', true);
  set local role authenticated;
  begin
    update public.drafts set status = 'approved' where id = 'd0000000-0000-0000-0000-000000000001';
    raise exception 'FAIL: draft approved by direct update';
  exception when insufficient_privilege then
    raise notice 'ok - draft cannot be approved by direct update';
  end;
  reset role;
end $$;

begin;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
insert into public.approvals (org_id, draft_id, decision)
values ('11111111-1111-1111-1111-111111111111', 'd0000000-0000-0000-0000-000000000001', 'approved');
select pg_temp.expect(true, 'independent approver can approve');
commit;

select pg_temp.expect(
  (select status from public.drafts where id = 'd0000000-0000-0000-0000-000000000001') = 'approved',
  'approval marks the draft approved');
select pg_temp.expect(
  (select status from public.cases where id = 'c0000000-0000-0000-0000-000000000001') = 'approved',
  'approved plaint moves the case to approved');

do $$
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
  set local role authenticated;
  begin
    insert into public.approvals (org_id, draft_id, decision)
    values ('11111111-1111-1111-1111-111111111111', 'd0000000-0000-0000-0000-000000000001', 'returned');
    raise exception 'FAIL: decision accepted on a draft not awaiting approval';
  exception when check_violation then
    raise notice 'ok - no decision on a draft not awaiting approval';
  end;
  reset role;
end $$;

-- audit log: populated, chained, append-only
select pg_temp.expect((select count(*) from public.audit_log where entity = 'cases' and action = 'insert') = 2, 'case inserts audited');
select pg_temp.expect(
  (select count(*) from public.audit_log where entity = 'approvals') = 1, 'approval decision audited');
select pg_temp.expect(
  (select bool_and(a.prev_hash = coalesce(b.row_hash, ''))
     from public.audit_log a
     left join lateral (select row_hash from public.audit_log x
                        where x.org_id = a.org_id and x.id < a.id order by x.id desc limit 1) b on true),
  'audit hash chain is intact');

do $$
begin
  begin
    update public.audit_log set action = 'tampered';
    raise exception 'FAIL: audit_log updated';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'ok - audit_log rejects update (even superuser)';
  end;
end $$;

-- assignment constraint
do $$
begin
  begin
    insert into public.cases (org_id, case_no_internal, assigned_drafter, assigned_approver, created_by)
    values ('11111111-1111-1111-1111-111111111111', 'CS-X', '00000000-0000-0000-0000-0000000000d1',
            '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-00000000000a');
    raise exception 'FAIL: same drafter and approver allowed';
  exception when check_violation then
    raise notice 'ok - case cannot assign same user as drafter and approver';
  end;
end $$;

-- storage: case files follow case visibility
insert into storage.objects (bucket_id, name) values
  ('case-files', '11111111-1111-1111-1111-111111111111/c0000000-0000-0000-0000-000000000001/scans/a.pdf'),
  ('case-files', '11111111-1111-1111-1111-111111111111/c0000000-0000-0000-0000-000000000002/scans/b.pdf');

-- drafter2 holds only the drafter role (drafter1 was given approver above)
begin;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
select pg_temp.expect((select count(*) from storage.objects) = 1, 'drafter sees only files of assigned case');
insert into storage.objects (bucket_id, name)
values ('case-files', '11111111-1111-1111-1111-111111111111/c0000000-0000-0000-0000-000000000002/scans/c.pdf');
select pg_temp.expect(true, 'drafter can upload to assigned case');
rollback;

do $$
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', true);
  set local role authenticated;
  begin
    insert into storage.objects (bucket_id, name)
    values ('case-files', '11111111-1111-1111-1111-111111111111/c0000000-0000-0000-0000-000000000001/scans/x.pdf');
    raise exception 'FAIL: drafter uploaded to another drafter''s case';
  exception when insufficient_privilege then
    raise notice 'ok - drafter cannot upload to unassigned case';
  end;
  begin
    insert into storage.objects (bucket_id, name) values ('case-files', 'not-a-uuid/whatever/x.pdf');
    raise exception 'FAIL: malformed path accepted';
  exception when insufficient_privilege then
    raise notice 'ok - malformed storage path rejected';
  end;
  reset role;
end $$;

begin;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b9');
select pg_temp.expect((select count(*) from storage.objects) = 0, 'other org sees no case files');
rollback;

-- OCR: jobs and page text follow the document's case
insert into public.documents (id, org_id, case_id, storage_path, sha256, uploaded_by) values
  ('e0000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111',
   'c0000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111/c0000000-0000-0000-0000-000000000002/scans/b.pdf', repeat('0', 64), '00000000-0000-0000-0000-0000000000d2');

begin;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
insert into public.ocr_jobs (org_id, document_id, provider_job_id, language)
values ('11111111-1111-1111-1111-111111111111', 'e0000000-0000-0000-0000-000000000002', 'job-1', 'en-IN');
insert into public.document_pages (org_id, document_id, page_no, ocr_text_enc)
values ('11111111-1111-1111-1111-111111111111', 'e0000000-0000-0000-0000-000000000002', 1, '\x00');
select pg_temp.expect((select count(*) from public.document_pages) = 1, 'assigned drafter records OCR job and page text');
rollback;

do $$
begin
  -- drafter1 is drafter of case 1 and approver; case 2 is not theirs to edit
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', true);
  set local role authenticated;
  begin
    insert into public.ocr_jobs (org_id, document_id, provider_job_id, language)
    values ('11111111-1111-1111-1111-111111111111', 'e0000000-0000-0000-0000-000000000002', 'job-2', 'en-IN');
    raise exception 'FAIL: non-editor started OCR';
  exception when insufficient_privilege then
    raise notice 'ok - only the case editor can start OCR';
  end;
  begin
    insert into public.document_pages (org_id, document_id, page_no)
    values ('11111111-1111-1111-1111-111111111111', 'e0000000-0000-0000-0000-000000000002', 9);
    raise exception 'FAIL: non-editor wrote page text';
  exception when insufficient_privilege then
    raise notice 'ok - only the case editor can write page text';
  end;
  reset role;
end $$;

-- OCR start is atomic: a scan has at most one job starting or running in each pipeline
begin;
do $$
declare
  org constant uuid := '11111111-1111-1111-1111-111111111111';
  doc constant uuid := 'e0000000-0000-0000-0000-000000000002';
  claim uuid;
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', true);
  set local role authenticated;

  insert into public.ocr_jobs (org_id, document_id, language, status, created_at)
  values (org, doc, 'en-IN', 'starting', now() - interval '1 day') returning id into claim;
  if (select created_at from public.ocr_jobs where id = claim) < now() - interval '1 minute' then
    raise exception 'FAIL: a job was back-dated on insert';
  end if;
  raise notice 'ok - a job is claimed before the paid call, at the database''s time';

  begin
    insert into public.ocr_jobs (org_id, document_id, language, status) values (org, doc, 'en-IN', 'starting');
    raise exception 'FAIL: a second start was claimed for the same scan';
  exception when unique_violation then
    raise notice 'ok - a second start for the same scan is refused while one is starting';
  end;

  insert into public.ocr_jobs (org_id, document_id, pipeline, language, status) values (org, doc, 'extract', 'auto', 'starting');
  raise notice 'ok - the other pipeline can start beside it';

  begin
    update public.ocr_jobs set status = 'running' where id = claim;
    raise exception 'FAIL: a job runs without the provider''s job id';
  exception when check_violation then
    raise notice 'ok - a running job carries the provider''s job id';
  end;
  update public.ocr_jobs set status = 'running', provider_job_id = 'job-claim' where id = claim;

  begin
    insert into public.ocr_jobs (org_id, document_id, provider_job_id, language) values (org, doc, 'job-dup', 'en-IN');
    raise exception 'FAIL: a second job runs for the same scan';
  exception when unique_violation then
    raise notice 'ok - a second job for the same scan is refused while one is running';
  end;

  begin
    update public.ocr_jobs set provider_job_id = 'job-other' where id = claim;
    raise exception 'FAIL: the provider''s job id was replaced';
  exception when insufficient_privilege then
    raise notice 'ok - the provider''s job id is written once';
  end;
  begin
    update public.ocr_jobs set created_by = '00000000-0000-0000-0000-0000000000a1' where id = claim;
    raise exception 'FAIL: a job was passed to another person';
  exception when insufficient_privilege then
    raise notice 'ok - a job stays with the person who started it';
  end;
  update public.ocr_jobs set created_at = now() - interval '2 days' where id = claim;
  if (select created_at from public.ocr_jobs where id = claim) < now() - interval '1 minute' then
    raise exception 'FAIL: a job was back-dated later';
  end if;
  raise notice 'ok - a job cannot be back-dated out of the quota';

  update public.ocr_jobs set status = 'completed' where id = claim;
  begin
    update public.ocr_jobs set status = 'running' where id = claim;
    raise exception 'FAIL: a finished job was started again';
  exception when check_violation then
    raise notice 'ok - a finished job is not started again';
  end;
  insert into public.ocr_jobs (org_id, document_id, language, status) values (org, doc, 'en-IN', 'starting');
  raise notice 'ok - a new job can start once the last one has finished';
end $$;
rollback;

-- assignment: the drafter cannot pick their own approver; the admin can re-assign
do $$
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', true);
  set local role authenticated;
  begin
    update public.cases set assigned_approver = '00000000-0000-0000-0000-0000000000f1'
     where id = 'c0000000-0000-0000-0000-000000000002';
    raise exception 'FAIL: drafter changed the approver';
  exception when insufficient_privilege then
    raise notice 'ok - drafter cannot change case assignment';
  end;
  update public.cases set claim_amount_paise = 12345 where id = 'c0000000-0000-0000-0000-000000000002';
  if not found then raise exception 'FAIL: drafter could not update own case'; end if;
  raise notice 'ok - drafter can still update other case fields';
  reset role;
end $$;

begin;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
update public.cases set assigned_approver = '00000000-0000-0000-0000-0000000000a1'
 where id = 'c0000000-0000-0000-0000-000000000002';
select pg_temp.expect(
  (select assigned_approver from public.cases where id = 'c0000000-0000-0000-0000-000000000002')
    = '00000000-0000-0000-0000-0000000000a1',
  'admin can re-assign a case');
rollback;

-- audit chain verification: intact for admin, refused for others
begin;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect((select first_broken_id is null and rows_checked > 0 from public.verify_audit_chain()),
                      'audit chain verifies intact for admin');
rollback;

do $$
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', true);
  set local role authenticated;
  begin
    perform public.verify_audit_chain();
    raise exception 'FAIL: non-admin verified audit chain';
  exception when insufficient_privilege then
    raise notice 'ok - only admins can verify the audit chain';
  end;
  reset role;
end $$;

-- tamper with one row (as superuser, bypassing the immutability trigger) and expect detection
alter table public.audit_log disable trigger audit_log_no_update;
update public.audit_log set action = 'tampered'
  where id = (select id from public.audit_log where org_id = '11111111-1111-1111-1111-111111111111' order by id offset 1 limit 1);
alter table public.audit_log enable trigger audit_log_no_update;
begin;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect((select first_broken_id is not null from public.verify_audit_chain()), 'tampered audit row is detected');
rollback;

-- document jobs: editors enqueue, only the worker (service_role) runs them
insert into public.drafts (id, org_id, case_id, doc_kind, language, created_by) values
  ('d0000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111',
   'c0000000-0000-0000-0000-000000000002', 'plaint', 'en', '00000000-0000-0000-0000-0000000000d2');
insert into public.draft_versions (id, org_id, draft_id, version, docx_path, created_by) values
  ('f0000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111',
   'd0000000-0000-0000-0000-000000000002', 1,
   '11111111-1111-1111-1111-111111111111/c0000000-0000-0000-0000-000000000002/drafts/p.docx',
   '00000000-0000-0000-0000-0000000000d2');
insert into public.draft_versions (id, org_id, draft_id, version, docx_path, created_by) values
  ('f0000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111',
   'd0000000-0000-0000-0000-000000000001', 1, '11111111-1111-1111-1111-111111111111/c0000000-0000-0000-0000-000000000001/drafts/q.docx', '00000000-0000-0000-0000-0000000000d1');

begin;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
insert into public.doc_jobs (id, org_id, case_id, kind, payload) values
  ('a0000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111',
   'c0000000-0000-0000-0000-000000000002', 'draft_pdf', '{"draft_version_id":"f0000000-0000-0000-0000-000000000002"}');
select pg_temp.expect((select count(*) from public.doc_jobs) = 1, 'assigned drafter queues a PDF job');
update public.doc_jobs set status = 'done', output_path = 'x' where id = 'a0000000-0000-0000-0000-000000000001';
select pg_temp.expect((select status from public.doc_jobs) = 'queued', 'users cannot change job state');
reset role;
set local role service_role;
select pg_temp.expect((select count(*) from public.claim_doc_job()) = 1, 'worker claims the queued job');
select pg_temp.expect((select count(*) from public.claim_doc_job()) = 0, 'a claimed job is not handed out twice');
select public.complete_doc_job('a0000000-0000-0000-0000-000000000001',
  '11111111-1111-1111-1111-111111111111/c0000000-0000-0000-0000-000000000002/drafts/p.pdf', '{}');
select pg_temp.expect(
  (select pdf_path from public.draft_versions where id = 'f0000000-0000-0000-0000-000000000002') like '%/p.pdf',
  'completed PDF job sets the draft version PDF');
rollback;

do $$
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', true);
  set local role authenticated;
  begin
    insert into public.doc_jobs (org_id, case_id, kind, payload) values
      ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000002', 'draft_pdf',
       '{"draft_version_id":"f0000000-0000-0000-0000-000000000002"}');
    raise exception 'FAIL: non-editor queued a job';
  exception when insufficient_privilege then
    raise notice 'ok - only the case editor can queue jobs';
  end;
  begin
    insert into public.doc_jobs (org_id, case_id, kind, payload) values
      ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000001', 'draft_pdf',
       '{"draft_version_id":"f0000000-0000-0000-0000-000000000002"}');
    raise exception 'FAIL: job pointed at another case''s draft';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'ok - a job cannot point at another case''s draft';
  end;
  begin
    perform public.claim_doc_job();
    raise exception 'FAIL: user claimed a job';
  exception when insufficient_privilege then
    raise notice 'ok - only the worker can claim jobs';
  end;
  reset role;
end $$;

do $$
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', true);
  set local role authenticated;
  begin
    insert into public.doc_jobs (org_id, case_id, kind, payload) values
      ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000002', 'efiling_bundle', '{}');
    raise exception 'FAIL: bundle before approval';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'ok - no e-filing bundle before the plaint is approved';
  end;
  reset role;
end $$;

begin;
update public.cases set status = 'approved' where id = 'c0000000-0000-0000-0000-000000000002';
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
insert into public.doc_jobs (org_id, case_id, kind, payload) values
  ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000002', 'efiling_bundle',
   '{"annexures":[{"document_id":"e0000000-0000-0000-0000-000000000002","title":"Loan agreement"}]}');
select pg_temp.expect((select count(*) from public.doc_jobs where kind = 'efiling_bundle') = 1,
  'approved case: drafter queues the e-filing bundle');
do $$
begin
  insert into public.doc_jobs (org_id, case_id, kind, payload) values
    ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000002', 'efiling_bundle',
     '{"annexures":[{"document_id":"e0000000-0000-0000-0000-000000000001","title":"Other"}]}');
  raise exception 'FAIL: foreign annexure accepted';
exception when raise_exception then
  if sqlerrm like 'FAIL%' then raise; end if;
  raise notice 'ok - annexures must be this case''s documents';
end $$;
rollback;

begin;
insert into public.doc_jobs (id, org_id, case_id, kind, payload, created_by) values
  ('a0000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111',
   'c0000000-0000-0000-0000-000000000002', 'draft_pdf', '{"draft_version_id":"f0000000-0000-0000-0000-000000000002"}',
   '00000000-0000-0000-0000-0000000000d2');
set local role service_role;
select count(*) from public.claim_doc_job();
do $$
begin
  perform public.complete_doc_job('a0000000-0000-0000-0000-000000000002',
    '22222222-2222-2222-2222-222222222222/c0000000-0000-0000-0000-000000000002/drafts/p.pdf', '{}');
  raise exception 'FAIL: output outside the case folder';
exception when raise_exception then
  if sqlerrm like 'FAIL%' then raise; end if;
  raise notice 'ok - job output must stay in the case folder';
end $$;
select public.fail_doc_job('a0000000-0000-0000-0000-000000000002', 'boom');
select pg_temp.expect((select status from public.doc_jobs where id = 'a0000000-0000-0000-0000-000000000002') = 'queued',
  'a failed attempt is retried');
rollback;

-- Worker leases (20270101010000): renewal, takeover, closing of dead jobs, hand-back on shutdown.
begin;
insert into public.doc_jobs (id, org_id, case_id, kind, payload, created_by) values
  ('a0000000-0000-0000-0000-000000000003', '11111111-1111-1111-1111-111111111111',
   'c0000000-0000-0000-0000-000000000002', 'draft_pdf', '{"draft_version_id":"f0000000-0000-0000-0000-000000000002"}',
   '00000000-0000-0000-0000-0000000000d2');
select count(*) from public.claim_doc_job();
create temp table audit_before on commit drop as select count(*) as n from public.audit_log;
update public.doc_jobs set locked_at = now() - interval '1 minute' where id = 'a0000000-0000-0000-0000-000000000003';
select pg_temp.expect(public.heartbeat_doc_job('a0000000-0000-0000-0000-000000000003', 1), 'the worker renews its lease');
select pg_temp.expect((select count(*) from public.audit_log) = (select n from audit_before), 'renewing a lease is not written to the audit log');
update public.doc_jobs set locked_at = now() - interval '20 minutes' where id = 'a0000000-0000-0000-0000-000000000003';
select pg_temp.expect((select attempts from public.claim_doc_job()) = 2, 'a job whose worker went silent is taken over');
select pg_temp.expect(not public.heartbeat_doc_job('a0000000-0000-0000-0000-000000000003', 1), 'the first worker learns it lost the job');
do $$
begin
  perform public.complete_doc_job('a0000000-0000-0000-0000-000000000003',
    '11111111-1111-1111-1111-111111111111/c0000000-0000-0000-0000-000000000002/drafts/p.pdf', '{}', 1);
  raise exception 'FAIL: a lost job was completed';
exception when raise_exception then
  if sqlerrm like 'FAIL%' then raise; end if;
  raise notice 'ok - a worker that lost the job cannot complete it';
end $$;
select public.fail_doc_job('a0000000-0000-0000-0000-000000000003', 'late', 1);
select pg_temp.expect((select status from public.doc_jobs where id = 'a0000000-0000-0000-0000-000000000003') = 'running',
  'nor fail it');
select public.release_doc_job('a0000000-0000-0000-0000-000000000003', 2);
select pg_temp.expect((select status = 'queued' and attempts = 1 from public.doc_jobs where id = 'a0000000-0000-0000-0000-000000000003'),
  'a worker shutting down hands the job back without using up the attempt');
select pg_temp.expect((select count(*) from public.audit_log) > (select n from audit_before), 'a change of state is');
select count(*) from public.claim_doc_job();
select public.fail_doc_job('a0000000-0000-0000-0000-000000000003', 'network', 2);
select pg_temp.expect((select count(*) from public.claim_doc_job()) = 0, 'a failed attempt waits before the next one');
update public.doc_jobs set run_after = now() where id = 'a0000000-0000-0000-0000-000000000003';
select pg_temp.expect((select attempts from public.claim_doc_job()) = 3, 'then it runs again');
update public.doc_jobs set locked_at = now() - interval '20 minutes' where id = 'a0000000-0000-0000-0000-000000000003';
select pg_temp.expect((select count(*) from public.claim_doc_job()) = 0, 'a job that killed three workers is not handed out again');
select pg_temp.expect((select status from public.doc_jobs where id = 'a0000000-0000-0000-0000-000000000003') = 'failed',
  'it is closed, so the office can queue a new one');
rollback;

begin;
insert into public.doc_jobs (id, org_id, case_id, kind, payload, created_by) values
  ('a0000000-0000-0000-0000-000000000004', '11111111-1111-1111-1111-111111111111',
   'c0000000-0000-0000-0000-000000000002', 'draft_pdf', '{"draft_version_id":"f0000000-0000-0000-0000-000000000002"}',
   '00000000-0000-0000-0000-0000000000d2');
select count(*) from public.claim_doc_job();
select public.fail_doc_job('a0000000-0000-0000-0000-000000000004', 'Annexure A is password-protected', 1, false);
select pg_temp.expect((select status from public.doc_jobs where id = 'a0000000-0000-0000-0000-000000000004') = 'failed',
  'a failure only a person can fix is not retried');
insert into public.batches (id, org_id, storage_path, sha256, status, attempts, locked_at, created_by) values
  ('ba000000-0000-0000-0000-0000000000f1', '11111111-1111-1111-1111-111111111111',
   '11111111-1111-1111-1111-111111111111/ba000000-0000-0000-0000-0000000000f1/scan.pdf', repeat('a', 64),
   'splitting', 1, now() - interval '5 minutes', '00000000-0000-0000-0000-00000000000a');
select pg_temp.expect(public.heartbeat_batch('ba000000-0000-0000-0000-0000000000f1', 1)
  and not public.heartbeat_batch('ba000000-0000-0000-0000-0000000000f1', 2), 'a batch lease is renewed by its holder only');
select public.release_batch('ba000000-0000-0000-0000-0000000000f1', 1);
select pg_temp.expect((select status = 'uploaded' and attempts = 0 from public.batches where id = 'ba000000-0000-0000-0000-0000000000f1'),
  'a batch is handed back on shutdown');
update public.batches set status = 'splitting', attempts = 3, locked_at = now() - interval '31 minutes'
 where id = 'ba000000-0000-0000-0000-0000000000f1';
select pg_temp.expect((select count(*) from public.claim_batch() where id = 'ba000000-0000-0000-0000-0000000000f1') = 0
  , 'a batch that killed three workers is not handed out again');
select pg_temp.expect((select status from public.batches where id = 'ba000000-0000-0000-0000-0000000000f1') = 'failed',
  'and is closed');
rollback;

do $$
declare
  fn text;
begin
  foreach fn in array array['heartbeat_doc_job(uuid,int)', 'release_doc_job(uuid,int)', 'fail_doc_job(uuid,text,int,boolean)',
      'complete_doc_job(uuid,text,jsonb,int)', 'claim_doc_job()', 'claim_batch()', 'heartbeat_batch(uuid,int)', 'release_batch(uuid,int)'] loop
    if has_function_privilege('authenticated', 'public.' || fn, 'execute') or has_function_privilege('anon', 'public.' || fn, 'execute')
       or not has_function_privilege('service_role', 'public.' || fn, 'execute') then
      raise exception 'FAIL: wrong privileges on %', fn;
    end if;
  end loop;
  raise notice 'ok - only the worker may call the queue functions';
end $$;

-- storage paths: a row can only point inside its own case folder (the worker reads with the service role)
do $$
declare
  bad text[] := array[
    '22222222-2222-2222-2222-222222222222/c0000000-0000-0000-0000-000000000002/scans/x.pdf',
    '11111111-1111-1111-1111-111111111111/c0000000-0000-0000-0000-000000000001/scans/x.pdf',
    '11111111-1111-1111-1111-111111111111/c0000000-0000-0000-0000-000000000002/../c0000000-0000-0000-0000-000000000001/x.pdf',
    '11111111-1111-1111-1111-111111111111/c0000000-0000-0000-0000-000000000002/x.pdf'
  ];
  p text;
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', true);
  set local role authenticated;
  foreach p in array bad loop
    begin
      insert into public.documents (org_id, case_id, storage_path, sha256) values
        ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000002', p, repeat('0', 64));
      raise exception 'FAIL: document path % accepted', p;
    exception when raise_exception then
      if sqlerrm like 'FAIL%' then raise; end if;
    end;
    begin
      insert into public.draft_versions (org_id, draft_id, version, docx_path) values
        ('11111111-1111-1111-1111-111111111111', 'd0000000-0000-0000-0000-000000000002', 9, p);
      raise exception 'FAIL: draft path % accepted', p;
    exception when raise_exception then
      if sqlerrm like 'FAIL%' then raise; end if;
    end;
  end loop;
  raise notice 'ok - document and draft paths must stay inside their case folder';
  reset role;
end $$;

-- a draft's Word file is `{org}/{case}/drafts/<name>.docx`, not another file of the case
do $$
declare
  base constant text := '11111111-1111-1111-1111-111111111111/c0000000-0000-0000-0000-000000000002/';
  bad text[] := array[
    base || 'scans/b.docx',
    base || 'mediation/report.docx',
    base || 'drafts/sub/x.docx',
    base || 'drafts/x.pdf',
    base || 'drafts/x.docx.exe',
    base || 'drafts/.docx/x'
  ];
  p text;
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', true);
  set local role authenticated;
  foreach p in array bad loop
    begin
      insert into public.draft_versions (org_id, draft_id, version, docx_path) values
        ('11111111-1111-1111-1111-111111111111', 'd0000000-0000-0000-0000-000000000002', 9, p);
      raise exception 'FAIL: draft path % accepted', p;
    exception when raise_exception then
      if sqlerrm like 'FAIL%' then raise; end if;
    end;
  end loop;
  raise notice 'ok - a draft''s Word file must be in the case''s drafts folder';
  reset role;
end $$;

-- and its PDF is `{org}/{case}/drafts/<name>.pdf` (written by the worker)
do $$
declare
  base constant text := '11111111-1111-1111-1111-111111111111/c0000000-0000-0000-0000-000000000002/';
  bad text[] := array[base || 'scans/b.pdf', base || 'drafts/p.docx', base || 'drafts/sub/p.pdf'];
  p text;
begin
  foreach p in array bad loop
    begin
      update public.draft_versions set pdf_path = p where id = 'f0000000-0000-0000-0000-000000000002';
      raise exception 'FAIL: draft PDF path % accepted', p;
    exception when raise_exception then
      if sqlerrm like 'FAIL%' then raise; end if;
    end;
  end loop;
  raise notice 'ok - a draft''s PDF must be in the case''s drafts folder';
end $$;

-- the worker functions are closed to users and anon; anon cannot touch jobs
do $$
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
  set local role authenticated;
  begin
    perform public.complete_doc_job('a0000000-0000-0000-0000-000000000001', 'x', '{}');
    raise exception 'FAIL: admin completed a job';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.fail_doc_job('a0000000-0000-0000-0000-000000000001', 'x');
    raise exception 'FAIL: admin failed a job';
  exception when insufficient_privilege then null;
  end;
  raise notice 'ok - even admins cannot complete or fail jobs';
  reset role;
  set local role anon;
  begin
    perform 1 from public.doc_jobs;
    raise exception 'FAIL: anon read jobs';
  exception when insufficient_privilege then
    raise notice 'ok - anon cannot read jobs';
  end;
  reset role;
end $$;

-- cross-org: the other office cannot queue work on this office's case
do $$
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b9', true);
  set local role authenticated;
  begin
    insert into public.doc_jobs (org_id, case_id, kind, payload) values
      ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000002', 'draft_pdf',
       '{"draft_version_id":"f0000000-0000-0000-0000-000000000002"}');
    raise exception 'FAIL: other org queued a job';
  exception when insufficient_privilege or check_violation then
    raise notice 'ok - another org cannot queue jobs on this case';
  end;
  reset role;
end $$;

-- users cannot plant output or error text on insert; a second active PDF job is refused
begin;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
insert into public.doc_jobs (org_id, case_id, kind, payload, output_meta, error) values
  ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000002', 'draft_pdf',
   '{"draft_version_id":"f0000000-0000-0000-0000-000000000002"}', '{"fileName":"fake.pdf"}', 'planted');
select pg_temp.expect((select output_meta = '{}' and error is null from public.doc_jobs), 'job state columns start clean');
do $$
begin
  insert into public.doc_jobs (org_id, case_id, kind, payload) values
    ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000002', 'draft_pdf',
     '{"draft_version_id":"f0000000-0000-0000-0000-000000000002"}');
  raise exception 'FAIL: duplicate active job';
exception when unique_violation then
  raise notice 'ok - one active job per draft version';
end $$;
rollback;

-- billing: usage rows that feed invoices cannot be forged by app users
do $$
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', true);
  set local role authenticated;
  begin
    insert into public.usage_events (org_id, case_id, kind, qty) values
      ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000002', 'suit_pack', 1);
    raise exception 'FAIL: user logged a suit pack';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.usage_events (org_id, case_id, kind, qty) values
      ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000002', 'ocr_page', -5);
    raise exception 'FAIL: negative usage accepted';
  exception when insufficient_privilege then null;
  end;
  insert into public.usage_events (org_id, case_id, kind, qty) values
    ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000002', 'ocr_page', 3);
  raise notice 'ok - users log only positive OCR/LLM usage';
  reset role;
end $$;

insert into public.usage_events (org_id, case_id, kind, qty, created_at) values
  ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000001', 'suit_pack', 1, '2026-10-05T06:00:00Z'),
  ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000001', 'suit_pack', 1, '2026-10-09T06:00:00Z'),
  ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000002', 'suit_pack', 1, '2026-09-30T20:00:00Z');
insert into public.invoices (id, org_id, invoice_no, fy, period_start, period_end, lines, taxable_paise, cgst_paise, sgst_paise, total_paise,
                             recipient_state, recipient_address, sac_code, supplier_gstin)
values ('b1000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'PS/2026-27/0001', '2026-27',
        '2026-10-01', '2026-10-31', '[]', 10000000, 900000, 900000, 11800000, '27', 'Synthetic address, Pune', '998213', '27AAPFU0939F1ZV');

begin;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect((select count(*) from public.invoices) = 1, 'admin reads own invoices');
-- case 2's first pack is 1 Oct 01:30 IST; case 1 counts once despite two bundles
select pg_temp.expect(public.billable_suit_packs('11111111-1111-1111-1111-111111111111', '2026-10-01', '2026-10-31') = 2,
  'one billable suit pack per case, by IST month');
rollback;

begin;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
select pg_temp.expect((select count(*) from public.invoices) = 0 and (select count(*) from public.billing_plans) = 0,
  'non-admins see no invoices or plans');
select pg_temp.expect(public.billable_suit_packs('11111111-1111-1111-1111-111111111111', '2026-10-01', '2026-10-31') = 0,
  'non-admins cannot count billable packs');
rollback;

begin;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b9');
select pg_temp.expect((select count(*) from public.invoices) = 0, 'other org sees no invoices');
select pg_temp.expect(public.billable_suit_packs('11111111-1111-1111-1111-111111111111', '2026-10-01', '2026-10-31') = 0,
  'other org cannot count our packs');
rollback;

do $$
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
  set local role authenticated;
  begin
    insert into public.invoices (org_id, invoice_no, fy, period_start, period_end, lines, taxable_paise, total_paise,
                                 recipient_state, recipient_address, sac_code, supplier_gstin)
    values ('11111111-1111-1111-1111-111111111111', 'X/1', '2026-27', '2026-11-01', '2026-11-30', '[]', 0, 0,
            '27', 'Synthetic address, Pune', '998213', '27AAPFU0939F1ZV');
    raise exception 'FAIL: admin wrote an invoice';
  exception when insufficient_privilege then
    raise notice 'ok - app users cannot write invoices';
  end;
  reset role;
end $$;

do $$
begin
  begin
    update public.invoices set total_paise = 1, taxable_paise = 1, cgst_paise = 0, sgst_paise = 0
     where id = 'b1000000-0000-0000-0000-000000000001';
    raise exception 'FAIL: invoice amount changed';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  begin
    delete from public.invoices where id = 'b1000000-0000-0000-0000-000000000001';
    raise exception 'FAIL: invoice deleted';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  update public.invoices set status = 'paid', paid_at = now(), payment_ref = 'NEFT-DEMO'
   where id = 'b1000000-0000-0000-0000-000000000001';
  raise notice 'ok - invoice amounts are immutable, payment status can be recorded';
end $$;

-- deleting a billed case (service role only, e.g. an erasure request) does not remove its suit pack from the bill
begin;
delete from public.cases where id = 'c0000000-0000-0000-0000-000000000001';
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect(public.billable_suit_packs('11111111-1111-1111-1111-111111111111', '2026-10-01', '2026-10-31') = 2,
  'a deleted case still counts as billed');
rollback;

-- the worker's service-role path counts packs; admins cannot change plans, invoices or usage
begin;
set local role service_role;
select set_config('request.jwt.claim.role', 'service_role', true);
select pg_temp.expect(public.billable_suit_packs('11111111-1111-1111-1111-111111111111', '2026-10-01', '2026-10-31') = 2,
  'service role counts billable packs');
rollback;

do $$
declare n int;
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
  set local role authenticated;
  begin
    insert into public.billing_plans (org_id, effective_from, slabs, recipient_state)
    values ('11111111-1111-1111-1111-111111111111', '2026-01-01', '[{"upTo":null,"ratePaise":1}]', '27');
    raise exception 'FAIL: admin wrote a plan';
  exception when insufficient_privilege then null;
  end;
  update public.invoices set status = 'cancelled' where id = 'b1000000-0000-0000-0000-000000000001';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: admin updated an invoice'; end if;
  update public.usage_events set qty = 0;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: user updated usage'; end if;
  delete from public.usage_events;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: user deleted usage'; end if;
  raise notice 'ok - app users cannot change plans, invoices or usage';
  reset role;
end $$;

-- invoice status only moves forward
do $$
begin
  update public.invoices set status = 'issued' where id = 'b1000000-0000-0000-0000-000000000001';
  raise exception 'FAIL: paid invoice went back to issued';
exception when raise_exception then
  if sqlerrm like 'FAIL%' then raise; end if;
  raise notice 'ok - invoice status cannot go backwards';
end $$;
do $$
begin
  update public.invoices set payment_ref = 'OTHER' where id = 'b1000000-0000-0000-0000-000000000001';
  raise exception 'FAIL: payment reference rewritten';
exception when raise_exception then
  if sqlerrm like 'FAIL%' then raise; end if;
  raise notice 'ok - payment details are recorded once';
end $$;

-- case export: admins only
do $$
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', true);
  set local role authenticated;
  begin
    insert into public.doc_jobs (org_id, case_id, kind) values
      ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000002', 'case_export');
    raise exception 'FAIL: drafter exported a case';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'ok - only admins can export a case';
  end;
  reset role;
end $$;

begin;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
insert into public.doc_jobs (org_id, case_id, kind) values
  ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000002', 'case_export');
select pg_temp.expect((select count(*) from public.doc_jobs where kind = 'case_export') = 1, 'admin queues a case export');
rollback;

insert into storage.objects (bucket_id, name) values
  ('case-exports', '11111111-1111-1111-1111-111111111111/c0000000-0000-0000-0000-000000000002/exports/j/CS-2_export.zip');
begin;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect((select count(*) from storage.objects where bucket_id = 'case-exports') = 1, 'admin can read case exports');
rollback;
begin;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
select pg_temp.expect((select count(*) from storage.objects where bucket_id = 'case-exports') = 0,
  'the assigned drafter cannot read case exports');
rollback;
begin;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b9');
select pg_temp.expect((select count(*) from storage.objects where bucket_id = 'case-exports') = 0,
  'another org''s admin cannot read case exports');
rollback;
do $$
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
  set local role authenticated;
  begin
    insert into storage.objects (bucket_id, name) values
      ('case-exports', '11111111-1111-1111-1111-111111111111/c0000000-0000-0000-0000-000000000002/exports/x/y.zip');
    raise exception 'FAIL: user wrote to case-exports';
  exception when insufficient_privilege then
    raise notice 'ok - only the worker writes case exports';
  end;
  reset role;
end $$;

-- bulk intake (batches): admin only; the confirmed split must use every page once
do $$
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', true);
  set local role authenticated;
  begin
    insert into public.batches (id, org_id, storage_path, sha256) values
      ('ba000000-0000-0000-0000-000000000009', '11111111-1111-1111-1111-111111111111',
       '11111111-1111-1111-1111-111111111111/ba000000-0000-0000-0000-000000000009/x.pdf', repeat('0', 64));
    raise exception 'FAIL: drafter created a batch';
  exception when insufficient_privilege then
    raise notice 'ok - only admins start a bulk intake';
  end;
  reset role;
end $$;

begin;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
insert into public.batches (id, org_id, storage_path, sha256) values
  ('ba000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111',
   '11111111-1111-1111-1111-111111111111/ba000000-0000-0000-0000-000000000001/scan.pdf', repeat('0', 64));
reset role;
-- worker: claim, then write pages and move to review
set local role service_role;
select pg_temp.expect((select count(*) from public.claim_batch()) = 1, 'worker claims the uploaded batch');
reset role;
update public.batches set status = 'review', page_count = 4 where id = 'ba000000-0000-0000-0000-000000000001';
insert into public.batch_pages (org_id, batch_id, page_no, class, group_no)
select '11111111-1111-1111-1111-111111111111', 'ba000000-0000-0000-0000-000000000001', g, 'other', 1 from generate_series(1, 4) g;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect((select count(*) from public.batch_pages) = 4, 'admin sees the proposed pages');
do $$
begin
  begin
    perform public.confirm_batch('ba000000-0000-0000-0000-000000000001', '[{"pages":[1,2,3],"case_no":"NEW-1"}]');
    raise exception 'FAIL: page left out';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  begin
    perform public.confirm_batch('ba000000-0000-0000-0000-000000000001', '[{"pages":[1,2],"case_no":"NEW-1"},{"pages":[2,3,4],"case_no":"NEW-2"}]');
    raise exception 'FAIL: page used twice';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  begin
    perform public.confirm_batch('ba000000-0000-0000-0000-000000000001', '[{"pages":[1,2,3,4],"case_no":"CS-1"}]');
    raise exception 'FAIL: duplicate case number accepted';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  raise notice 'ok - a split must use every page once and new case numbers must be free';
end $$;
-- archived = read-only on every path, the bulk-upload split included (20261109010000)
reset role;
update public.cases set archived_at = now(), archive_reason = 'test: closed by the bank', archived_by = '00000000-0000-0000-0000-00000000000a'
 where id = 'c0000000-0000-0000-0000-000000000001';
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
do $$
begin
  perform public.confirm_batch('ba000000-0000-0000-0000-000000000001',
    '[{"pages":[1,2,3,4],"case_id":"c0000000-0000-0000-0000-000000000001"}]');
  raise exception 'FAIL: pages attached to an archived case';
exception when raise_exception then
  if sqlerrm like 'FAIL%' then raise; end if;
  raise notice 'ok - a bulk-upload split cannot add pages to an archived case';
end $$;
select public.confirm_batch('ba000000-0000-0000-0000-000000000001',
  '[{"pages":[1,2],"case_no":"NEW-1"},{"pages":[3,4],"case_id":"c0000000-0000-0000-0000-000000000002"}]');
select pg_temp.expect((select status from public.batches) = 'applying', 'admin confirms a valid split');
rollback;

-- batches: isolation between offices, and no direct edits of plan/status
insert into public.cases (id, org_id, case_no_internal, created_by) values
  ('c2000000-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'OTHER-1',
   '00000000-0000-0000-0000-0000000000b9');
insert into public.batches (id, org_id, storage_path, sha256, status, page_count, created_by) values
  ('ba000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111',
   '11111111-1111-1111-1111-111111111111/ba000000-0000-0000-0000-000000000002/scan.pdf', repeat('0', 64),
   'review', 2, '00000000-0000-0000-0000-00000000000a');
insert into public.batch_pages (org_id, batch_id, page_no, class, group_no) values
  ('11111111-1111-1111-1111-111111111111', 'ba000000-0000-0000-0000-000000000002', 1, 'other', 1),
  ('11111111-1111-1111-1111-111111111111', 'ba000000-0000-0000-0000-000000000002', 2, 'other', 1);
insert into storage.objects (bucket_id, name) values
  ('case-batches', '11111111-1111-1111-1111-111111111111/ba000000-0000-0000-0000-000000000002/scan.pdf');

begin;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b9');
select pg_temp.expect(
  (select count(*) from public.batches) = 0 and (select count(*) from public.batch_pages) = 0
  and (select count(*) from storage.objects where bucket_id = 'case-batches') = 0,
  'another office sees none of our batches, pages or scans');
do $$
begin
  perform public.confirm_batch('ba000000-0000-0000-0000-000000000002', '[{"pages":[1,2],"case_no":"X-1"}]');
  raise exception 'FAIL: other office confirmed our batch';
exception when raise_exception then
  if sqlerrm like 'FAIL%' then raise; end if;
  raise notice 'ok - another office cannot confirm our batch';
end $$;
rollback;

begin;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
do $$
declare n int;
begin
  update public.batches set status = 'applying', plan = '[{"pages":[1,2],"case_no":"X"}]'
   where id = 'ba000000-0000-0000-0000-000000000002';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: admin edited a batch plan directly'; end if;
  begin
    perform public.confirm_batch('ba000000-0000-0000-0000-000000000002',
      '[{"pages":[1,2],"case_id":"c2000000-0000-0000-0000-000000000001"}]');
    raise exception 'FAIL: plan attached pages to another office''s case';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  begin
    perform public.confirm_batch('ba000000-0000-0000-0000-000000000002',
      '[{"case_id":"c0000000-0000-0000-0000-000000000002"},{"pages":[1,2],"case_no":"X-2"}]');
    raise exception 'FAIL: group without pages accepted';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  raise notice 'ok - plans go only through confirm_batch, within the office, every group with pages';
end $$;
rollback;

begin;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');
select pg_temp.expect((select count(*) from storage.objects where bucket_id = 'case-batches') = 0,
  'drafters cannot read bulk scans');
rollback;

do $$
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', true);
  set local role authenticated;
  begin
    perform public.claim_batch();
    raise exception 'FAIL: user claimed a batch';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.confirm_batch('ba000000-0000-0000-0000-000000000001', '[]');
    raise exception 'FAIL: drafter confirmed a split';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into storage.objects (bucket_id, name) values
      ('case-batches', '11111111-1111-1111-1111-111111111111/ba000000-0000-0000-0000-000000000001/x.pdf');
    raise exception 'FAIL: drafter uploaded a batch file';
  exception when insufficient_privilege then null;
  end;
  raise notice 'ok - non-admins cannot claim, confirm or upload batches';
  reset role;
end $$;

-- field tasks: the assignee updates progress only; re-pointing a task to another case is refused
do $$
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', true);
  set local role authenticated;
  begin
    update public.tasks set case_id = 'c0000000-0000-0000-0000-000000000001'
     where assignee_id = '00000000-0000-0000-0000-0000000000f1';
    raise exception 'FAIL: field user moved a task to another case';
  exception when insufficient_privilege then
    raise notice 'ok - field user cannot re-point a task to another case';
  end;
  reset role;
end $$;

begin;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f1');
update public.tasks set status = 'done', note = 'Notarised at Pune' where assignee_id = '00000000-0000-0000-0000-0000000000f1';
select pg_temp.expect((select done_at is not null and note = 'Notarised at Pune' from public.tasks
                        where assignee_id = '00000000-0000-0000-0000-0000000000f1'), 'field user completes a task with a note');
do $$
begin
  update public.tasks set status = 'open' where assignee_id = '00000000-0000-0000-0000-0000000000f1';
  raise exception 'FAIL: closed task reopened';
exception when insufficient_privilege then
  raise notice 'ok - a closed task cannot be reopened by the assignee';
end $$;
rollback;

begin;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f1');
do $$
begin
  update public.tasks set proof_path = '11111111-1111-1111-1111-111111111111/c0000000-0000-0000-0000-000000000002/scans/x.jpg'
   where assignee_id = '00000000-0000-0000-0000-0000000000f1';
  raise exception 'FAIL: proof outside field folder';
exception when raise_exception then
  if sqlerrm like 'FAIL%' then raise; end if;
  raise notice 'ok - proof must sit in the case field folder';
end $$;
insert into storage.objects (bucket_id, name) values
  ('case-files', '11111111-1111-1111-1111-111111111111/c0000000-0000-0000-0000-000000000002/field/proof.jpg');
select pg_temp.expect(true, 'field user uploads proof for a case they have a task on');
do $$
begin
  insert into storage.objects (bucket_id, name) values
    ('case-files', '11111111-1111-1111-1111-111111111111/c0000000-0000-0000-0000-000000000001/field/proof.jpg');
  raise exception 'FAIL: field upload to a case without a task';
exception when insufficient_privilege then
  raise notice 'ok - no field upload without an open task on the case';
end $$;
rollback;

begin;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
insert into public.tasks (org_id, case_id, assignee_id, role, kind, instructions) values
  ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000002',
   '00000000-0000-0000-0000-0000000000f1', 'field', 'collect_docs', 'Collect original sanction letter');
select pg_temp.expect((select count(*) from public.tasks where kind = 'collect_docs') = 1, 'case drafter assigns a field task');
do $$
begin
  insert into public.tasks (org_id, case_id, assignee_id, role, kind) values
    ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000002',
     '00000000-0000-0000-0000-0000000000d1', 'field', 'notary');
  raise exception 'FAIL: task given to a non-field user';
exception when raise_exception then
  if sqlerrm like 'FAIL%' then raise; end if;
  raise notice 'ok - tasks go only to field staff';
end $$;
rollback;

do $$
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', true);
  set local role authenticated;
  begin
    insert into public.tasks (org_id, case_id, assignee_id, role, kind) values
      ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000002',
       '00000000-0000-0000-0000-0000000000f1', 'field', 'notary');
    raise exception 'FAIL: non-editor assigned a task';
  exception when insufficient_privilege then
    raise notice 'ok - only the case editor assigns tasks';
  end;
  reset role;
end $$;

-- field tasks hardening
begin;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f1');
update public.tasks set status = 'done', note = 'Done' where assignee_id = '00000000-0000-0000-0000-0000000000f1';
do $$
begin
  -- done_at belongs to the trigger: an attempt to change it is ignored
  update public.tasks set done_at = '2020-01-01' where assignee_id = '00000000-0000-0000-0000-0000000000f1';
  if (select done_at < '2026-01-01' from public.tasks where assignee_id = '00000000-0000-0000-0000-0000000000f1') then
    raise exception 'FAIL: done_at rewritten';
  end if;
  begin
    update public.tasks set created_at = '2019-01-01' where assignee_id = '00000000-0000-0000-0000-0000000000f1';
    raise exception 'FAIL: created_at rewritten';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.tasks set note = 'edited after close' where assignee_id = '00000000-0000-0000-0000-0000000000f1';
    raise exception 'FAIL: note changed on a closed task';
  exception when insufficient_privilege then null;
  end;
  raise notice 'ok - a closed task''s record cannot be rewritten';
end $$;
select pg_temp.expect((select count(*) from public.cases) = 0, 'field staff lose sight of a case once its task is done');
do $$
begin
  insert into storage.objects (bucket_id, name) values
    ('case-files', '11111111-1111-1111-1111-111111111111/c0000000-0000-0000-0000-000000000002/field/late.jpg');
  raise exception 'FAIL: upload after the task closed';
exception when insufficient_privilege then
  raise notice 'ok - no field upload after the task is closed';
end $$;
rollback;

begin;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f1');
do $$
begin
  update public.tasks set status = 'cancelled' where assignee_id = '00000000-0000-0000-0000-0000000000f1';
  raise exception 'FAIL: assignee cancelled';
exception when insufficient_privilege then
  raise notice 'ok - the assignee cannot cancel a task';
end $$;
do $$
begin
  insert into storage.objects (bucket_id, name) values
    ('case-files', '11111111-1111-1111-1111-111111111111/c0000000-0000-0000-0000-000000000002/field/sub/x.jpg');
  raise exception 'FAIL: nested field upload';
exception when insufficient_privilege then
  raise notice 'ok - field uploads only directly in field/';
end $$;
rollback;

begin;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
do $$
begin
  insert into public.tasks (org_id, case_id, assignee_id, role, kind, proof_path, done_at) values
    ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000002',
     '00000000-0000-0000-0000-0000000000f1', 'field', 'notary',
     '22222222-2222-2222-2222-222222222222/x/../y.pdf', '2000-01-01');
  raise exception 'FAIL: task inserted with progress';
exception when raise_exception then
  if sqlerrm like 'FAIL%' then raise; end if;
  raise notice 'ok - a new task cannot carry proof or completion';
end $$;
rollback;

begin;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
do $$
begin
  update public.tasks set case_id = 'c2000000-0000-0000-0000-000000000001'
   where assignee_id = '00000000-0000-0000-0000-0000000000f1';
  raise exception 'FAIL: admin linked a task to another office';
exception when check_violation then
  raise notice 'ok - even an admin cannot link a task to another office';
when raise_exception then
  if sqlerrm like 'FAIL%' then raise; end if;
  raise notice 'ok - even an admin cannot link a task to another office';
end $$;
rollback;

begin;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b9');
select pg_temp.expect((select count(*) from public.tasks) = 0, 'another office sees none of our tasks');
rollback;

-- AI spend guard
begin;
insert into public.ocr_jobs (org_id, document_id, provider_job_id, language, status, created_by)
select '11111111-1111-1111-1111-111111111111', 'e0000000-0000-0000-0000-000000000002', 'rl-' || g, 'en-IN',
       'completed', '00000000-0000-0000-0000-0000000000d2'
from generate_series(1, 3) g;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
select pg_temp.expect(public.ai_quota_ok(5, 100) and not public.ai_quota_ok(3, 100) and not public.ai_quota_ok(5, 3),
  'AI quota counts per user per hour and per org per day');
rollback;

-- approval integrity: an approved draft cannot be re-pointed at unapproved content
begin;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');
insert into public.draft_versions (org_id, draft_id, version, docx_path) values
  ('11111111-1111-1111-1111-111111111111', 'd0000000-0000-0000-0000-000000000001', 9,
   '11111111-1111-1111-1111-111111111111/c0000000-0000-0000-0000-000000000001/drafts/v9.docx');
update public.drafts set current_version = 9 where id = 'd0000000-0000-0000-0000-000000000001';
select pg_temp.expect(
  (select status from public.drafts where id = 'd0000000-0000-0000-0000-000000000001') = 'draft',
  'switching an approved draft to a new version sends it back to draft');
rollback;

do $$
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', true);
  set local role authenticated;
  begin
    insert into public.draft_versions (org_id, draft_id, version, docx_path, pdf_path) values
      ('11111111-1111-1111-1111-111111111111', 'd0000000-0000-0000-0000-000000000001', 10,
       '11111111-1111-1111-1111-111111111111/c0000000-0000-0000-0000-000000000001/drafts/v10.docx',
       '11111111-1111-1111-1111-111111111111/c0000000-0000-0000-0000-000000000001/drafts/forged.pdf');
    raise exception 'FAIL: drafter supplied a PDF for a draft version';
  exception when insufficient_privilege then
    raise notice 'ok - only the worker writes draft PDFs';
  end;
  reset role;
end $$;

-- case status follows the lifecycle; approved only through an approval
do $$
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', true);
  set local role authenticated;
  begin
    update public.cases set status = 'approved' where id = 'c0000000-0000-0000-0000-000000000002';
    raise exception 'FAIL: drafter set case approved directly';
  exception when insufficient_privilege then
    raise notice 'ok - case approved only through an approval';
  end;
  begin
    update public.cases set status = 'filed' where id = 'c0000000-0000-0000-0000-000000000002';
    raise exception 'FAIL: drafter skipped lifecycle stages';
  exception when check_violation then
    raise notice 'ok - drafter cannot skip lifecycle stages';
  end;
  reset role;
end $$;

begin;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');
update public.cases set status = 'notary_stamp' where id = 'c0000000-0000-0000-0000-000000000001';
select pg_temp.expect(
  (select status from public.cases where id = 'c0000000-0000-0000-0000-000000000001') = 'notary_stamp',
  'drafter can take the next lifecycle step');
rollback;

-- mediation report must be an uploaded file in the case mediation folder
do $$
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', true);
  set local role authenticated;
  begin
    insert into public.mediations (org_id, case_id, authority, report_path) values
      ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000001', 'DLSA',
       '11111111-1111-1111-1111-111111111111/c0000000-0000-0000-0000-000000000001/mediation/never-uploaded.pdf');
    raise exception 'FAIL: mediation report path without an uploaded file';
  exception when check_violation then
    raise notice 'ok - mediation report must exist in the mediation folder';
  end;
  reset role;
end $$;

-- field task text never carries identifiers (the field app writes through the API)
do $$
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', true);
  set local role authenticated;
  begin
    update public.tasks set note = 'Paid, receipt 98765 43210 1' where assignee_id = '00000000-0000-0000-0000-0000000000f1';
    raise exception 'FAIL: task note with a 10+ digit number accepted';
  exception when check_violation then
    raise notice 'ok - task notes cannot carry account or phone numbers';
  end;
  begin
    update public.tasks set note = 'PAN abcde1234f seen' where assignee_id = '00000000-0000-0000-0000-0000000000f1';
    raise exception 'FAIL: task note with a PAN accepted';
  exception when check_violation then
    raise notice 'ok - task notes cannot carry a PAN';
  end;
  reset role;
end $$;

-- ---------------------------------------------------------------- tenant isolation (multi-office)
-- Links must stay inside one office, even for writes that bypass RLS (service role / worker).
begin;
insert into public.courts (id, org_id, name, district, court_type, state) values
  ('c1000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Demo Court', 'Pune', 'civil', 'MH');
do $$
begin
  begin
    insert into public.cases (org_id, case_no_internal, court_id) values
      ('22222222-2222-2222-2222-222222222222', 'OTHER-1', 'c1000000-0000-0000-0000-000000000001');
    raise exception 'FAIL: case linked to another office''s court';
  exception when check_violation then
    raise notice 'ok - a case cannot use another office''s court (even bypassing RLS)';
  end;
  begin
    insert into public.cases (org_id, case_no_internal, assigned_drafter) values
      ('22222222-2222-2222-2222-222222222222', 'OTHER-2', '00000000-0000-0000-0000-0000000000d1');
    raise exception 'FAIL: case assigned to another office''s drafter';
  exception when check_violation then
    raise notice 'ok - a case cannot be assigned to another office''s user';
  end;
  begin
    update public.cases set org_id = '22222222-2222-2222-2222-222222222222'
     where id = 'c0000000-0000-0000-0000-000000000001';
    raise exception 'FAIL: a case moved to another office';
  exception when check_violation then
    raise notice 'ok - a case never moves to another office (even bypassing RLS)';
  end;
  begin
    update public.profiles set org_id = '22222222-2222-2222-2222-222222222222'
     where id = '00000000-0000-0000-0000-0000000000d1';
    raise exception 'FAIL: a user moved to another office';
  exception when check_violation then
    raise notice 'ok - a user never moves to another office (even bypassing RLS)';
  end;
  begin
    insert into public.parties (org_id, case_id, name, role, position) values
      ('22222222-2222-2222-2222-222222222222', 'c0000000-0000-0000-0000-000000000001', 'X', 'borrower', 1);
    raise exception 'FAIL: party attached to another office''s case';
  exception when check_violation then
    raise notice 'ok - child rows cannot hang off another office''s case';
  end;
end $$;
rollback;

begin;
-- c2000000-…-0001 is the other office's own case (fixture above).
do $$
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b9', true);
  set local role authenticated;
  begin
    insert into public.tasks (org_id, case_id, assignee_id, role, kind) values
      ('22222222-2222-2222-2222-222222222222', 'c2000000-0000-0000-0000-000000000001',
       '00000000-0000-0000-0000-0000000000f1', 'field', 'notary');
    raise exception 'FAIL: other office assigned a task to our field user';
  exception when check_violation then
    raise notice 'ok - an office cannot give tasks to another office''s users';
  end;
  begin
    insert into public.user_roles (user_id, org_id, role) values
      ('00000000-0000-0000-0000-0000000000d1', '22222222-2222-2222-2222-222222222222', 'admin');
    raise exception 'FAIL: other office granted a role to our user';
  exception when check_violation then
    raise notice 'ok - an office cannot grant roles to another office''s users';
  end;
  begin
    update public.profiles set org_id = '22222222-2222-2222-2222-222222222222'
     where id = '00000000-0000-0000-0000-0000000000d1';
    if found then raise exception 'FAIL: other office pulled our user across'; end if;
    raise notice 'ok - an office cannot pull another office''s user across';
  end;
  -- Sweep: nothing of the first office is visible in any org-scoped table.
  declare
    t text;
    n bigint;
  begin
    for t in select table_name from information_schema.columns
              where table_schema = 'public' and column_name = 'org_id' loop
      execute format('select count(*) from public.%I where org_id is distinct from %L', t, '22222222-2222-2222-2222-222222222222') into n;
      if n > 0 then raise exception 'FAIL: % rows of another office visible in %', n, t; end if;
    end loop;
    if exists (select 1 from public.organizations where id <> '22222222-2222-2222-2222-222222222222') then
      raise exception 'FAIL: another office is listed';
    end if;
    raise notice 'ok - no table shows another office''s rows';
  end;
  -- The same office keeps working normally.
  insert into public.tasks (org_id, case_id, assignee_id, role, kind) values
    ('22222222-2222-2222-2222-222222222222', 'c2000000-0000-0000-0000-000000000001',
     '00000000-0000-0000-0000-0000000000b9', 'admin', 'notary');
  raise notice 'ok - same-office links still work';
  reset role;
end $$;
rollback;

-- ---------------------------------------------------------------- office settings (20261026000000, 20261026010000)
update public.organizations set office_profile = '{"firmName": "Demo Legal Associates"}'
 where id = '11111111-1111-1111-1111-111111111111';

begin;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');
select pg_temp.expect((public.office_config() -> 'office_profile' ->> 'firmName') = 'Demo Legal Associates',
                      'a drafter reads the office profile through office_config()');
select pg_temp.expect((select name from public.organizations) = 'Demo Advocates', 'members still read the office name');
do $$ begin
  begin
    perform office_profile from public.organizations;
    raise exception 'FAIL: office_profile readable directly';
  exception when insufficient_privilege then raise notice 'ok - office_profile is not readable directly';
  end;
  begin
    perform public.update_office_settings('{"firmName": "Hijacked"}', '{}');
    raise exception 'FAIL: a drafter changed the office settings';
  exception when insufficient_privilege then raise notice 'ok - only an admin changes office settings';
  end;
end $$;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f1');
select pg_temp.expect(public.office_config() is null, 'field staff do not see the office profile or settings');
rollback;

begin;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select public.update_office_settings('{"firmName": "Demo Legal Associates", "advocates": ["ADV. A. DEMO"]}', '{"forum": "summary_suit", "margins": "office"}');
select pg_temp.expect((public.office_config() -> 'settings' ->> 'margins') = 'office', 'an admin sets the office settings');
reset role;
select pg_temp.expect(exists (select 1 from public.audit_log where entity = 'organizations'
                              and org_id = '11111111-1111-1111-1111-111111111111' and actor_id = '00000000-0000-0000-0000-00000000000a'),
                      'office settings changes are in the audit chain');
rollback;

begin;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b9');
select pg_temp.expect(coalesce(public.office_config() -> 'office_profile' ->> 'firmName', '') <> 'Demo Legal Associates',
                      'another office cannot read the office profile');
select public.update_office_settings('{"firmName": "Other"}', '{}');
reset role;
select pg_temp.expect((select office_profile ->> 'firmName' from public.organizations where id = '11111111-1111-1111-1111-111111111111') = 'Demo Legal Associates',
                      'another office''s admin changes only its own office');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b9');
update public.cases set signatory_name = 'Outsider' where id = 'c0000000-0000-0000-0000-000000000001';
reset role;
select pg_temp.expect((select signatory_name from public.cases where id = 'c0000000-0000-0000-0000-000000000001') is null,
                      'another office cannot set the signatory of a case');
rollback;

begin;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select pg_temp.expect((public.office_config() -> 'office_profile' ->> 'firmName') = 'Demo Legal Associates',
                      'an approver reads the office profile through office_config()');
do $$ begin
  begin
    perform settings from public.organizations;
    raise exception 'FAIL: settings readable directly';
  exception when insufficient_privilege then raise notice 'ok - settings are not readable directly';
  end;
  begin
    perform public.update_office_settings('{"firmName": "X"}', '{}');
    raise exception 'FAIL: an approver changed the office settings';
  exception when insufficient_privilege then raise notice 'ok - an approver cannot change office settings';
  end;
end $$;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f1');
do $$ begin
  begin
    perform public.update_office_settings('{"firmName": "X"}', '{}');
    raise exception 'FAIL: field staff changed the office settings';
  exception when insufficient_privilege then raise notice 'ok - field staff cannot change office settings';
  end;
end $$;
reset role;
select pg_temp.expect(not has_function_privilege('anon', 'public.office_config()', 'execute')
                      and not has_function_privilege('anon', 'public.update_office_settings(jsonb, jsonb)', 'execute'),
                      'anon cannot call the office settings functions');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
do $$ begin
  begin
    perform public.update_office_settings(null, '{}');
    raise exception 'FAIL: null profile accepted';
  exception when check_violation then raise notice 'ok - office settings must be JSON objects';
  end;
  begin
    perform public.update_office_settings('{}', '{"forum": "drt"}');
    raise exception 'FAIL: unknown forum accepted';
  exception when check_violation then raise notice 'ok - only known forum / margin values are stored';
  end;
  begin
    perform public.update_office_settings('{}', jsonb_build_object('x', repeat('a', 5000)));
    raise exception 'FAIL: oversized settings accepted';
  exception when check_violation then raise notice 'ok - oversized settings are refused';
  end;
end $$;
rollback;

-- Approver and field staff cannot change what the plaint prints.
insert into public.parties (id, org_id, case_id, role, name) values
  ('e0000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000001', 'borrower', 'M/s Demo Firm');
insert into public.loans (id, org_id, case_id) values
  ('e1000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000001');
begin;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
update public.parties set through_capacity = 'Proprietor', through_name = 'X' where id = 'e0000000-0000-0000-0000-000000000001';
update public.loans set executed_docs = '[{"title":"X","date":null}]' where id = 'e1000000-0000-0000-0000-000000000001';
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f1');
update public.parties set through_capacity = 'Proprietor', through_name = 'X' where id = 'e0000000-0000-0000-0000-000000000001';
update public.loans set executed_docs = '[{"title":"X","date":null}]' where id = 'e1000000-0000-0000-0000-000000000001';
reset role;
select pg_temp.expect((select through_name from public.parties where id = 'e0000000-0000-0000-0000-000000000001') is null
                      and (select executed_docs from public.loans where id = 'e1000000-0000-0000-0000-000000000001') = '[]'::jsonb,
                      'approver and field staff cannot edit "through" or executed documents');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');
update public.loans set executed_docs = '[{"title":"Demand Promissory Note","date":"2023-07-12"}]' where id = 'e1000000-0000-0000-0000-000000000001';
reset role;
select pg_temp.expect((select jsonb_array_length(executed_docs) from public.loans where id = 'e1000000-0000-0000-0000-000000000001') = 1,
                      'the assigned drafter can record executed documents');
rollback;

begin;
do $$ begin
  begin
    update public.organizations set office_profile = '[]' where id = '11111111-1111-1111-1111-111111111111';
    raise exception 'FAIL: office_profile accepted a non-object';
  exception when check_violation then raise notice 'ok - office_profile must be a JSON object';
  end;
  begin
    insert into public.parties (org_id, case_id, role, name, through_capacity)
    values ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000001', 'borrower', 'M/s Demo', 'Proprietor');
    raise exception 'FAIL: "through" capacity accepted without a name';
  exception when check_violation then raise notice 'ok - "through" needs both capacity and name';
  end;
  begin
    insert into public.loans (org_id, case_id, executed_docs)
    values ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000001', '{}');
    raise exception 'FAIL: executed_docs accepted a non-array';
  exception when check_violation then raise notice 'ok - executed_docs must be a JSON array';
  end;
  begin
    update public.cases set expenses_paise = -1 where id = 'c0000000-0000-0000-0000-000000000001';
    raise exception 'FAIL: negative expenses accepted';
  exception when check_violation then raise notice 'ok - claim heads cannot be negative';
  end;
end $$;
rollback;

-- admin may record approvals (20261029000000); maker-checker still binds the admin
begin;
insert into public.drafts (id, org_id, case_id, doc_kind, language, created_by, status) values
  ('d0000000-0000-0000-0000-0000000000a1', '11111111-1111-1111-1111-111111111111',
   'c0000000-0000-0000-0000-000000000002', 'vakalatnama', 'en', '00000000-0000-0000-0000-0000000000d2', 'in_approval'),
  ('d0000000-0000-0000-0000-0000000000a2', '11111111-1111-1111-1111-111111111111',
   'c0000000-0000-0000-0000-000000000002', 'address_memo', 'en', '00000000-0000-0000-0000-00000000000a', 'in_approval');
do $$
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
  set local role authenticated;
  begin
    insert into public.approvals (org_id, draft_id, decision)
    values ('11111111-1111-1111-1111-111111111111', 'd0000000-0000-0000-0000-0000000000a2', 'approved');
    raise exception 'FAIL: admin approved own draft';
  exception when check_violation then
    raise notice 'ok - admin cannot approve own draft';
  end;
  reset role;
end $$;
do $$
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', true);
  set local role authenticated;
  begin
    insert into public.approvals (org_id, draft_id, decision)
    values ('11111111-1111-1111-1111-111111111111', 'd0000000-0000-0000-0000-0000000000a1', 'approved');
    raise exception 'FAIL: field staff approved';
  exception when insufficient_privilege then
    raise notice 'ok - field staff cannot approve';
  end;
  reset role;
end $$;
-- an admin who adds a version to someone else's draft becomes an editor and cannot approve it
savepoint before_edit;
insert into public.draft_versions (org_id, draft_id, version, docx_path, created_by) values
  ('11111111-1111-1111-1111-111111111111', 'd0000000-0000-0000-0000-0000000000a1', 1,
   '11111111-1111-1111-1111-111111111111/c0000000-0000-0000-0000-000000000002/drafts/v.docx',
   '00000000-0000-0000-0000-00000000000a');
do $$
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
  set local role authenticated;
  begin
    insert into public.approvals (org_id, draft_id, decision)
    values ('11111111-1111-1111-1111-111111111111', 'd0000000-0000-0000-0000-0000000000a1', 'approved');
    raise exception 'FAIL: admin approved a draft they edited';
  exception when check_violation then
    raise notice 'ok - admin cannot approve a draft they edited';
  end;
  reset role;
end $$;
rollback to savepoint before_edit;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
insert into public.approvals (org_id, draft_id, decision)
values ('11111111-1111-1111-1111-111111111111', 'd0000000-0000-0000-0000-0000000000a1', 'approved');
select pg_temp.expect(
  (select status from public.drafts where id = 'd0000000-0000-0000-0000-0000000000a1') = 'approved',
  'admin can approve a draft written by someone else');
rollback;

-- how a value was verified is recorded, and only together with a verification (20261029010000)
begin;
do $$
begin
  insert into public.extracted_fields (org_id, case_id, field_key, verified_by, verified_at, verified_method)
  values ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000001', 'borrower_name',
          '00000000-0000-0000-0000-0000000000d1', now(), 'bulk');
  raise notice 'ok - bulk verification is recorded';
  begin
    insert into public.extracted_fields (org_id, case_id, field_key, verified_method)
    values ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000001', 'ifsc', 'single');
    raise exception 'FAIL: verification method without a verification';
  exception when check_violation then raise notice 'ok - method needs a verification';
  end;
  begin
    insert into public.extracted_fields (org_id, case_id, field_key, verified_by, verified_at, verified_method)
    values ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000001', 'facility_type',
            '00000000-0000-0000-0000-0000000000d1', now(), 'auto');
    raise exception 'FAIL: unknown verification method accepted';
  exception when check_violation then raise notice 'ok - only single or bulk';
  end;
end $$;
rollback;

-- invite_attempts (20261029020000): only the edge function writes; only the office's admins read
insert into public.invite_attempts (org_id, invited_by, email_sha256, outcome) values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-00000000000a', repeat('a', 64), 'sent');
begin;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect((select count(*) from public.invite_attempts) = 1, 'admin reads own office invite attempts');
rollback;
begin;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');
select pg_temp.expect((select count(*) from public.invite_attempts) = 0, 'drafter cannot read invite attempts');
rollback;
begin;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b9');
select pg_temp.expect((select count(*) from public.invite_attempts) = 0, 'other office admin cannot read invite attempts');
rollback;
do $$
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
  set local role authenticated;
  begin
    insert into public.invite_attempts (org_id, invited_by, email_sha256, outcome)
    values ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-00000000000a', repeat('b', 64), 'sent');
    raise exception 'FAIL: user wrote an invite attempt';
  exception when insufficient_privilege then raise notice 'ok - users cannot write invite attempts';
  end;
  reset role;
  begin
    insert into public.invite_attempts (org_id, invited_by, email_sha256, outcome)
    values ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000b9', repeat('c', 64), 'sent');
    raise exception 'FAIL: invite attempt by another office''s user';
  exception when check_violation then raise notice 'ok - invite attempt must be by a user of the same office';
  end;
end $$;

-- case archive (20261030000000): admins archive and restore; archived cases are admin-only and read-only
do $$
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', true);
  set local role authenticated;
  begin
    update public.cases set archived_at = now(), archived_by = auth.uid(), archive_reason = 'duplicate'
     where id = 'c0000000-0000-0000-0000-000000000002';
    raise exception 'FAIL: drafter archived a case';
  exception when insufficient_privilege then raise notice 'ok - only an admin archives a case';
  end;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
  begin
    delete from public.cases where id = 'c0000000-0000-0000-0000-000000000002';
    raise exception 'FAIL: admin deleted a case';
  exception when insufficient_privilege then raise notice 'ok - cases cannot be deleted from the app';
  end;
  begin
    update public.cases set archived_at = now(), archived_by = auth.uid(), archive_reason = null
     where id = 'c0000000-0000-0000-0000-000000000002';
    raise exception 'FAIL: archived without a reason';
  exception when check_violation then raise notice 'ok - archiving needs a reason';
  end;
end $$;

begin;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
update public.cases set archived_at = '2000-01-01', archived_by = '00000000-0000-0000-0000-0000000000d1',
       archive_reason = 'Filed twice by mistake'
 where id = 'c0000000-0000-0000-0000-000000000002';
select pg_temp.expect(
  (select archived_by = '00000000-0000-0000-0000-00000000000a' and archived_at > '2026-01-01'
     from public.cases where id = 'c0000000-0000-0000-0000-000000000002'),
  'archiver and time are the caller and the server clock');
select pg_temp.expect((select count(*) from public.cases) = 2, 'admin still sees an archived case');
select pg_temp.expect(not public.can_edit_case('c0000000-0000-0000-0000-000000000002'), 'archived case is not editable');
do $$
begin
  update public.cases set claim_amount_paise = 1 where id = 'c0000000-0000-0000-0000-000000000002';
  raise exception 'FAIL: edited an archived case';
exception when insufficient_privilege then raise notice 'ok - archived case is read-only, even for admins';
end $$;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
select pg_temp.expect((select count(*) from public.cases where id = 'c0000000-0000-0000-0000-000000000002') = 0,
  'assigned drafter no longer sees an archived case');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select pg_temp.expect((select count(*) from public.cases where id = 'c0000000-0000-0000-0000-000000000002') = 0,
  'approver no longer sees an archived case');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
update public.cases set archived_at = null, archived_by = null, archive_reason = null
 where id = 'c0000000-0000-0000-0000-000000000002';
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
select pg_temp.expect((select count(*) from public.cases where id = 'c0000000-0000-0000-0000-000000000002') = 1,
  'a restored case is visible and editable again');
select pg_temp.expect(public.can_edit_case('c0000000-0000-0000-0000-000000000002'), 'restored case is editable');
rollback;

-- archive hardening (20261030030000): no approval, field upload or admin write slips past an archive
begin;
-- CS-1's plaint is in approval; the admin archives the case.
update public.drafts set status = 'in_approval' where id = 'd0000000-0000-0000-0000-000000000001';
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
update public.cases set archived_at = now(), archived_by = auth.uid(), archive_reason = 'Opened twice'
 where id = 'c0000000-0000-0000-0000-000000000001';
select pg_temp.expect((select status from public.drafts where id = 'd0000000-0000-0000-0000-000000000001') = 'draft',
  'archiving sends papers waiting for approval back to draft');
reset role;
-- even if a paper were still in approval, the approver cannot decide it
update public.drafts set status = 'in_approval' where id = 'd0000000-0000-0000-0000-000000000001';
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
do $$
begin
  insert into public.approvals (org_id, draft_id, decision)
  values ('11111111-1111-1111-1111-111111111111', 'd0000000-0000-0000-0000-000000000001', 'approved');
  raise exception 'FAIL: approved a paper of an archived case';
exception when insufficient_privilege then raise notice 'ok - no approval on an archived case';
end $$;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
do $$
begin
  insert into public.documents (org_id, case_id, storage_path, sha256, doc_type, uploaded_by)
  values ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000001',
          '11111111-1111-1111-1111-111111111111/c0000000-0000-0000-0000-000000000001/scans/x.pdf', repeat('a', 64), 'scan', auth.uid());
  raise exception 'FAIL: admin added a document to an archived case';
exception when insufficient_privilege then raise notice 'ok - admins cannot write documents of an archived case';
end $$;
rollback;

begin;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
update public.cases set archived_at = now(), archived_by = auth.uid(), archive_reason = 'Bank withdrew'
 where id = 'c0000000-0000-0000-0000-000000000002';
select pg_temp.expect((select count(*) from public.tasks where case_id = 'c0000000-0000-0000-0000-000000000002'
                        and status in ('open', 'in_progress')) = 0, 'archiving cancels open field tasks');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f1');
select pg_temp.expect(not public.has_open_task('c0000000-0000-0000-0000-000000000002'), 'field staff cannot upload to an archived case');
rollback;

-- the plaint is locked at the notary; a new version of an approved plaint reopens drafting
begin;
update public.cases set status = 'approved' where id = 'c0000000-0000-0000-0000-000000000001';
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');
update public.drafts set current_version = current_version + 1 where id = 'd0000000-0000-0000-0000-000000000001';
select pg_temp.expect((select status from public.cases where id = 'c0000000-0000-0000-0000-000000000001') = 'drafting',
  'a new plaint version sends an approved case back to drafting');
reset role;
update public.cases set status = 'notary_stamp' where id = 'c0000000-0000-0000-0000-000000000001';
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');
do $$
begin
  update public.drafts set current_version = current_version + 1 where id = 'd0000000-0000-0000-0000-000000000001';
  raise exception 'FAIL: changed a plaint that went to the notary';
exception when insufficient_privilege then raise notice 'ok - the plaint is locked once it goes to the notary';
end $$;
do $$
begin
  insert into public.drafts (org_id, case_id, doc_kind, language)
  values ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000001', 'plaint', 'mr');
  raise exception 'FAIL: added a second plaint after the notary';
exception when insufficient_privilege then raise notice 'ok - no new plaint once it goes to the notary';
end $$;
rollback;

-- a draft cannot be relabelled or moved (20261030040000)
do $$
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
  set local role authenticated;
  begin
    update public.drafts set doc_kind = 'affidavit' where id = 'd0000000-0000-0000-0000-000000000001';
    raise exception 'FAIL: relabelled a draft';
  exception when insufficient_privilege then raise notice 'ok - a draft''s kind cannot change';
  end;
  begin
    update public.drafts set case_id = 'c0000000-0000-0000-0000-000000000002' where id = 'd0000000-0000-0000-0000-000000000001';
    raise exception 'FAIL: moved a draft to another case';
  exception when insufficient_privilege then raise notice 'ok - a draft cannot move to another case';
  end;
end $$;

-- only the uploader of a file may record it
insert into storage.objects (bucket_id, name, owner) values
  ('case-files', '11111111-1111-1111-1111-111111111111/c0000000-0000-0000-0000-000000000001/drafts/fix.docx',
   '00000000-0000-0000-0000-00000000000a');
begin;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect(public.uploaded_by_me('11111111-1111-1111-1111-111111111111/c0000000-0000-0000-0000-000000000001/drafts/fix.docx'),
  'the uploader owns the file');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');
select pg_temp.expect(not public.uploaded_by_me('11111111-1111-1111-1111-111111111111/c0000000-0000-0000-0000-000000000001/drafts/fix.docx'),
  'someone else''s upload cannot be recorded as mine');
rollback;

-- filing record (20261103000000 + filing_integrity / filing_integrity_2): approved → notary → e-filing
-- ready (needs a fresh bundle) → filed (only with a checked filing record) → CNR / filing no.
begin;
update public.cases set status = 'approved' where id = 'c0000000-0000-0000-0000-000000000002';
insert into public.drafts (id, org_id, case_id, doc_kind, language, created_by) values
  ('d0000000-0000-0000-0000-0000000000f9', '11111111-1111-1111-1111-111111111111',
   'c0000000-0000-0000-0000-000000000002', 'vakalatnama', 'en', '00000000-0000-0000-0000-0000000000d2');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
do $$
begin
  update public.cases set cnr_no = 'MHPU010012342026' where id = 'c0000000-0000-0000-0000-000000000002';
  raise exception 'FAIL: CNR before filing';
exception when check_violation then raise notice 'ok - no CNR before the suit is filed';
end $$;
update public.cases set status = 'notary_stamp' where id = 'c0000000-0000-0000-0000-000000000002';
do $$
begin
  insert into public.drafts (org_id, case_id, doc_kind, language, created_by)
  values ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000002', 'vakalatnama', 'en',
          '00000000-0000-0000-0000-0000000000d2');
  raise exception 'FAIL: new vakalatnama after notary';
exception when insufficient_privilege then raise notice 'ok - the vakalatnama is locked once it has gone to the notary';
end $$;
do $$
begin
  delete from public.drafts where id = 'd0000000-0000-0000-0000-0000000000f9';
  raise exception 'FAIL: vakalatnama deleted after notary';
exception when insufficient_privilege then raise notice 'ok - a sworn paper cannot be deleted after the notary';
end $$;
do $$
begin
  update public.cases set status = 'efiling_ready' where id = 'c0000000-0000-0000-0000-000000000002';
  raise exception 'FAIL: e-filing ready without a bundle';
exception when check_violation then raise notice 'ok - ready for e-filing needs a built bundle';
end $$;
do $$
begin
  insert into public.filings (org_id, case_id, efiling_no, filed_at, status)
  values ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000002', 'EF/X', now(), 'filed');
  raise exception 'FAIL: filing row before e-filing ready';
exception when insufficient_privilege then raise notice 'ok - no filing record before the case is ready for e-filing';
end $$;
insert into public.doc_jobs (id, org_id, case_id, kind, payload, created_by, created_at)
values ('e0000000-0000-0000-0000-0000000000b1', '11111111-1111-1111-1111-111111111111',
        'c0000000-0000-0000-0000-000000000002', 'efiling_bundle', '{}', '00000000-0000-0000-0000-0000000000d2',
        '2100-01-01');
select pg_temp.expect((select created_at from public.doc_jobs where id = 'e0000000-0000-0000-0000-0000000000b1') < '2100-01-01',
  'the database, not the client, sets when a bundle job was created');
reset role;
update public.doc_jobs set status = 'done' where id = 'e0000000-0000-0000-0000-0000000000b1';
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
update public.cases set status = 'efiling_ready' where id = 'c0000000-0000-0000-0000-000000000002';
do $$
begin
  update public.cases set status = 'filed' where id = 'c0000000-0000-0000-0000-000000000002';
  raise exception 'FAIL: filed without a filing record';
exception when check_violation then raise notice 'ok - filed needs the filing record';
end $$;
do $$
begin
  insert into public.filings (org_id, case_id, efiling_no, court_fee_paise, filed_at, status)
  values ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000002', 'EF/FAKE', 0, '1990-01-01', 'filed');
  raise exception 'FAIL: direct filing row dated 1990';
exception when check_violation then raise notice 'ok - a filing written directly is date-checked too';
end $$;
do $$
begin
  insert into public.filings (org_id, case_id, efiling_no, filed_at, status)
  values ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000002', 'EF/X', now(), 'objection');
  raise exception 'FAIL: non-filed row inserted';
exception when check_violation then raise notice 'ok - users add only the filing record itself';
end $$;
do $$
begin
  perform public.record_filing('c0000000-0000-0000-0000-000000000002', 'EF/2026/1234', current_date + 3, 1043000, 'GRN123');
  raise exception 'FAIL: future filing date';
exception when check_violation then raise notice 'ok - filing date cannot be in the future';
end $$;
do $$
begin
  perform public.record_filing('c0000000-0000-0000-0000-000000000002', 'EF/2026/1234', date '2001-01-01', 1043000, 'GRN123');
  raise exception 'FAIL: filing date before the case';
exception when check_violation then raise notice 'ok - filing date cannot be before the case was opened';
end $$;
do $$
declare u text;
begin
  foreach u in array array['00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000f1',
                           '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b9'] loop
    perform set_config('request.jwt.claim.sub', u, true);
    begin
      perform public.record_filing('c0000000-0000-0000-0000-000000000002', 'EF/2026/1234', current_date, 1, '');
      raise exception 'FAIL: % recorded a filing', u;
    exception when insufficient_privilege then null;
    end;
  end loop;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', true);
  raise notice 'ok - only the assigned drafter (or an admin) can record the filing';
end $$;
select public.record_filing('c0000000-0000-0000-0000-000000000002', 'EF/2026/1234',
  (now() at time zone 'Asia/Kolkata')::date, 1043000, 'GRN123');
select pg_temp.expect((select status from public.cases where id = 'c0000000-0000-0000-0000-000000000002') = 'filed'
  and (select count(*) from public.filings where case_id = 'c0000000-0000-0000-0000-000000000002') = 1,
  'recording the filing stores it and marks the case filed together');
do $$
begin
  perform public.record_filing('c0000000-0000-0000-0000-000000000002', 'EF/2026/9999', current_date, 1, '');
  raise exception 'FAIL: second filing';
exception when check_violation then raise notice 'ok - a case is filed once';
end $$;
do $$
begin
  update public.filings set court_fee_paise = 1 where case_id = 'c0000000-0000-0000-0000-000000000002';
  raise exception 'FAIL: drafter changed the filed court fee';
exception when insufficient_privilege then raise notice 'ok - only an admin can change a filing record';
end $$;
do $$
begin
  delete from public.filings where case_id = 'c0000000-0000-0000-0000-000000000002';
  raise exception 'FAIL: drafter deleted the filing';
exception when insufficient_privilege then raise notice 'ok - only an admin can remove a filing record';
end $$;
update public.cases set cnr_no = 'MHPU010012342026', filing_no = 'SCS/1234/2026' where id = 'c0000000-0000-0000-0000-000000000002';
select pg_temp.expect((select cnr_no from public.cases where id = 'c0000000-0000-0000-0000-000000000002') = 'MHPU010012342026',
  'assigned drafter records filing, CNR and filing number in order');
do $$
begin
  update public.cases set cnr_no = 'mhpu01-001234' where id = 'c0000000-0000-0000-0000-000000000002';
  raise exception 'FAIL: malformed CNR stored';
exception when check_violation then raise notice 'ok - CNR must be 16 characters in the eCourts shape';
end $$;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
update public.filings set court_fee_paise = 1043100 where case_id = 'c0000000-0000-0000-0000-000000000002';
select pg_temp.expect((select court_fee_paise from public.filings where case_id = 'c0000000-0000-0000-0000-000000000002') = 1043100,
  'an admin can correct a filing record');
do $$
begin
  update public.filings set filed_at = '1990-01-01' where case_id = 'c0000000-0000-0000-0000-000000000002';
  raise exception 'FAIL: admin back-dated a filing to 1990';
exception when check_violation then raise notice 'ok - an admin''s correction keeps the filing date in range';
end $$;
do $$
begin
  update public.filings set status = 'withdrawn' where case_id = 'c0000000-0000-0000-0000-000000000002';
  raise exception 'FAIL: filing withdrawn while the case is filed';
exception when check_violation then raise notice 'ok - a filed case keeps its filing record';
end $$;
do $$
begin
  update public.cases set status = 'efiling_ready' where id = 'c0000000-0000-0000-0000-000000000002';
  raise exception 'FAIL: case moved below filed with a CNR';
exception when check_violation then raise notice 'ok - moving a case back below filed needs the CNR cleared';
end $$;
update public.cases set cnr_no = null, filing_no = null, status = 'efiling_ready' where id = 'c0000000-0000-0000-0000-000000000002';
select pg_temp.expect((select status from public.filings where case_id = 'c0000000-0000-0000-0000-000000000002') = 'withdrawn',
  'moving a case back below filed withdraws its filing record');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
do $$
begin
  update public.cases set status = 'filed' where id = 'c0000000-0000-0000-0000-000000000002';
  raise exception 'FAIL: filed again on a withdrawn filing';
exception when check_violation then raise notice 'ok - a withdrawn filing does not count';
end $$;
rollback;

-- Opening a case from the bank's file (20261114000000): the admin's own intake area
begin;
grant delete on storage.objects to authenticated;  -- as on Supabase; the stub grants select/insert only
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
insert into storage.objects (bucket_id, name) values
  ('case-intake', '11111111-1111-1111-1111-111111111111/00000000-0000-0000-0000-00000000000a/1794000000000-3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b.pdf');
insert into public.case_intakes (id, org_id, storage_path, provider_job_id) values
  ('1a000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111',
   '11111111-1111-1111-1111-111111111111/00000000-0000-0000-0000-00000000000a/1794000000000-3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b.pdf', 'job-1');
select pg_temp.expect(
  (select count(*) from public.case_intakes) = 1
  and (select count(*) from storage.objects where bucket_id = 'case-intake') = 1,
  'an admin starts an intake in their own folder and sees it');
do $$
begin
  insert into storage.objects (bucket_id, name) values
    ('case-intake', '11111111-1111-1111-1111-111111111111/00000000-0000-0000-0000-0000000000d1/1794000000000-3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b.pdf');
  raise exception 'FAIL: wrote into another person''s intake folder';
exception when insufficient_privilege then raise notice 'ok - an admin cannot write into another person''s intake folder';
end $$;
do $$
begin
  insert into public.case_intakes (org_id, storage_path, provider_job_id) values
    ('11111111-1111-1111-1111-111111111111',
     '11111111-1111-1111-1111-111111111111/00000000-0000-0000-0000-0000000000d1/1794000000000-3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b.pdf', 'job-x');
  raise exception 'FAIL: intake row pointing at another person''s folder';
exception when check_violation then raise notice 'ok - an intake row points only at the admin''s own folder';
end $$;
do $$
begin
  update public.case_intakes set status = 'used' where id = '1a000000-0000-0000-0000-000000000001';
  raise exception 'FAIL: intake used before it was read';
exception when check_violation then raise notice 'ok - an intake is used only after it was read';
end $$;
update public.case_intakes set status = 'read', pages = 4 where id = '1a000000-0000-0000-0000-000000000001';
do $$
begin
  update public.case_intakes set status = 'used' where id = '1a000000-0000-0000-0000-000000000001';
  raise exception 'FAIL: used without a case';
exception when check_violation then raise notice 'ok - a used intake names the case it opened';
end $$;
do $$
begin
  update public.case_intakes set storage_path = '11111111-1111-1111-1111-111111111111/00000000-0000-0000-0000-00000000000a/1794000000001-3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b.pdf'
    where id = '1a000000-0000-0000-0000-000000000001';
  raise exception 'FAIL: intake file changed';
exception when insufficient_privilege then raise notice 'ok - an intake keeps its file and job';
end $$;
do $$
begin
  update public.case_intakes set status = 'used', case_id = 'c0000000-0000-0000-0000-000000000001'
    where id = '1a000000-0000-0000-0000-000000000001';
  raise exception 'FAIL: case opened from an unclaimed intake';
exception when check_violation then raise notice 'ok - an intake is claimed before its case is opened (20261114020000)';
end $$;
update public.case_intakes set opening_at = now() where id = '1a000000-0000-0000-0000-000000000001';
do $$
begin
  update public.case_intakes set opening_at = now() + interval '1 minute' where id = '1a000000-0000-0000-0000-000000000001';
  raise exception 'FAIL: intake claimed twice';
exception when check_violation then raise notice 'ok - an intake is claimed only once (no second case from one file)';
end $$;
update public.case_intakes set opening_at = null where id = '1a000000-0000-0000-0000-000000000001';
select pg_temp.expect((select opening_at from public.case_intakes where id = '1a000000-0000-0000-0000-000000000001') is null,
  'a claim is released when nothing was opened');
update public.case_intakes set opening_at = now() where id = '1a000000-0000-0000-0000-000000000001';
update public.case_intakes set status = 'used', case_id = 'c0000000-0000-0000-0000-000000000001'
  where id = '1a000000-0000-0000-0000-000000000001';
select pg_temp.expect(
  (select case_id from public.case_intakes where id = '1a000000-0000-0000-0000-000000000001') = 'c0000000-0000-0000-0000-000000000001',
  'opening the case links it to the intake');
do $$
begin
  update public.case_intakes set case_id = 'c0000000-0000-0000-0000-000000000002' where id = '1a000000-0000-0000-0000-000000000001';
  raise exception 'FAIL: intake re-linked';
exception when check_violation then raise notice 'ok - an intake is linked to its case only once';
end $$;
select pg_temp.expect(not public.ai_quota_ok(1, 1000) and public.ai_quota_ok(5, 1000),
  'the AI quota counts files read for new cases');
insert into public.case_intakes (id, org_id, storage_path, provider_job_id) values
  ('1a000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111',
   '11111111-1111-1111-1111-111111111111/00000000-0000-0000-0000-00000000000a/1794000000002-3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b.pdf', 'job-2');
update public.case_intakes set status = 'discarded' where id = '1a000000-0000-0000-0000-000000000002';
select pg_temp.expect((select status from public.case_intakes where id = '1a000000-0000-0000-0000-000000000002') = 'discarded',
  'an upload can be dropped while the AI is still reading it (20261114010000)');
do $$
begin
  update public.case_intakes set status = 'read' where id = '1a000000-0000-0000-0000-000000000002';
  raise exception 'FAIL: discarded intake revived';
exception when check_violation then raise notice 'ok - a dropped upload stays dropped';
end $$;
delete from storage.objects where bucket_id = 'case-intake';
select pg_temp.expect((select count(*) from storage.objects where bucket_id = 'case-intake') = 0,
  'the admin removes their intake file');
delete from public.case_intakes;
reset role;
select pg_temp.expect((select count(*) from public.case_intakes) = 2, 'intake rows are never deleted (the quota counts them)');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');
select pg_temp.expect((select count(*) from public.case_intakes) = 0, 'a drafter does not see the admin''s intakes');
do $$
begin
  insert into storage.objects (bucket_id, name) values
    ('case-intake', '11111111-1111-1111-1111-111111111111/00000000-0000-0000-0000-0000000000d1/1794000000000-3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b.pdf');
  raise exception 'FAIL: drafter used the intake area';
exception when insufficient_privilege then raise notice 'ok - only admins open cases from a file';
end $$;
reset role;
-- a second admin of the same office, and the other office's admin
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a2', 'admin2@example.test');
insert into public.profiles (id, org_id, full_name) values ('00000000-0000-0000-0000-0000000000a2', '11111111-1111-1111-1111-111111111111', 'Admin Two');
insert into public.user_roles (user_id, org_id, role) values ('00000000-0000-0000-0000-0000000000a2', '11111111-1111-1111-1111-111111111111', 'admin');
insert into storage.objects (bucket_id, name) values
  ('case-intake', '11111111-1111-1111-1111-111111111111/00000000-0000-0000-0000-00000000000a/1794000000009-3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b.pdf');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
select pg_temp.expect((select count(*) from public.case_intakes) = 0
  and (select count(*) from storage.objects where bucket_id = 'case-intake') = 0,
  'another admin of the same office sees neither the intakes nor the files of the first');
do $$
begin
  insert into storage.objects (bucket_id, name) values
    ('case-intake', '11111111-1111-1111-1111-111111111111/00000000-0000-0000-0000-00000000000a/1794000000010-3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b.pdf');
  raise exception 'FAIL: second admin wrote into the first admin''s intake folder';
exception when insufficient_privilege then raise notice 'ok - another admin of the same office cannot write into the first admin''s folder';
end $$;
delete from storage.objects where bucket_id = 'case-intake';
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b9');
select pg_temp.expect((select count(*) from public.case_intakes) = 0, 'another office sees no intakes');
select pg_temp.expect((select count(*) from storage.objects where bucket_id = 'case-intake') = 0,
  'another office sees no intake files');
delete from storage.objects where bucket_id = 'case-intake';
reset role;
select pg_temp.expect((select count(*) from storage.objects where bucket_id = 'case-intake') = 1,
  'neither the second admin nor the other office could delete the first admin''s file');
rollback;

-- Marathi name and address of a party (20261112000000): same access as the rest of the row
begin;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
update public.parties set name_mr = 'चाचणी नाव' where case_id = 'c0000000-0000-0000-0000-000000000001';
select pg_temp.expect((select count(*) from public.parties where name_mr is not null) = 0,
  'an unassigned drafter cannot write a party''s Marathi name');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');
update public.parties set name_mr = 'चाचणी नाव', address_mr = 'नमुना पत्ता, पुणे' where case_id = 'c0000000-0000-0000-0000-000000000001';
select pg_temp.expect(
  (select count(*) from public.parties where case_id = 'c0000000-0000-0000-0000-000000000001' and name_mr is null) = 0
  and (select count(*) from public.parties where case_id = 'c0000000-0000-0000-0000-000000000001') > 0,
  'the assigned drafter writes a party''s Marathi name and address');
rollback;

-- hearings, disposal and limitation events (20261109000000)
create or replace function pg_temp.ist_today() returns date language sql as $$
  select (now() at time zone 'Asia/Kolkata')::date
$$;
begin;
update public.cases set status = 'filed' where id = 'c0000000-0000-0000-0000-000000000002';
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
do $$
begin
  update public.cases set status = 'listed' where id = 'c0000000-0000-0000-0000-000000000002';
  raise exception 'FAIL: listed without a hearing date';
exception when check_violation then raise notice 'ok - a case is listed only with a hearing date';
end $$;
insert into public.hearings (id, org_id, case_id, hearing_date, purpose, created_by, created_at) values
  ('a1000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111',
   'c0000000-0000-0000-0000-000000000002', pg_temp.ist_today() + 10, 'first_date',
   '00000000-0000-0000-0000-0000000000d2', '2100-01-01');
select pg_temp.expect((select status from public.cases where id = 'c0000000-0000-0000-0000-000000000002') = 'listed'
  and (select created_at from public.hearings where id = 'a1000000-0000-0000-0000-000000000002') < '2100-01-01',
  'the first hearing date lists the case; the database sets when it was entered');
do $$
begin
  update public.hearings set outcome = 'Decreed' where id = 'a1000000-0000-0000-0000-000000000002';
  raise exception 'FAIL: outcome before the date';
exception when check_violation then raise notice 'ok - an outcome is written only once the date has come';
end $$;
do $$
begin
  insert into public.hearings (org_id, case_id, hearing_date, purpose, created_by)
  values ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000002', pg_temp.ist_today() + 900, 'other',
          '00000000-0000-0000-0000-0000000000d2');
  raise exception 'FAIL: hearing three years ahead';
exception when check_violation then raise notice 'ok - a hearing date is within two years';
end $$;
do $$
begin
  insert into public.hearings (org_id, case_id, hearing_date, purpose, created_by)
  values ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000002', date '2001-01-01', 'other',
          '00000000-0000-0000-0000-0000000000d2');
  raise exception 'FAIL: hearing before the case existed';
exception when check_violation then raise notice 'ok - a hearing date is not before the case was opened';
end $$;
do $$
declare u text;
begin
  foreach u in array array['00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000f1',
                           '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b9'] loop
    perform set_config('request.jwt.claim.sub', u, true);
    begin
      insert into public.hearings (org_id, case_id, hearing_date, purpose, created_by)
      values ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000002', pg_temp.ist_today() + 20, 'other', u::uuid);
      raise exception 'FAIL: % added a hearing date', u;
    exception when insufficient_privilege or check_violation then null;
    end;
    begin
      perform public.record_hearing('a1000000-0000-0000-0000-000000000002', 'x', null, null);
      raise exception 'FAIL: % wrote up a hearing', u;
    exception when insufficient_privilege or check_violation then null;
    end;
  end loop;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b9', true);
  if (select count(*) from public.hearings) <> 0 then raise exception 'FAIL: another office reads the hearing diary'; end if;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', true);
  raise notice 'ok - only the assigned drafter (or an admin) keeps the hearing diary; other offices see nothing';
end $$;
reset role;
insert into public.hearings (id, org_id, case_id, hearing_date, purpose, created_by) values
  ('a1000000-0000-0000-0000-000000000003', '11111111-1111-1111-1111-111111111111',
   'c0000000-0000-0000-0000-000000000002', pg_temp.ist_today() - 3, 'summons', '00000000-0000-0000-0000-0000000000d2');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
select public.record_hearing('a1000000-0000-0000-0000-000000000003', '  Summons served; adjourned  ', pg_temp.ist_today() + 30, 'written_statement');
select pg_temp.expect(
  (select outcome from public.hearings where id = 'a1000000-0000-0000-0000-000000000003') = 'Summons served; adjourned'
  and (select count(*) from public.hearings where case_id = 'c0000000-0000-0000-0000-000000000002'
        and hearing_date = pg_temp.ist_today() + 30 and purpose = 'written_statement') = 1,
  'writing up a date and entering the next one happen together');
do $$
begin
  delete from public.hearings where id = 'a1000000-0000-0000-0000-000000000003';
  raise exception 'FAIL: written-up hearing deleted';
exception when insufficient_privilege then raise notice 'ok - a written-up hearing cannot be deleted';
end $$;
do $$
begin
  update public.hearings set hearing_date = pg_temp.ist_today() - 1 where id = 'a1000000-0000-0000-0000-000000000003';
  raise exception 'FAIL: written-up hearing re-dated';
exception when insufficient_privilege then raise notice 'ok - a written-up hearing keeps its date';
end $$;
do $$
begin
  update public.hearings set outcome = null where id = 'a1000000-0000-0000-0000-000000000003';
  raise exception 'FAIL: outcome cleared to reopen a written-up hearing';
exception when insufficient_privilege then raise notice 'ok - the outcome of a written-up hearing cannot be cleared';
end $$;
do $$
begin
  update public.hearings set outcome = 'Rewritten history' where id = 'a1000000-0000-0000-0000-000000000003';
  raise exception 'FAIL: drafter rewrote a hearing outcome';
exception when insufficient_privilege then raise notice 'ok - only an admin corrects what was written for a hearing';
end $$;
do $$
begin
  update public.cases set status = 'disposed' where id = 'c0000000-0000-0000-0000-000000000002';
  raise exception 'FAIL: disposed without date and result';
exception when check_violation then raise notice 'ok - a disposal needs its date and result';
end $$;
do $$
begin
  update public.cases set status = 'disposed', disposal = 'decreed', disposed_on = pg_temp.ist_today() + 2
   where id = 'c0000000-0000-0000-0000-000000000002';
  raise exception 'FAIL: disposal dated in the future';
exception when check_violation then raise notice 'ok - a disposal is not dated in the future';
end $$;
do $$
begin
  update public.cases set disposal = 'decreed', disposed_on = pg_temp.ist_today() where id = 'c0000000-0000-0000-0000-000000000002';
  raise exception 'FAIL: disposal details on a case still in court';
exception when check_violation then raise notice 'ok - disposal details belong to a disposed case';
end $$;
update public.cases set status = 'disposed', disposal = 'decreed', disposed_on = pg_temp.ist_today()
 where id = 'c0000000-0000-0000-0000-000000000002';
select pg_temp.expect((select status from public.cases where id = 'c0000000-0000-0000-0000-000000000002') = 'disposed',
  'the assigned drafter records the disposal');
do $$
begin
  update public.cases set disposal = 'dismissed' where id = 'c0000000-0000-0000-0000-000000000002';
  raise exception 'FAIL: drafter changed a recorded disposal';
exception when insufficient_privilege then raise notice 'ok - only an admin changes a recorded disposal';
end $$;
do $$
begin
  insert into public.hearings (org_id, case_id, hearing_date, purpose, created_by)
  values ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000002', pg_temp.ist_today() + 40, 'other',
          '00000000-0000-0000-0000-0000000000d2');
  raise exception 'FAIL: hearing date on a disposed case';
exception when insufficient_privilege then raise notice 'ok - a disposed case takes no more hearing dates';
end $$;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
update public.cases set disposal = 'settled' where id = 'c0000000-0000-0000-0000-000000000002';
select pg_temp.expect((select disposal from public.cases where id = 'c0000000-0000-0000-0000-000000000002') = 'settled',
  'an admin can correct a recorded disposal');
rollback;

-- removing the only date un-lists the case (20261111000000)
begin;
update public.cases set status = 'filed' where id = 'c0000000-0000-0000-0000-000000000002';
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
insert into public.hearings (id, org_id, case_id, hearing_date, purpose, created_by) values
  ('a1000000-0000-0000-0000-000000000009', '11111111-1111-1111-1111-111111111111',
   'c0000000-0000-0000-0000-000000000002', pg_temp.ist_today() + 12, 'first_date', '00000000-0000-0000-0000-0000000000d2');
delete from public.hearings where id = 'a1000000-0000-0000-0000-000000000009';
select pg_temp.expect((select status from public.cases where id = 'c0000000-0000-0000-0000-000000000002') = 'filed',
  'a case whose only hearing date is removed is filed again, not listed');
rollback;

begin;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
insert into public.limitation_events (org_id, case_id, kind, event_date, note, created_by) values
  ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000002', 'acknowledgment',
   pg_temp.ist_today() - 30, 'Balance confirmation letter', '00000000-0000-0000-0000-0000000000d2');
select pg_temp.expect((select count(*) from public.limitation_events) = 1, 'the assigned drafter records an acknowledgement');
do $$
begin
  insert into public.limitation_events (org_id, case_id, kind, event_date, created_by) values
    ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000002', 'part_payment',
     pg_temp.ist_today() + 1, '00000000-0000-0000-0000-0000000000d2');
  raise exception 'FAIL: part-payment dated tomorrow';
exception when check_violation then raise notice 'ok - an acknowledgement or payment is not dated in the future';
end $$;
do $$
declare u text;
begin
  foreach u in array array['00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000f1',
                           '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b9'] loop
    perform set_config('request.jwt.claim.sub', u, true);
    begin
      insert into public.limitation_events (org_id, case_id, kind, event_date, created_by) values
        ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000002', 'part_payment', pg_temp.ist_today() - 1, u::uuid);
      raise exception 'FAIL: % recorded a limitation event', u;
    exception when insufficient_privilege or check_violation then null;
    end;
  end loop;
  if (select count(*) from public.limitation_events) <> 0 then raise exception 'FAIL: another office reads limitation events'; end if;
  raise notice 'ok - limitation events are written by the case''s editor and hidden from other offices';
end $$;
rollback;

-- firm code (20261030010000): the sign-in page learns a firm's name from its code, nothing more
update public.organizations set slug = 'demo-adv' where id = '11111111-1111-1111-1111-111111111111';
begin;
set local role anon;
select pg_temp.expect(public.firm_by_code(' DEMO-adv ') = 'Demo Advocates', 'firm found by its code');
select pg_temp.expect(public.firm_by_code('other') is null, 'unknown code finds nothing');
select pg_temp.expect(public.firm_by_code('') is null, 'empty code finds nothing');
rollback;
begin;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');
select pg_temp.expect((select slug from public.organizations) = 'demo-adv',
  'a signed-in member reads their own firm code (sign-in checks it)');
rollback;
do $$
begin
  update public.organizations set slug = '9bad code' where id = '22222222-2222-2222-2222-222222222222';
  raise exception 'FAIL: invalid firm code stored';
exception when check_violation then raise notice 'ok - firm codes are lower-case letters, digits and hyphens';
end $$;
do $$
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
  set local role authenticated;
  update public.organizations set slug = 'renamed' where id = '11111111-1111-1111-1111-111111111111';
  if (select slug from public.organizations where id = '11111111-1111-1111-1111-111111111111') <> 'demo-adv' then
    raise exception 'FAIL: office admin changed the firm code';
  end if;
  raise notice 'ok - an office admin cannot change the firm code';
exception when insufficient_privilege then raise notice 'ok - an office admin cannot change the firm code';
end $$;

-- ---------------------------------------------------------------- super admin (platform)
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000e9', 'super@example.test'),
  ('00000000-0000-0000-0000-0000000000e8', 'new-person@example.test');
insert into public.organizations (id, name) values ('99999999-9999-9999-9999-999999999999', 'Platform (test)');
insert into public.profiles (id, org_id, full_name) values
  ('00000000-0000-0000-0000-0000000000e9', '99999999-9999-9999-9999-999999999999', 'Super');
insert into public.user_roles (user_id, org_id, role) values
  ('00000000-0000-0000-0000-0000000000e9', '99999999-9999-9999-9999-999999999999', 'admin');
insert into public.platform_admins (user_id) values ('00000000-0000-0000-0000-0000000000e9');

select pg_temp.expect(
  public.scheme_year_start('2026-04-01', '2026-11-16') = '2026-04-01'
  and public.scheme_year_start('2026-04-01', '2027-03-31') = '2026-04-01'
  and public.scheme_year_start('2026-04-01', '2027-04-01') = '2027-04-01'
  and public.scheme_year_start('2027-01-01', '2026-11-16') = '2027-01-01',
  'the scheme year starts on the anniversary of valid_from');

-- an office admin is not a super admin, cannot become one and cannot use the super admin's switches
do $$
declare
  org1 constant uuid := '11111111-1111-1111-1111-111111111111';
  org2 constant uuid := '22222222-2222-2222-2222-222222222222';
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
  set local role authenticated;
  if public.is_platform_admin() or (select count(*) from public.platform_admins) <> 0 then
    raise exception 'FAIL: an office admin is, or sees, a super admin';
  end if;
  begin
    insert into public.platform_admins (user_id) values ('00000000-0000-0000-0000-00000000000a');
    raise exception 'FAIL: an office admin made themselves super admin';
  exception when insufficient_privilege then
    raise notice 'ok - nobody can make themselves a super admin';
  end;
  begin
    perform public.platform_set_scheme(org1, 'Free for ever', 'yearly', null, null, current_date, null, 'warn', null, null, null);
    raise exception 'FAIL: an office admin set a scheme';
  exception when insufficient_privilege then
    raise notice 'ok - only the super admin sets a scheme';
  end;
  begin
    insert into public.office_schemes (org_id, scheme_name, period, valid_from) values (org1, 'Free for ever', 'yearly', current_date);
    raise exception 'FAIL: an office admin wrote a scheme row';
  exception when insufficient_privilege then
    raise notice 'ok - a scheme cannot be written directly';
  end;
  begin
    perform public.platform_set_suspended(org2, true, 'rival');
    raise exception 'FAIL: an office admin paused an office';
  exception when insufficient_privilege then
    raise notice 'ok - only the super admin pauses an office';
  end;
  begin
    perform 1 from public.organizations where suspended_at is not null;
    raise exception 'FAIL: an office member read the paused flag directly';
  exception when insufficient_privilege then
    raise notice 'ok - the paused flag is not readable directly';
  end;
  if (select count(*) from public.office_scheme_state()) <> 0
     or (select count(*) from public.office_scheme_state(org2)) <> 0
     or (select count(*) from public.office_usage_monthly(org2, 12)) <> 0 then
    raise exception 'FAIL: an office admin read another office''s scheme or usage';
  end if;
  raise notice 'ok - an office admin reads no other office''s scheme or usage';
  if (select count(*) from public.office_scheme_state(org1)) <> 1 or (select count(*) from public.office_usage_monthly(org1, 12)) <> 12 then
    raise exception 'FAIL: an office admin cannot read their own office''s scheme and usage';
  end if;
  raise notice 'ok - an office admin reads their own office''s scheme and 12 months of usage';

  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', true);
  if (select count(*) from public.office_scheme_state(org1)) <> 0 or (select count(*) from public.office_usage_monthly(org1, 12)) <> 0 then
    raise exception 'FAIL: a drafter read the office''s scheme';
  end if;
  raise notice 'ok - the scheme and usage are the admin''s business, not a drafter''s';
  reset role;
end $$;

-- the super admin sees every office's counts, and none of its content
begin;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e9');
select pg_temp.expect(
  (select count(*) from public.office_scheme_state() where id in ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222')) = 2
  and (select cases_total from public.office_scheme_state('11111111-1111-1111-1111-111111111111')) >= 2
  and (select is_platform from public.office_scheme_state('99999999-9999-9999-9999-999999999999')),
  'the super admin sees every office with its counts');
select pg_temp.expect(
  (select count(*) from public.cases) = 0 and (select count(*) from public.parties) = 0 and (select count(*) from public.drafts) = 0
  and (select count(*) from public.profiles where org_id <> '99999999-9999-9999-9999-999999999999') = 0
  and (select count(*) from public.audit_log where org_id <> '99999999-9999-9999-9999-999999999999') = 0,
  'but none of an office''s cases, parties, papers, people or audit trail');
rollback;

-- a scheme: set by the super admin, audited in the office's chain, enforced on new cases, seats and AI readings
begin;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e9');
select public.platform_set_scheme('11111111-1111-1111-1111-111111111111', 'Monthly – Office', 'monthly', 0, null,
  (now() at time zone 'Asia/Kolkata')::date - 40, null, 'block', 0, 5, 'test');
reset role;
select pg_temp.expect(
  (select count(*) from public.audit_log where entity = 'office_schemes' and org_id = '11111111-1111-1111-1111-111111111111'
     and actor_id = '00000000-0000-0000-0000-0000000000e9') = 1,
  'a scheme change is in the office''s own audit chain, under the super admin''s name');
do $$
begin
  insert into public.profiles (id, org_id, full_name) values
    ('00000000-0000-0000-0000-0000000000e8', '11111111-1111-1111-1111-111111111111', 'Sixth Person');
  raise exception 'FAIL: a person was added beyond the office''s seats';
exception when sqlstate 'CS001' then
  raise notice 'ok - an office cannot have more people than its seats';
end $$;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect((select scheme_name from public.office_schemes) = 'Monthly – Office', 'the office admin reads its own scheme');
select pg_temp.expect(not public.ai_quota_ok(60, 1000), 'the office''s own AI cap replaces the default');
do $$
begin
  insert into public.cases (org_id, case_no_internal) values ('11111111-1111-1111-1111-111111111111', 'CS-LIMIT-M');
  raise exception 'FAIL: a case was opened over the monthly limit';
exception when sqlstate 'CS001' then
  if sqlerrm <> 'scheme: monthly limit' then raise exception 'FAIL: wrong reason: %', sqlerrm; end if;
  raise notice 'ok - at the monthly limit a blocking scheme refuses new cases';
end $$;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000e9');
select public.platform_set_scheme('11111111-1111-1111-1111-111111111111', 'Yearly – Office', 'yearly', null, 1,
  (now() at time zone 'Asia/Kolkata')::date - 40, null, 'block', null, null, null);
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
do $$
begin
  insert into public.cases (org_id, case_no_internal) values ('11111111-1111-1111-1111-111111111111', 'CS-LIMIT-Y');
  raise exception 'FAIL: a case was opened over the yearly limit';
exception when sqlstate 'CS001' then
  if sqlerrm <> 'scheme: yearly limit' then raise exception 'FAIL: wrong reason: %', sqlerrm; end if;
  raise notice 'ok - at the yearly limit too';
end $$;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000e9');
select public.platform_set_scheme('11111111-1111-1111-1111-111111111111', 'Yearly – Office', 'yearly', null, null,
  (now() at time zone 'Asia/Kolkata')::date - 400, (now() at time zone 'Asia/Kolkata')::date - 1, 'block', null, null, null);
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
do $$
begin
  insert into public.cases (org_id, case_no_internal) values ('11111111-1111-1111-1111-111111111111', 'CS-EXPIRED');
  raise exception 'FAIL: a case was opened after the scheme ended';
exception when sqlstate 'CS001' then
  if sqlerrm <> 'scheme: expired' then raise exception 'FAIL: wrong reason: %', sqlerrm; end if;
  raise notice 'ok - and after the scheme has ended';
end $$;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000e9');
select public.platform_set_scheme('11111111-1111-1111-1111-111111111111', 'Yearly – Office', 'yearly', 0, 0,
  (now() at time zone 'Asia/Kolkata')::date - 400, (now() at time zone 'Asia/Kolkata')::date - 1, 'warn', null, null, null);
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
insert into public.cases (org_id, case_no_internal) values ('11111111-1111-1111-1111-111111111111', 'CS-WARN');
select pg_temp.expect(public.ai_quota_ok(60, 1000), 'a scheme that only warns refuses nothing (and without a cap the default applies)');
-- the worker (service role) is held to a blocking scheme too: a bulk upload cannot open cases past it
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e9');
select public.platform_set_scheme('11111111-1111-1111-1111-111111111111', 'Monthly – Office', 'monthly', 0, null,
  (now() at time zone 'Asia/Kolkata')::date - 40, null, 'block', null, null, null);
reset role;
do $$
begin
  set local role service_role;
  insert into public.cases (org_id, case_no_internal) values ('11111111-1111-1111-1111-111111111111', 'BATCH-OVER');
  raise exception 'FAIL: the worker opened a case past a blocking scheme';
exception when sqlstate 'CS001' then
  raise notice 'ok - cases opened by the worker are held to the scheme too';
end $$;
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b9');
insert into public.cases (org_id, case_no_internal) values ('22222222-2222-2222-2222-222222222222', 'OTHER-NO-SCHEME');
select pg_temp.expect(true, 'an office without a scheme has no limit');
rollback;

-- pausing an office: its people see and change nothing, whatever they call; another office is untouched
begin;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e9');
do $$
begin
  begin
    perform public.platform_set_suspended('99999999-9999-9999-9999-999999999999', true, 'oops');
    raise exception 'FAIL: the super admin paused their own office';
  exception when check_violation then
    raise notice 'ok - the super admin''s own office cannot be paused';
  end;
  begin
    perform public.platform_set_suspended('11111111-1111-1111-1111-111111111111', true, '  ');
    raise exception 'FAIL: an office was paused without a reason';
  exception when check_violation then
    raise notice 'ok - pausing needs a reason';
  end;
end $$;
select public.platform_set_suspended('11111111-1111-1111-1111-111111111111', true, 'Payment overdue');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect(
  public.current_org_id() is null and not public.has_role('admin')
  and (select count(*) from public.cases) = 0 and (select count(*) from public.profiles) = 0
  and (select count(*) from public.office_scheme_state('11111111-1111-1111-1111-111111111111')) = 0,
  'a paused office''s admin sees nothing');
select pg_temp.expect(
  (public.my_access() ->> 'suspended')::boolean and public.my_access() ->> 'reason' = 'Payment overdue',
  'and is told that the office is paused, and why');
select pg_temp.expect(not public.ai_quota_ok(60, 1000), 'a paused office has no AI quota');
do $$
begin
  insert into public.cases (org_id, case_no_internal) values ('11111111-1111-1111-1111-111111111111', 'CS-PAUSED');
  raise exception 'FAIL: a paused office opened a case';
exception when insufficient_privilege then
  raise notice 'ok - a paused office can write nothing';
end $$;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');
select pg_temp.expect((select count(*) from public.cases) = 0 and (select count(*) from storage.objects) = 0,
  'nor do its drafters see cases or files');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b9');
select pg_temp.expect(public.current_org_id() = '22222222-2222-2222-2222-222222222222' and not (public.my_access() ->> 'suspended')::boolean,
  'another office is not affected');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000e9');
select public.platform_set_suspended('11111111-1111-1111-1111-111111111111', false, null);
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect((select count(*) from public.cases) >= 2 and public.has_role('admin'), 'resumed, the office works again');
reset role;
select pg_temp.expect(
  (select count(*) from public.audit_log where entity = 'organizations' and org_id = '11111111-1111-1111-1111-111111111111'
     and actor_id = '00000000-0000-0000-0000-0000000000e9') = 2,
  'pausing and resuming are in the office''s audit chain');

-- the super admin opens a new office and seats its first admin; nobody else can
insert into auth.users (id, email, invited_at) values ('00000000-0000-0000-0000-0000000000e7', 'first-admin@example.test', now());
insert into auth.users (id, email, invited_at, email_confirmed_at, last_sign_in_at) values
  ('00000000-0000-0000-0000-0000000000e6', 'signed-up@example.test', null, now(), now()),
  ('00000000-0000-0000-0000-0000000000e5', 'old-invite@example.test', now() - interval '3 days', null, null);
set local role anon;
do $$
begin
  perform public.platform_create_office('Anon Firm', 'anon-firm');
  raise exception 'FAIL: anon opened an office';
exception when insufficient_privilege then
  raise notice 'ok - anon cannot call the new-office functions';
end $$;
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
do $$
begin
  perform public.platform_create_office('Rival Firm', 'rival');
  raise exception 'FAIL: an office admin opened an office';
exception when insufficient_privilege then
  raise notice 'ok - an office admin cannot open an office';
end $$;
do $$
begin
  perform public.platform_seat_admin('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000e7', 'Planted');
  raise exception 'FAIL: an office admin seated a login';
exception when insufficient_privilege then
  raise notice 'ok - an office admin cannot seat a login through the super admin''s function';
end $$;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e9');
create temp table new_office as select public.platform_create_office('  New Firm (test)  ', 'NewFirm') as id;
select pg_temp.expect(
  (select name = 'New Firm (test)' and slug = 'newfirm' from public.organizations where id = (select id from new_office)),
  'the super admin opens an office; the name is trimmed and the firm code lower-cased');
do $$
begin
  perform public.platform_create_office('Copy Firm', 'newfirm');
  raise exception 'FAIL: a firm code was used twice';
exception when unique_violation then
  raise notice 'ok - a firm code is used once';
end $$;
do $$
begin
  perform public.platform_create_office('Bad Code Firm', '1-bad code');
  raise exception 'FAIL: a bad firm code was accepted';
exception when check_violation then
  raise notice 'ok - a bad firm code is refused';
end $$;
do $$
begin
  perform public.platform_seat_admin('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-00000000000a', 'Moved');
  raise exception 'FAIL: a login was moved out of its office';
exception when unique_violation then
  raise notice 'ok - a login that has an office cannot be seated in another';
end $$;
do $$
begin
  perform public.platform_seat_admin((select id from new_office), '00000000-0000-0000-0000-0000000000e6', 'Self Signed');
  raise exception 'FAIL: a login that signed itself up was seated';
exception when foreign_key_violation then
  raise notice 'ok - a login that confirmed or signed in by itself cannot be seated';
end $$;
do $$
begin
  perform public.platform_seat_admin((select id from new_office), '00000000-0000-0000-0000-0000000000e5', 'Old Invite');
  raise exception 'FAIL: a stale invitation was seated';
exception when foreign_key_violation then
  raise notice 'ok - only a login invited in the last day can be seated';
end $$;
do $$
begin
  perform public.platform_seat_admin('12345678-1234-1234-1234-123456789012', '00000000-0000-0000-0000-0000000000e7', 'Nowhere');
  raise exception 'FAIL: a login was seated in no office';
exception when foreign_key_violation then
  raise notice 'ok - a login cannot be seated in an office that does not exist';
end $$;
select public.platform_seat_admin((select id from new_office), '00000000-0000-0000-0000-0000000000e7', 'First Admin');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e7');
select pg_temp.expect(
  public.current_org_id() = (select id from new_office) and public.has_role('admin') and not public.has_role('drafter')
  and (select count(*) from public.cases) = 0,
  'the seated admin is an admin of the new office only and sees no other office''s cases');
select pg_temp.expect(not public.is_platform_admin(), 'the new office''s admin is not a super admin');
reset role;
select pg_temp.expect(
  exists (select 1 from public.audit_log where entity = 'organizations' and action = 'insert'
          and org_id = (select id from new_office) and actor_id = '00000000-0000-0000-0000-0000000000e9'),
  'opening an office is in its audit chain, by the super admin');

-- invoices from the super admin's console
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
do $$
begin
  perform public.platform_set_billing_plan('11111111-1111-1111-1111-111111111111', '2026-01-01',
    '[{"upTo": null, "ratePaise": 100}]', 0, null, '27', null);
  raise exception 'FAIL: an office admin set its own billing plan';
exception when insufficient_privilege then
  raise notice 'ok - an office admin cannot set a billing plan';
end $$;
do $$
begin
  perform public.platform_issue_invoice('11111111-1111-1111-1111-111111111111', 'PS', '27AAPFU0939F1ZV', '2030-01-01', '2030-01-31',
    '[{"description": "x", "qty": 1, "ratePaise": 0, "amountPaise": 0}]', 0, 0, 0, 0, 0);
  raise exception 'FAIL: an office admin issued an invoice';
exception when insufficient_privilege then
  raise notice 'ok - an office admin cannot issue an invoice';
end $$;
do $$
begin
  perform * from public.platform_invoices(null);
  raise exception 'FAIL: an office admin listed every office''s invoices';
exception when insufficient_privilege then
  raise notice 'ok - an office admin cannot list invoices of all offices';
end $$;

do $$
begin
  perform public.platform_set_invoice_status('12345678-1234-1234-1234-123456789012', 'cancelled', null);
  raise exception 'FAIL: an office admin changed an invoice';
exception when insufficient_privilege then
  raise notice 'ok - an office admin cannot mark invoices paid or cancelled';
end $$;
do $$
begin
  perform * from public.platform_billing_plans('22222222-2222-2222-2222-222222222222');
  raise exception 'FAIL: an office admin read another office''s plan';
exception when insufficient_privilege then
  raise notice 'ok - an office admin cannot read plans through the super admin''s function';
end $$;
select pg_temp.expect(public.billable_suit_packs('22222222-2222-2222-2222-222222222222', '2000-01-01', '2100-12-31') = 0,
  'another office''s suit packs count as 0 for an office admin');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000e9');
select public.platform_set_billing_plan('22222222-2222-2222-2222-222222222222', '2026-01-01',
  '[{"upTo": null, "ratePaise": 0}]', 100000, null, '29', null);
do $$
begin
  perform public.platform_issue_invoice('22222222-2222-2222-2222-222222222222', 'PS', '27AAPFU0939F1ZV', '2030-01-01', '2030-01-31',
    '[{"description": "Monthly fee", "qty": 1, "ratePaise": 100, "amountPaise": 100}]', 100, 0, 0, 18, 118);
  raise exception 'FAIL: an invoice went out without a SAC';
exception when check_violation then
  if sqlerrm <> 'gst: SAC missing' then raise; end if;
  raise notice 'ok - no invoice without a SAC code';
end $$;
select public.platform_set_billing_plan('22222222-2222-2222-2222-222222222222', '2026-01-01',
  '[{"upTo": null, "ratePaise": 0}]', 100000, null, '29', '998213');
do $$
begin
  perform public.platform_issue_invoice('22222222-2222-2222-2222-222222222222', 'PS', '27AAPFU0939F1ZV', '2030-01-01', '2030-01-31',
    '[{"description": "Monthly fee", "qty": 1, "ratePaise": 100, "amountPaise": 100}]', 100, 0, 0, 18, 118);
  raise exception 'FAIL: an invoice went out without the office''s address';
exception when check_violation then
  if sqlerrm <> 'gst: recipient address missing' then raise; end if;
  raise notice 'ok - no invoice without the office''s address';
end $$;
select public.platform_set_billing_plan('22222222-2222-2222-2222-222222222222', '2026-01-01',
  '[{"upTo": null, "ratePaise": 0}]', 100000, null, '29', '998213', 'Synthetic address, Bengaluru');
do $$
declare g text;
begin
  foreach g in array array[null, '', '29AAPFU0939F1ZV', 'NOT-A-GSTIN'] loop
    begin
      perform public.platform_issue_invoice('22222222-2222-2222-2222-222222222222', 'PS', g, '2030-01-01', '2030-01-31',
        '[{"description": "Monthly fee", "qty": 1, "ratePaise": 100, "amountPaise": 100}]', 100, 0, 0, 18, 118);
      raise exception 'FAIL: an invoice went out with supplier GSTIN %', g;
    exception when check_violation then
      if sqlerrm <> 'gst: supplier GSTIN missing' then raise; end if;
    end;
  end loop;
  raise notice 'ok - no invoice without the supplier''s own GSTIN';
end $$;
select pg_temp.expect((select count(*) from public.platform_invoices('22222222-2222-2222-2222-222222222222')) = 0,
  'a refused invoice uses up no number');
select public.platform_set_billing_plan('11111111-1111-1111-1111-111111111111', '2026-01-01',
  '[{"upTo": 100, "ratePaise": 150000}, {"upTo": null, "ratePaise": 60000}]', 1000000, null, '27', '998213', 'Synthetic address, Pune');
select public.platform_set_billing_plan('11111111-1111-1111-1111-111111111111', '2026-01-01',
  '[{"upTo": null, "ratePaise": 60000}]', 500000, null, '27', '998213', 'Synthetic address, Pune');
select pg_temp.expect(
  (select count(*) = 1 and min(minimum_paise) = 500000 from public.platform_billing_plans('11111111-1111-1111-1111-111111111111')),
  'the super admin sets an office''s billing plan; the same start date replaces it');
select pg_temp.expect(public.billable_suit_packs('11111111-1111-1111-1111-111111111111', '2000-01-01', '2100-12-31') >= 0,
  'the super admin can count an office''s suit packs');
do $$
begin
  perform public.platform_issue_invoice('11111111-1111-1111-1111-111111111111', 'PS', '27AAPFU0939F1ZV', '2030-01-01', '2030-01-31',
    '[{"description": "Monthly fee", "qty": 2, "ratePaise": 100, "amountPaise": 300}]', 300, 27, 27, 0, 354);
  raise exception 'FAIL: a line with a wrong amount was accepted';
exception when check_violation then
  raise notice 'ok - each line must be qty x rate';
end $$;
do $$
begin
  perform public.platform_issue_invoice('11111111-1111-1111-1111-111111111111', 'PS', '27AAPFU0939F1ZV', '2030-01-01', '2030-01-31',
    '[{"description": "Monthly fee", "qty": 1, "ratePaise": 100, "amountPaise": 100}]', 999, 0, 0, 0, 999);
  raise exception 'FAIL: lines not adding up were accepted';
exception when check_violation then
  raise notice 'ok - the lines must add up to the taxable value';
end $$;
do $$
begin
  perform public.platform_issue_invoice('11111111-1111-1111-1111-111111111111', 'PS', '27AAPFU0939F1ZV', '2030-01-01', '2030-01-31',
    '[{"description": "Monthly fee", "qty": 1, "ratePaise": 100, "amountPaise": 100}]', 100, 0, 0, 18, 118);
  raise exception 'FAIL: IGST inside Maharashtra was accepted';
exception when check_violation then
  raise notice 'ok - the GST split must match the place of supply';
end $$;
do $$
begin
  perform public.platform_issue_invoice('11111111-1111-1111-1111-111111111111', 'PSXY', '27AAPFU0939F1ZV', '2030-01-01', '2030-01-31',
    '[{"description": "Monthly fee", "qty": 1, "ratePaise": 100, "amountPaise": 100}]', 100, 9, 9, 0, 118);
  raise exception 'FAIL: a 4-character prefix was accepted';
exception when check_violation then
  raise notice 'ok - the invoice prefix is at most 3 characters';
end $$;
create temp table inv1 as select * from public.platform_issue_invoice('11111111-1111-1111-1111-111111111111', 'PS', '27AAPFU0939F1ZV',
  '2030-01-01', '2030-01-31', '[{"description": "Monthly fee", "qty": 1, "ratePaise": 500000, "amountPaise": 500000}]',
  500000, 45000, 45000, 0, 590000);
create temp table inv2 as select * from public.platform_issue_invoice('22222222-2222-2222-2222-222222222222', 'PS', '27AAPFU0939F1ZV',
  '2030-01-01', '2030-01-31', '[{"description": "Monthly fee", "qty": 1, "ratePaise": 100000, "amountPaise": 100000}]',
  100000, 0, 0, 18000, 118000);
select pg_temp.expect(
  (select invoice_no from inv1) ~ '^PS/\d{4}-\d{2}/\d{4}$'
  and right((select invoice_no from inv2), 4)::int = right((select invoice_no from inv1), 4)::int + 1,
  'invoice numbers run in one sequence across offices');
do $$
begin
  perform public.platform_issue_invoice('11111111-1111-1111-1111-111111111111', 'PS', '27AAPFU0939F1ZV', '2030-01-01', '2030-01-31',
    '[{"description": "Again", "qty": 1, "ratePaise": 100, "amountPaise": 100}]', 100, 9, 9, 0, 118);
  raise exception 'FAIL: a period was invoiced twice';
exception when unique_violation then
  raise notice 'ok - a period has one live invoice';
end $$;
do $$
begin
  perform public.platform_set_invoice_status((select id from inv1), 'paid', ' ');
  raise exception 'FAIL: paid without a reference';
exception when check_violation then
  raise notice 'ok - marking paid needs a payment reference';
end $$;
select public.platform_set_invoice_status((select id from inv1), 'paid', 'NEFT-12345');
select public.platform_set_billing_plan('11111111-1111-1111-1111-111111111111', '2026-01-01',
  '[{"upTo": null, "ratePaise": 60000}]', 500000, null, '29', '998213');
select pg_temp.expect(
  (select recipient_state = '27' and sac_code = '998213' and recipient_address = 'Synthetic address, Pune' and supplier_gstin = '27AAPFU0939F1ZV' from public.platform_invoices(null) where id = (select id from inv1)),
  'an issued invoice keeps the GST details it was issued with');
select pg_temp.expect(
  (select status = 'paid' and payment_ref = 'NEFT-12345' and paid_at is not null from public.platform_invoices(null) where id = (select id from inv1)),
  'the super admin marks an invoice paid');
do $$
begin
  perform public.platform_set_invoice_status((select id from inv1), 'paid', 'OTHER-REF');
  raise exception 'FAIL: payment details changed';
exception when raise_exception then
  raise notice 'ok - payment details are recorded once';
end $$;
select public.platform_set_invoice_status((select id from inv2), 'cancelled', null);
select public.platform_issue_invoice('22222222-2222-2222-2222-222222222222', 'PS', '27AAPFU0939F1ZV', '2030-01-01', '2030-01-31',
  '[{"description": "Monthly fee", "qty": 1, "ratePaise": 90000, "amountPaise": 90000}]', 90000, 0, 0, 16200, 106200);
select pg_temp.expect(
  (select count(*) from public.platform_invoices('22222222-2222-2222-2222-222222222222')) = 2,
  'a cancelled period can be invoiced again');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect(
  (select status from public.invoices where id = (select id from inv1)) = 'paid'
  and not exists (select 1 from public.invoices where org_id <> '11111111-1111-1111-1111-111111111111'),
  'the office''s admin sees the invoice, and no other office''s');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');
select pg_temp.expect((select count(*) from public.invoices) = 0, 'a drafter sees no invoices');
reset role;
select pg_temp.expect(
  exists (select 1 from public.audit_log where entity = 'invoices' and org_id = '11111111-1111-1111-1111-111111111111'
          and actor_id = '00000000-0000-0000-0000-0000000000e9'),
  'issuing an invoice is in the office''s audit chain, by the super admin');
rollback;

-- ---------------------------------------------------------------- route of a suit (20270102000000)
begin;
update public.cases set assigned_approver = '00000000-0000-0000-0000-0000000000a1'
  where id = 'c0000000-0000-0000-0000-000000000002';
insert into public.cases (id, org_id, case_no_internal, assigned_drafter, assigned_approver, created_by, claim_amount_paise,
                          suit_type, is_commercial, needs_12a)
  values ('c0000000-0000-0000-0000-0000000000e1', '11111111-1111-1111-1111-111111111111', 'CS-ROUTE',
          '00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000a',
          50000000, 'summary_o37', true, true);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
do $$
begin
  perform public.set_suit_route('c0000000-0000-0000-0000-0000000000e1', 'summary_civil', 'Personal loan, not commercial');
  raise exception 'FAIL: a drafter decided the route';
exception when insufficient_privilege then
  raise notice 'ok - a drafter cannot decide the route';
end $$;
do $$
begin
  update public.cases set suit_route = 'commercial' where id = 'c0000000-0000-0000-0000-0000000000e1';
  raise exception 'FAIL: a drafter wrote the route';
exception when insufficient_privilege then
  raise notice 'ok - a drafter cannot write the route directly';
end $$;
do $$
begin
  update public.cases set needs_12a = false where id = 'c0000000-0000-0000-0000-0000000000e1';
  raise exception 'FAIL: a drafter dropped Section 12A';
exception when insufficient_privilege then
  raise notice 'ok - a drafter cannot drop Section 12A';
end $$;
do $$
begin
  update public.cases set claim_amount_paise = null, needs_12a = false where id = 'c0000000-0000-0000-0000-0000000000e1';
  raise exception 'FAIL: a drafter dropped Section 12A by emptying the claim';
exception when insufficient_privilege then
  raise notice 'ok - emptying the claim does not drop Section 12A';
end $$;
update public.cases set claim_amount_paise = 20000000, needs_12a = false, is_commercial = false
  where id = 'c0000000-0000-0000-0000-0000000000e1';
do $$
begin
  update public.cases set claim_amount_paise = 50000000 where id = 'c0000000-0000-0000-0000-0000000000e1';
  raise exception 'FAIL: the claim came back to Rs 5 lakh without Section 12A';
exception when insufficient_privilege then
  raise notice 'ok - a claim raised into the commercial range brings Section 12A back';
end $$;
select pg_temp.expect((select not needs_12a from public.cases where id = 'c0000000-0000-0000-0000-0000000000e1'),
  'Section 12A goes when the claim falls below Rs 3 lakh');
update public.cases set claim_amount_paise = 50000000, needs_12a = true, is_commercial = true
  where id = 'c0000000-0000-0000-0000-0000000000e1';
update public.cases set claim_amount_paise = 250000000, needs_12a = false, is_commercial = false
  where id = 'c0000000-0000-0000-0000-0000000000e1';
select pg_temp.expect((select not needs_12a from public.cases where id = 'c0000000-0000-0000-0000-0000000000e1'),
  'Section 12A goes when the claim reaches the DRT limit');
update public.cases set claim_amount_paise = 50000000, needs_12a = true, is_commercial = true
  where id = 'c0000000-0000-0000-0000-0000000000e1';
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
do $$
begin
  perform public.set_suit_route('c0000000-0000-0000-0000-0000000000e1', 'summary_civil', 'no');
  raise exception 'FAIL: no reason was asked';
exception when check_violation then
  raise notice 'ok - leaving mediation out needs a reason';
end $$;
select public.set_suit_route('c0000000-0000-0000-0000-0000000000e1', 'summary_civil', 'Personal loan; not a commercial dispute');
select pg_temp.expect(
  (select suit_type = 'summary_o37' and not is_commercial and not needs_12a and suit_route_at is not null
          and suit_route_by = '00000000-0000-0000-0000-0000000000a1'
   from public.cases where id = 'c0000000-0000-0000-0000-0000000000e1'),
  'the approver decides the route; who and when are recorded');
select public.set_suit_route('c0000000-0000-0000-0000-0000000000e1', 'commercial_summary', null);
select pg_temp.expect(
  (select suit_type = 'summary_o37' and is_commercial and needs_12a from public.cases where id = 'c0000000-0000-0000-0000-0000000000e1'),
  'a commercial summary suit keeps Section 12A');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b9');
do $$
begin
  perform public.set_suit_route('c0000000-0000-0000-0000-0000000000e1', 'commercial', null);
  raise exception 'FAIL: another office decided the route';
exception when insufficient_privilege then
  raise notice 'ok - another office''s admin cannot decide the route';
end $$;
reset role;
update public.cases set status = 'in_approval' where id = 'c0000000-0000-0000-0000-0000000000e1';
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
do $$
begin
  perform public.set_suit_route('c0000000-0000-0000-0000-0000000000e1', 'commercial', null);
  raise exception 'FAIL: route changed during approval';
exception when object_not_in_prerequisite_state then
  raise notice 'ok - the route is fixed once the plaint is in approval';
end $$;
rollback;

-- a Marathi plaint is a second copy: only the English plaint moves the case (20270102010000)
begin;
insert into public.drafts (id, org_id, case_id, doc_kind, language, created_by, status, current_version) values
  ('d0000000-0000-0000-0000-0000000000c1', '11111111-1111-1111-1111-111111111111',
   'c0000000-0000-0000-0000-000000000001', 'plaint', 'mr', '00000000-0000-0000-0000-0000000000d1', 'in_approval', 1);
update public.cases set status = 'in_approval', assigned_approver = '00000000-0000-0000-0000-0000000000a1'
 where id = 'c0000000-0000-0000-0000-000000000001';
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
insert into public.approvals (org_id, draft_id, decision)
values ('11111111-1111-1111-1111-111111111111', 'd0000000-0000-0000-0000-0000000000c1', 'approved');
reset role;
select pg_temp.expect((select status from public.drafts where id = 'd0000000-0000-0000-0000-0000000000c1') = 'approved',
  'the Marathi plaint itself is approved');
select pg_temp.expect((select status from public.cases where id = 'c0000000-0000-0000-0000-000000000001') = 'in_approval',
  'approving the Marathi plaint does not approve the case');
update public.cases set status = 'approved' where id = 'c0000000-0000-0000-0000-000000000001';
update public.drafts set current_version = 2 where id = 'd0000000-0000-0000-0000-0000000000c1';
select pg_temp.expect((select status from public.cases where id = 'c0000000-0000-0000-0000-000000000001') = 'approved',
  'a new Marathi version does not reopen an approved case');
rollback;

-- a DRT Original Application moves the case like a plaint (20270102020000)
begin;
insert into public.drafts (id, org_id, case_id, doc_kind, language, created_by, status, current_version) values
  ('d0000000-0000-0000-0000-0000000000c2', '11111111-1111-1111-1111-111111111111',
   'c0000000-0000-0000-0000-000000000001', 'original_application', 'en', '00000000-0000-0000-0000-0000000000d1', 'in_approval', 1);
update public.cases set status = 'in_approval', assigned_approver = '00000000-0000-0000-0000-0000000000a1'
 where id = 'c0000000-0000-0000-0000-000000000001';
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
insert into public.approvals (org_id, draft_id, decision)
values ('11111111-1111-1111-1111-111111111111', 'd0000000-0000-0000-0000-0000000000c2', 'approved');
reset role;
select pg_temp.expect((select status from public.cases where id = 'c0000000-0000-0000-0000-000000000001') = 'approved',
  'approving the DRT Original Application approves the case');
rollback;

select pg_temp.expect(
  not exists (select 1 from pg_tables where schemaname = 'public' and not rowsecurity),
  'RLS enabled on every public table');

\echo 'ALL RLS TESTS PASSED'
