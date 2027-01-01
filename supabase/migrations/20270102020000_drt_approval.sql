-- A DRT Original Application is the suit paper of a bank debt of Rs 20 lakh or more, as the plaint is
-- of a civil suit. Its approval never moved the case, so a DRT case could not get past drafting.
-- Same rule as 20270102010000 otherwise: only the English paper moves the case.

create or replace function public.apply_approval() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  d record;
begin
  update public.drafts
     set status = new.decision::public.draft_status
   where id = new.draft_id
  returning case_id, doc_kind, language into d;

  if d.doc_kind::text in ('plaint', 'original_application') and d.language::text = 'en' then
    update public.cases
       set status = case when new.decision = 'approved' then 'approved' else 'drafting' end::public.case_status
     where id = d.case_id and status = 'in_approval';
  end if;
  return null;
end $$;
