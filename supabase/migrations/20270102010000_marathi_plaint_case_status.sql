-- A Marathi plaint is a second copy of the paper: the English one is filed (the bundle takes only
-- English papers), so only the English plaint may move the case. Without this, approving or
-- returning the Marathi plaint would approve or reopen the case on its own.
-- The notary lock still covers papers in both languages.

create or replace function public.apply_approval() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  d record;
begin
  update public.drafts
     set status = new.decision::public.draft_status
   where id = new.draft_id
  returning case_id, doc_kind, language into d;

  if d.doc_kind = 'plaint' and d.language::text = 'en' then
    update public.cases
       set status = case when new.decision = 'approved' then 'approved' else 'drafting' end::public.case_status
     where id = d.case_id and status = 'in_approval';
  end if;
  return null;
end $$;

create or replace function public.guard_suit_version() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  st public.case_status;
  locked constant text[] := array['plaint', 'original_application', 'affidavit', 'statement_of_truth', 'vakalatnama'];
begin
  if (new.doc_kind::text <> all (locked) and old.doc_kind::text <> all (locked))
     or new.current_version is not distinct from old.current_version then
    return new;
  end if;
  select status into st from public.cases where id = new.case_id;
  if current_setting('role', true) = 'authenticated'
     and st in ('notary_stamp', 'efiling_ready', 'filed', 'listed', 'disposed') then
    raise exception 'this paper has gone to the notary or the court' using errcode = 'insufficient_privilege';
  end if;
  if st = 'approved' and new.doc_kind::text in ('plaint', 'original_application') and new.language::text = 'en' then
    update public.cases set status = 'drafting' where id = new.case_id;
  end if;
  return new;
end $$;
