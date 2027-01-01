-- The advocate's recorded choice of route for a bank claim of Rs 3 lakh or more (below the DRT
-- limit). Order XXXVII does not by itself take a commercial dispute out of the Commercial Courts
-- Act or Section 12A mediation, so dropping them is a decision of the assigned approver (the
-- advocate) or the admin, with a written reason, never a default.
-- Values match SuitRouteDecision in packages/domain/src/commercial.ts.

alter table public.cases
  add column suit_route text check (suit_route in ('commercial', 'commercial_summary', 'summary_civil')),
  add column suit_route_reason text check (char_length(suit_route_reason) <= 1000),
  add column suit_route_by uuid references public.profiles (id),
  add column suit_route_at timestamptz,
  add constraint cases_suit_route_reason check (
    suit_route is distinct from 'summary_civil' or char_length(btrim(coalesce(suit_route_reason, ''))) >= 10
  );

create index cases_suit_route_by_idx on public.cases (suit_route_by);

-- Only the admin or the case's own approver changes the decision, by whatever route the update
-- comes; who and when are written here, never taken from the client.
create or replace function public.guard_suit_route() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.suit_route is not null or new.suit_route_reason is not null or new.suit_route_by is not null or new.suit_route_at is not null then
      raise exception 'The route of a suit is decided on the case, after it is opened' using errcode = '42501';
    end if;
    return new;
  end if;
  -- A drafter cannot quietly drop Section 12A from a commercial claim: it goes only with a decision,
  -- urgent interim relief, or a claim known to be outside the commercial range. An emptied claim
  -- is not known to be outside it; and a claim that comes into the range must carry the flag. A
  -- case already in the range without the flag (opened before this rule) can still be edited.
  if auth.uid() is not null and not new.needs_12a and not new.urgent_interim_relief
     and new.suit_route is distinct from 'summary_civil'
     and coalesce(new.claim_amount_paise, 30000000) >= 30000000 and coalesce(new.claim_amount_paise, 30000000) < 200000000
     and (old.needs_12a or (new.claim_amount_paise is not null and (
       old.urgent_interim_relief or old.suit_route is not distinct from 'summary_civil'
       or old.claim_amount_paise is null or old.claim_amount_paise < 30000000 or old.claim_amount_paise >= 200000000)))
     and not public.has_role('admin') then
    raise exception 'Section 12A mediation can be dropped only by the advocate''s decision on the route' using errcode = '42501';
  end if;
  if (new.suit_route, new.suit_route_reason, new.suit_route_by, new.suit_route_at)
     is not distinct from (old.suit_route, old.suit_route_reason, old.suit_route_by, old.suit_route_at) then
    return new;
  end if;
  if auth.uid() is not null and not (
    public.has_role('admin') or (public.has_role('approver') and old.assigned_approver = auth.uid())
  ) then
    raise exception 'Only the approver of this case or the admin decides the route of the suit' using errcode = '42501';
  end if;
  if auth.uid() is not null then
    new.suit_route_by := auth.uid();
    new.suit_route_at := now();
  end if;
  return new;
end $$;
revoke execute on function public.guard_suit_route() from public, anon, authenticated;

create trigger cases_guard_suit_route before insert or update on public.cases
  for each row execute function public.guard_suit_route();

-- The approver has no update right on cases, so the decision goes through this function. It also
-- sets the suit type and the Section 12A flag that follow from it (same rules as suitRoute()).
create or replace function public.set_suit_route(p_case uuid, p_route text, p_reason text) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  c public.cases%rowtype;
begin
  select * into c from public.cases where id = p_case and org_id = public.current_org_id() for update;
  if not found or not (
    public.has_role('admin') or (public.has_role('approver') and c.assigned_approver = auth.uid())
  ) then
    raise exception 'Only the approver of this case or the admin decides the route of the suit' using errcode = '42501';
  end if;
  if p_route is null or p_route not in ('commercial', 'commercial_summary', 'summary_civil') then
    raise exception 'Unknown route' using errcode = '22023';
  end if;
  if c.archived_at is not null
     or c.status not in ('bank_call', 'case_created', 'docs_uploaded', 'extraction_review', 'notice_generated', 'notice_sent', 'mediation_12a', 'drafting') then
    raise exception 'The plaint is in approval or later: return it to drafting first' using errcode = '55000';
  end if;
  -- Rs 3 lakh (Commercial Courts Act s.2(1)(i)) to under Rs 20 lakh (DRT), in paise.
  if coalesce(c.claim_amount_paise, 0) < 30000000 or c.claim_amount_paise >= 200000000 then
    raise exception 'There is a route to decide only for claims from Rs 3 lakh to under Rs 20 lakh' using errcode = '22023';
  end if;
  update public.cases set
    suit_route = p_route,
    suit_route_reason = nullif(btrim(p_reason), ''),
    suit_type = (case p_route when 'commercial' then 'commercial' else 'summary_o37' end)::public.suit_type,
    is_commercial = p_route <> 'summary_civil',
    needs_12a = p_route <> 'summary_civil' and not c.urgent_interim_relief
  where id = p_case;
end $$;
revoke execute on function public.set_suit_route(uuid, text, text) from public, anon;
grant execute on function public.set_suit_route(uuid, text, text) to authenticated;
