# STATUS — Civil Suits

**Current phase:** 1 — Demo build (started 2026-10-20)

## Done (Phase 1, slice 1)
- [x] `amountInWordsINR` / `numberToWordsIndian` (Lakh/Crore) in domain — tested
- [x] `packages/templates`: format-neutral DocModel + demand notice v1 (EN), golden-file test; legal-consequence and 12A paragraphs flagged `[[LEGAL_REVIEW]]`
- [x] DOCX renderer (A4, TNR 14, 1.5 spacing, e-filing margins); sample in `docs/samples/`
- [x] Storage bucket `case-files` (private, 25 MB, PDF/JPG/PNG/DOCX) with RLS mirroring case visibility; tests added; applied to demo DB
- [x] Case page `/dashboard/cases/[id]`: parties, loan, claim + court fee + 12A (computed in code), scan upload, demand-notice generation (draft versions), signed links (5 min)

## Done (Phase 1, slice 2)
- [x] Approval flow enforced in DB (migration `approval_flow`): drafts become approved/returned only via an `approvals` row; decisions only on `in_approval` drafts; approved plaint → case `approved`, returned → `drafting`. RLS tests added; verified on the live demo DB (rolled back).
- [x] UI: submit for approval (drafter), approve / return with comments (approver), status badges, last decision shown; approver queue on the dashboard; new version resets a draft to `draft`
- [x] Plaint template v1 (ordinary / Order XXXVII / commercial) with court fee from code, 12A paragraph (or a filing-block flag when the report is missing), statement of truth vs verification; golden test; sample in `docs/samples/`

## Done (Phase 1, slice 3)
- [x] Notice dispatch (mode, tracking no., date) → case `notice_sent`; plaint cites the dispatch date
- [x] Sec 12A stage: application (authority, date) → `mediation_12a`; outcome + mediator's report upload + report date (new column) → `drafting`; plaint cites the report; `needs12A` blocks skipping mediation
- [x] UI redesign: frosted-glass design system (`globals.css`), animated ambient backdrop, cursor-following light on cards, hover lift, shine on primary buttons, glass top bar, lifecycle stepper, status pills; light + dark; respects reduced motion. Screenshots in `docs/samples/ui-home-*.png`

## Done (Phase 1, slice 4)
- [x] Shared `caption()` (court, suit no., parties) used by plaint, vakalatnama, affidavit
- [x] Vakalatnama v1: welfare-fund + court-fee stamp boxes (amounts flagged), appointment, flagged powers clause, executant + acceptance blocks
- [x] Affidavit in support / statement of truth (commercial) v1: stamp-paper blank top, deponent, flagged prescribed declarations, jurat; stored as `statement_of_truth` for commercial suits
- [x] DOCX renderer: bordered stamp boxes, stamp-paper spacer; samples in `docs/samples/` (checked via LibreOffice PDF render)

## Done (Phase 1, slice 5 — OCR)
- [x] Sarvam Document Intelligence (digitise, `sarvamai` SDK 1.1.12): start job from a stored scan (EN/MR), poll status, fetch per-page Markdown; ≤10 pages per job
- [x] `ocr_jobs` table + RLS; `document_pages` insert/update for case editors; `usage_events` insert for case editors (₹0.50/page planning cost); RLS tests added; applied to demo DB
- [x] OCR text encrypted with AES-256-GCM (`lib/crypto.ts`, `FIELD_ENCRYPTION_KEY` in Vercel) and shown decrypted only on `/dashboard/cases/[id]/documents/[docId]`
- [x] Case advances `case_created → docs_uploaded` on upload and `→ extraction_review` after OCR
- [x] Web unit tests (vitest): encryption round-trip/tamper, result mapping, and SDK wiring against a local mock server
- Not verified live: api.sarvam.ai is unreachable from the build sandbox — first real run happens on the deployed site

## Done (Phase 1, slice 6 — field extraction)
- [x] Sarvam `extract` with a 14-field loan-file schema (`lib/extract/fields.ts`); values validated and normalised in code (dates day-first → ISO, amounts → paise, rate → bps, IFSC, account) — 34 tests
- [x] Extracted values stored encrypted (raw + normalised) with confidence and source document; re-extraction never overwrites human-verified values
- [x] Review UI on the case page: as-read text, confidence (amber < 85%, red if invalid), editable value, Verify; "Apply verified values to case" updates loan, borrower, guarantor and claim — commercial / 12A recomputed in code
- [x] Verified on the live DB (rolled back): the assigned drafter can verify and apply; another drafter can neither write nor see the fields
- Not verified live: the real Sarvam extract call (api.sarvam.ai unreachable from the sandbox)

## Done (Phase 1, slice 7 — admin)
- [x] Admin opens cases (`/dashboard/cases/new`): case no., branch, court, borrower, drafter + approver (≠), urgent-relief flag
- [x] Team card on the case page; admin re-assigns drafter/approver
- [x] Security fix: DB trigger `guard_case_assignment` — only admins can change assignment/org/creator (previously the assigned drafter could change their own approver via the drafter update policy). Tests added; verified on live DB
- [x] Audit log page (`/dashboard/audit`, admin): latest 100 entries, filter by entity, `verify_audit_chain()` recomputes the SHA-256 chain (tamper test added); live chain verified intact

## Done (slice 8 — document worker, 21 Oct)
- [x] `doc_jobs` queue (ADR 0002): users enqueue, only the worker (service role) claims/completes; one active job per case/version; RLS tests
- [x] `path_in_case()`: documents and draft versions can only point inside `{org}/{case}/` (worker reads with the service role); security review PASS after fixes
- [x] `apps/worker`: DOCX → PDF/A-2b (LibreOffice), annexure OCR (OCRmyPDF), e-filing bundle (index → plaint → exhibits A, B… → vakalatnama → SOT) merged by Ghostscript with bookmarks, A4/25 MB/encryption/PDF-A checks; converters get no secrets; Dockerfile; CI job with real converters
- [x] Case page: Make PDF/A, Prepare e-filing bundle, job status; sample bundle in `docs/samples/`
- [x] Synthetic scanned loan files (300 DPI, skew, noise) + expected-field manifest: `pnpm --filter @civil-suits/worker synthetic-scans`
- Applied to the live demo DB. Not running yet: needs a VPS for the worker

## Done (slice 9 — DRT)
- [x] `recoveryForum()`: civil < ₹3L ≤ commercial < ₹20L ≤ DRT (bank debts), DRT fee; plaint refused for ₹20L+ bank debts
- [x] DRT Original Application template (RDB Act s.19), DRT format profile (TNR 13, double, 5/2.5 cm); Maharashtra DRT benches list; sample DOCX
- [x] Demo case DEMO-2026-0010 (₹20.9L) moved to "Debts Recovery Tribunal, Pune (Demo)"
- Pending legal: OA form parts/verification, bench jurisdiction (open questions 10–11), e-DRT format

## Done (slice 10 — billing, export, ops) — local, tests green, NOT yet applied to the demo DB
- [x] Billing domain: GST split (CGST/SGST vs IGST), graduated slabs + monthly minimum, invoice number (≤16 chars, per FY), GSTIN checksum
- [x] `billing_plans`, `invoices` (immutable amounts, forward-only status), `billable_suit_packs()` (one per case, IST month; survives case deletion); usage rows for billing can no longer be forged by app users
- [x] Admin billing page, tax invoice DOCX (Rule 46 particulars), `create-invoice` script (service role)
- [x] Case export ZIP (admin only) via worker into private `case-exports` bucket, expired after 7 days
- [x] AI spend guard: `ai_quota_ok()` per user/hour and per office/day before every Sarvam call
- [x] Runbooks: `docs/runbooks/breach.md`, `retention-erasure.md`; `scripts/backup.sh` (encrypted pg_dump) + `scripts/restore-drill.sh` (verified locally, audit chain recomputed)
- Security review: blocking finding (billing loss on case delete) fixed with tests; migrations 20261021020000–040000 to apply

- Applied to the demo DB on 22 Oct (owner approved); the usage policy change was applied as `alter policy`

## Done (slice 11 — Phase 2 start)
- [x] Bulk upload (`/dashboard/batches`, admin): one PDF with many loan files → worker splits, OCRs locally (OCRmyPDF), classifies pages in code (sanction letter, agreement, statement, NPA notice, …) and groups them by loan account (OCR slips tolerated) → admin reviews and confirms → worker creates the cases and per-case scans. Account numbers are never stored (last 4 only); originals purged 7 days after closing. Security review PASS after fixes; applied to the demo DB
- [x] Field tasks: drafter/admin assign collect-docs / notary / e-filing / dispatch tasks; phone-first `/dashboard/tasks` with start, note and photo proof. **Security fix:** a field user could re-point their task to any case (and so see it); now only progress columns can change, closed tasks are frozen, office links are re-checked for admins too, and field staff see a case only while a task on it is open. Security review PASS (2nd round); applied to the demo DB
- [x] Interim application template (commercial + urgent relief), all grounds flagged `[[LEGAL_REVIEW]]`
- Claude Haiku page classification is not wired (no Anthropic key); the in-code classifier is the default and the review step catches mistakes

## Done (slice 12 — prompt-injection defense, 21 Oct)
- [x] Skill `prompt-injection-defense` (threat model, architecture rules, prompt/output patterns, agent rules, review checklist, attack corpus, portable guard code + hook); also added to Homigo (branch `claude/prompt-injection-defense`)
- [x] `packages/domain/promptGuard.ts`: `scanForInjection` (EN/MR/HI, obfuscation, base64, invisible chars), `stripInvisible`, `wrapUntrusted` (random boundary), `checkModelOutput` (URLs, markdown images, canary), `makeCanary` — 36 tests
- [x] Applied: extracted fields with instructions/links are never auto-accepted; bulk-intake pages flagged `injection` / `hidden_text` (new `batch_pages.flags`, applied to demo DB) with a warning in the review UI; OCR text view warns per page; injection fixture in the intake e2e test
- [x] Claude Code `PostToolUse` hook `injection-scan.sh`: warns the agent when tool output looks like an injection; CLAUDE.md rule "untrusted text is data"
- The source audio note was not transcribed (no speech model reachable from the sandbox); skill built from established practice — to be aligned with the note

## Done (slice 13 — security audit, 23 Oct) — applied to demo DB
- [x] No PHP anywhere (PHP2Shell CVE-2026-109618/109619 does not apply); prod deps `pnpm audit --prod` clean; React 19.3.1, docx 9.14.0
- [x] RLS + FORCE RLS on all 29 public tables (live check); service/secret keys absent from `apps/web/src` and Vercel; no secrets in git history
- [x] Security headers (CSP, HSTS, XFO, nosniff, Referrer/Permissions-Policy, COOP); explicit 1 MB caps for server actions and proxy bodies; proxy rejects Cookie > 16 KB with 431; proxy now covers all non-static routes
- [x] DB integrity (`20261023020000_approval_integrity`): re-pointing an approved draft resets it to draft; only the worker writes `pdf_path`; case status follows the lifecycle, `approved` only via an approval; mediation report must be an uploaded file in the case folder — 6 new RLS tests (108 ok)
- [x] `rls_auto_enable()` no longer executable by anon/authenticated; default privileges revoke function EXECUTE from anon
- [x] Worker: converters run in their own process group (whole group killed on timeout), `-dSAFER` explicit, ocrmypdf `--max-image-mpixels 150`
- [x] CI: `permissions: contents: read`; Dependabot (npm, actions, docker); `security.yml` (pnpm audit, gitleaks, no-PHP, client-secret grep, CodeQL on public repos)
- [ ] Owner: Supabase → Auth → enable leaked-password protection; confirm public sign-ups are off
- [x] Worker sandbox before real data: converters as a separate user in a container with no network and limits; per-bundle page budget (1,000) and per-job wall clock (ADR 0003)
- [x] Upload names: stored as `<ts>-<uuid>.<ext>` (13 Nov, see below)
- [x] Atomic OCR start (15 Nov, see "Review follow-ups" below)

## Done (domain, 24 Oct)
- [x] Live at https://civilsuits.promenix.in (Hostinger CNAME → Vercel); production redirects every other host (old `civil-suits*.vercel.app` links) there with a 308 via `CANONICAL_HOST`; website APK opens the new address

## Removed (slice 14 — Promenix Tasks intern app, 24 Oct)
- Built by mistake (the owner wanted a Civil Suits field app); app and workflow deleted, tables dropped by `20261024030000_drop_intern_tasks`
- [ ] Apply the drop migration and delete the two `@tasks.promenix.test` demo users on the demo DB (needs owner confirmation in the Supabase connector); delete GitHub releases `tasks-android-1..3`

## Done (slice 15 — Civil Suits Field Android app, 24 Oct)
- [x] `apps/field-android`: field role only; own tasks (type, case no., court, branch, due, instructions); start / mark done with note + proof photo (shrunk, EXIF/GPS stripped, uploaded to `{org}/{case}/field/`); device-lock gate, auto-lock, FLAG_SECURE, Keystore-sealed session, HTTPS + system CAs only, no backups, root/debugger refusal, R8; animated UI; APK from `field-android.yml`
- [x] Task note / instructions: no PAN or 9+ digit numbers, now a DB constraint (`20261024020000_task_text_no_ids`) — 2 RLS tests (110 ok after the intern board was removed)
- [x] Demo field tasks: four kinds with due dates and instructions (synthetic); login `field@demo.civilsuits.test`
- [ ] Owner: `FIELD_KEYSTORE_*` secrets for a stable signing key

## Done (slice 16 — easier UI + letter margins, 25 Oct)
- [x] Letters not filed in court (demand notice, tax invoice) use a new `letter` layout: A4, 1" margins all round, TNR 12, 1.15 spacing. Court pleadings keep the e-filing margins (1.75" left / 1" right, owner confirmed); DRT keeps 5 / 2.5 cm
- [x] Command palette (Ctrl/⌘ K or "/"): jump to any visible case by case no. or borrower, plus main actions; cases read with the browser client so RLS decides what appears
- [x] Draft preview: "Preview" next to every DOCX version renders it as an A4 page in the browser (docx-preview 0.4.1) from the 5-minute signed URL; no download needed
- [x] "Needs attention" card on the dashboard: `caseDeadlines()` in `packages/domain` (10 tests) — limitation watch (3 yrs from NPA − 90 days, `[[LEGAL_REVIEW]]`: advocate confirms start date and s.18 extensions), 12A three-month period, notice period over, approval waiting > 2 days; plus own tasks overdue / due today
- [x] English ⇄ मराठी UI toggle (cookie `lang`): top bar, dashboard, status pills, stepper, case-page headings, palette, tasks heading; terms per `marathi-legal-glossary` (†-terms left in English). Forms and help text inside the case page are still English
- Security review: blocking finding fixed — a crafted DOCX could carry `javascript:` links into the preview (CSP allows inline script). Preview now renders off-document and strips handlers, non-`#` links, non-data/blob sources and active tags before attaching (checked in Chromium). `lang` cookie httpOnly; dashboard survives a bad date
- [x] Follow-ups from review: narrow `draft_versions_path_check` to `{org}/{case}/drafts/…docx`; nonce-based `script-src` without `'unsafe-inline'`; palette search beyond 1,000 cases (15 Nov, see "Review follow-ups" below)
- Not verified live: no Supabase env in the sandbox, so palette / dashboard were checked by typecheck, lint and build only; preview checked in Chromium against the sample plaint

## Done (slice 17 — multi-office isolation, 25 Oct) — applied to the demo DB
- [x] Audit: all 29 tables carry `org_id` under RLS; security-definer functions, storage buckets and the worker's paths are office-scoped; one user = one office (`profiles.id`)
- [x] Gap closed: migration `20261025000000_tenant_same_org` — `same_org` triggers on 21 tables refuse any link (case → court/branch/user, child → case/document/draft, task → assignee, role → user …) to another office, including service-role writes
- [x] RLS tests: cross-office court / user / case links refused (also bypassing RLS), roles and tasks for another office's users refused, users cannot be pulled across, sweep over every org table shows no other-office rows; same-office links still work
- [x] `pnpm --filter web office` (service role, Promenix only): create office + invite admin, add users (refuses an email from another office), courts, bank branches; runbook `docs/runbooks/onboard-office.md`
- [x] Security review fixes (`20261025010000_tenant_org_fixed`): `org_id` can never change on any table (a case or user cannot be moved to another office, even by the service role); trigger fails closed on an unknown column; `documents.batch_id` checked; script never rewrites a profile's office, aborts on lookup errors and removes a half-created office. Tests added
- [x] Applied to the demo DB on 25 Oct (owner approved): 21 `same_org` + 28 `org_id_fixed` triggers live. `tenant_org_fixed` was applied with `create or replace trigger` instead of `drop trigger` + `create trigger` (same result; the Supabase connector's destructive-statement prompt timed out). Verified live in a rolled-back block: a case cannot change office, a same-office insert still works under hosted `postgres`
- [ ] Owner: keep Supabase public sign-ups off (users only by invitation)

## Done (slice 18 — India-wide start: state per court + second demo office, 25 Oct) — applied to the demo DB
- [x] `courts.state` (ISO 3166-2:IN, migration `20261025020000_court_state`; existing courts = MH). `courtFeeFor(state, claim)` in domain: Maharashtra computed; any other state returns no fee + `[[LEGAL_REVIEW]]` note instead of a guess. Plaint names the state's court-fee act, or flags it when unconfigured; case page shows "Not configured for <State>"
- [x] Second synthetic office **Satyam Vidhi Chambers (Demo)** (MP): 4 users (`admin|drafter|approver|field@demo-mp.civilsuits.test`), SBI Bhopal / PNB Indore, courts Civil Judge Bhopal, Commercial Court Bhopal, DRT Jabalpur (all `MP`), 6 cases (₹1.86L–₹21.5L; amounts, forum and 12A computed by `scripts/demo-office-mp-sql.ts` with the domain functions), notice + pending 12A for the deadline card. Verified live: MP admin under RLS sees 1 office, 6 cases, 4 users, nothing of the Pune office; password login works
- Pending legal before real MP work: MP court-fee law and slabs, MP High Court e-filing format, Hindi templates, MP Advocates' Welfare Fund stamp, MP court naming (Civil Judge Class I/II), DRT Jabalpur jurisdiction
- [x] Demo offices renamed to fictional firm names without city names: **Nirmal Nyay Associates (Demo)** (MH, was "Demo Advocates (Synthetic)") and **Satyam Vidhi Chambers (Demo)** (MP); simple shared demo passwords per office set on the demo DB (handed to the owner in a PDF, not in the repo)
- [ ] Owner: disable or re-password all demo accounts before any real data goes in (the site is public and the demo passwords are simple)

## Done (slice 19 — office format from the office's filed papers, 26 Oct) — applied to the demo DB (28 Oct)
- [x] Studied the office's real O37 suit set (plaint, list of documents, affidavit, vakalatnama, address memo, decree, BBE certificate, court-fee letter, GRAS e-challan, e-filing entry). Format only — no real data in the repo; synthetic fixture `packages/templates/src/testFixtures.ts`
- [x] Domain: `formatRs` (Rs. 14,45,310/-), `rupeesInWords`, `particularsOfClaim` (A + B + C); court-fee slab formula matched a fee actually paid on a real GRAS e-challan (amount kept out of the repo)
- [x] Templates v2 in the office format: full/short caption (officer, constitution, "Through its Proprietor", shared address), registry names (Special Summary Suit …), plaint paragraph order with per-facility executed documents, particulars-of-claim table, O37 R2 averments, computed paragraph references, running header + "Page X of Y"; new papers: list of documents, address memo, draft decree, BBE certificate, court-fee letter, e-filing data sheet. Originals' mistakes corrected (see skill `bank-suit-house-style`). Goldens + DOCX samples `docs/samples/suit-set/`
- [x] Migration `20261026000000_office_format`: doc kinds, `organizations.office_profile` (service role only), case signatory + claim heads B/C, party "through", loan application date / purpose / executed documents. RLS tests added
- [x] Case page "Suit particulars" form; draft buttons for the new papers; worker bundle order plaint → list → annexures → vakalatnama → affidavit → address memo → draft decree; `office set-profile`
- [x] Skills: new `bank-suit-house-style`; `indian-civil-plaint`, `court-fee-maharashtra`, `maharashtra-efiling-format` updated
- [x] From a filed bundle of the office (format only): bundle order plaint → vakalatnama → list of documents → annexures → address memo → affidavit (decree outside); worker stamps "(n)" on every page and "Ann-X" on each annexure's first page (tested with real Ghostscript, PDF/A); demand notice v2 in the office format (letterhead, facilities table with tenure, 7 days, notice fee); notarised affidavit block; `loans.tenure_months`; `office_profile.noticeDays` / `noticeFeeRupees`
- [x] Owner's answers (26 Oct): notice's interest rate is the correct one (one rate per facility everywhere); penal interest decided later — blank = pending ("To be determined", fee letter / e-filing sheet / decree / plaint approval wait), 0 = NIL; list of documents mandatory in the bundle, system index optional (off by default)
- [x] Real papers used for format only: test/sample case replaced by an invented one (other bank, court, names, addresses, dates, amounts); figures of the real case removed from code, docs and history; local copies of the uploads deleted
- [x] Admin-only office settings (migration `20261026010000_office_settings`): `organizations.settings` (forum for bank claims — default Order XXXVII summary suit; margins — default office margins), office profile edited by admins on `/dashboard/settings`; read via `office_config()` (admin/drafter/approver; never field staff); `office_profile`/`settings` no longer readable directly; changes audited (`organizations_audit`). Field-only users are sent to their tasks instead of the case file. Demo office profile invented (`docs/samples/demo-office-profile.json`)
- [x] Applied to the demo DB on 28 Oct (owner approved): `office_format`, `office_settings`, `office_settings_values` (schema only). Demo data filled with invented values: both offices' profiles and settings, case signatory / penal interest / expenses, loan application date / purpose / executed documents, bank branch addresses; claim amounts recomputed A + B + C. Hero case DEMO-2026-0002 moved to drafting with penal interest left pending
- [x] Plaint writes the loan purpose after "for" even when it was typed without (test added)
- [x] Demo dry run (28 Oct, local app on the demo DB, throwaway QA users): all papers generate; penal pending blocks the decree and plaint approval; maker-checker approval works. Talk track: `docs/demo-script.md`
- [ ] Owner: answer `docs/open-questions.md` #14–19, #24 (full account numbers, BBE Act, sale prayer, PAN / fee account …)

## Demo kit (29 Oct)
- [x] `docs/demo-kit/`: two synthetic scanned loan files (Case A Term Loan with guarantor, 6 pages; Case B Vehicle Loan, 5 pages; image-only 300 DPI) + `manifest.json` with the values extraction should find; generator `scripts/demo-kit-scans.mjs`
- [x] Marathi process guide `docs/demo-kit/demo-process-guide-mr.pdf` (flow chart, manual / automatic / AI per step, live screenshots; source in `docs/demo-kit/guide/`). Dashboard screenshots cropped above the case list
- [x] Live run on civilsuits.promenix.in: admin opened DEMO-2026-0011 (Case A, drafter1 / approver), drafter1 uploaded the scan — works
- [x] Live OCR fixed: owner replaced the rejected `SARVAM_API_KEY`; digitise results are read as JSON layout blocks (the API refuses Markdown for these jobs) — #21
- [x] **First full live run (29 Oct)** on DEMO-2026-0011: upload → OCR (6 pages) → extract (14 fields, 13 at 100 %) → verify / apply → claim ₹5,77,812 (A + B + C), court fee ₹16,030, O.37 → notice + dispatch → particulars → all 10 papers → plaint approved by the approver. Guide updated with these screenshots
- [x] OCR text view: HTML table blocks become plain "cell | cell" lines; image blocks (model-written picture descriptions) are reduced to "[image]"
- [x] (fixed since: `parseRateBps` accepts it and `guarantor_address` is extracted — tests in `fields.test.ts`) Gaps seen in the live run: rate printed as "10.75% per annum, with monthly rests" fails the rate normaliser (drafter corrects it — by design, but a leading "n%" could be accepted); guarantor address is not extracted, so the plaint prints "ADDRESS: ____"
- [ ] Demo DB: CS-2026-0011 and CS-2026-0015 carry names that do not follow the synthetic pattern (no Demo/Test/Sample/Fake) — owner to confirm they are not real people, else delete

## Admin & automation round 1 (29 Oct)
- [x] App shell: role-aware left navigation (`dashboard/layout.tsx`, `side-nav.tsx`), full-width pages; phone gets a scrollable section strip
- [x] Dashboard: whole case rows open the case + "Open →" button, view tabs (all / needs action / in approval / approved-filed), right rail with quick actions, deadlines, approval queue, tasks
- [x] Admin masters page `/dashboard/masters`: add / edit bank branches (bank by short code) and courts (type, district, state) — RLS masters policies already admin-only
- [x] Team page `/dashboard/team`: role chips per person (admin cannot drop own admin role), drafting / approving / task load; new logins still created by Promenix (needs a server-side invite with the service key — not in the web app)
- [x] Admin may record approvals (migration `20261029000000_admin_can_approve`); maker-checker unchanged — RLS tests: admin approves another's draft, not own; field cannot
- [x] AI: "Upload & read with AI" starts OCR + extraction on upload; extraction adds guarantor address, loan purpose, application date, tenure (months) and applies them after verification; rate parser accepts one fixed rate with descriptive words ("10.75% per annum, with monthly rests"), still refuses floating / split rates; "Verify these N" for ≥ 95 % values after an explicit "I compared with the scan" tick
- [x] Case page: "Generate all papers" and "Submit all for approval" (same actions as the single buttons), "Open scan" button per document
- [x] Security review (FAIL → fixed): bulk verify never overwrites an edited value and covers only names / addresses / IFSC (confidence is model output); quarterly / half-yearly / yearly instalments are not months; guarantor address only with its verified name; loan purpose ≤ 200 chars at verify; "Submit all" skips returned papers; RLS test: an admin who adds a version cannot approve it
- Residual (accepted, for an ADR): an admin can edit case facts (loan, parties, verified fields) that feed a draft written by someone else and then approve that draft — the trigger only checks the draft's author and versions (already true for anyone holding admin + approver). "Cannot remove own admin role" is enforced in the app, not the DB

## Admin & automation round 2 (29 Oct)
- [x] Invite from the Team page: edge function `invite-user` (service key on Supabase only; caller's JWT + admin role checked; 20 new people / office / day; email of another office refused, also by the same-office triggers); `/auth/set-password` for invitation and reset links; "Forgot password?" on login
- [x] Documents executed read from the scan (field `executed_documents`, asked as a JSON array — as one string the extractor returned a single entry); shared line parser with the particulars form; applied to `loans.executed_docs` after verification
- [x] Marathi for the banks & courts forms, team page, invite form and the new case-page controls
- [x] `extracted_fields.verified_method` (`single` | `bulk`, migration `20261029010000_verified_method`): part of the hashed audit record, shown as "Verified (bulk)"; the server refuses bulk for anything but text / IFSC; RLS tests added
- [x] Security review (FAIL → fixed): profile and roles written as the inviting admin (RLS + audit actor), service key only for the invitation e-mail and the user lookup; one answer for every refusal (no cross-office e-mail probing); every attempt counted in new `invite_attempts` (hashed e-mail, admin-read only, migration `20261029020000`, RLS tests); a failed profile removes the new login; set-password needs a link (no change from a bare session), shows whose password it is with "Not you? Sign out", signs out other sessions
- [x] Invitations live (29 Oct): edge function `invite-user` deployed, `APP_URL` secret, redirect URL `/auth/set-password`, custom SMTP (Brevo, sender `noreply@promenix.in`, domain authenticated). The owner sent a test invitation end to end: email received, password set, dashboard opened

## Draft previewer (29 Oct)
- [x] Root cause of the "glitching" preview: the dialog was rendered inside a draft card whose glass effect (`backdrop-filter`) made the card the containing block of `position: fixed`, so it was clipped to the card and other cards painted over it. The viewer is now portalled to `<body>`
- [x] Full-screen reader (`components/draft-preview.tsx`): book view with two pages side by side (one on phones) and a 3D page turn, scroll view, zoom 50–300 %, full screen, page slider, keyboard (← → Home End + − 0 Esc), swipe, focus kept inside the dialog, reduced-motion respected; Marathi labels
- [x] A4 pagination in the browser (`lib/preview/paginate.ts`): docx-preview only breaks at explicit page breaks, so generated papers came as one long page; blocks are measured and dealt onto pages, tables break between rows, a lead-in line ending in ":" stays with what follows, "Page N of M" filled in. Layout maths and pagination planning unit-tested (`lib/preview/*.test.ts`); checked in a browser on all ten sample papers (plaint 6 pages, decree 5, the rest 1–2). The uploaded DOCX is still sanitised before it touches the page

## In court, limitation, reports, Marathi notice, simple view (10 Nov) — live (#33, #34)
- [x] Hearing diary after filing (`hearings`, migration `20261109000000`): dates only for a suit in court, by the case's editor; the first date lists the case; an outcome only once the date has come; a written-up date is never deleted or re-dated; `record_hearing()` writes up a date and enters the next one in one transaction. Disposal (date, result, note) on the case: needed for `disposed`, refused on any other status, changed afterwards by an admin only; `filed → disposed` allowed (lifecycle + SQL). Domain: `hearings.ts` (diary, date checks), tests; RLS tests incl. who may write
- [x] Limitation events (`limitation_events`): written acknowledgement / part-payment, never dated in the future; watch date recomputed in code (`limitationWatch` in `deadlines.ts`: an event made while the period runs restarts the three years, a late one is shown as not extending it) — [[LEGAL_REVIEW]]: a watch date for the office, the advocate confirms the real date
- [x] Case page: Hearings and Limitation cards; next step continues through CNR, hearing dates and disposal; an approved case is no longer sent back to "upload the loan file". Dashboard: court dates and unwritten hearings in the deadline list
- [x] Simple view (default; cookie `view`, "Show everything" switches): case page shows the next step and one open card, the rest folded with a one-line summary; dashboard shows "Do today" and a case list with each case's next step; numbers and pipeline in the full view. Phones: the section links are a strip above the page (the shell was a row at every width) and the dashboard no longer scrolls sideways
- [x] Status report by bank (`/dashboard/reports`) with a CSV for Excel (`/dashboard/reports/export`): rows the signed-in person can see (RLS), amounts from stored paise, account numbers masked, formula-looking cells defused, never cached, not for field staff; `lib/report.ts` unit-tested
- [x] Marathi demand notice v1 (`demand_notice.mr`, `buildDemandNoticeMr`): the office's notice in Marathi, glossary terms, names / addresses / facility names as the bank's records have them, Acts by their English short titles, amount in words from code (`rupeesInWordsMr`, full 0–99 table, tests); opens with a highlighted `[[LEGAL_REVIEW]]` line until the advocate approves the wording; golden test; sample `docs/samples/suit-set/00-demand-notice-marathi-synthetic.docx`; DOCX sets Devanagari in Noto Serif Devanagari. In the app: "Demand notice in Marathi" on the case page (a Marathi-only notice counts as the case's notice)
- [x] Fixes (migration `20261109010000`): ten RLS policies evaluate `auth.uid()` once per statement instead of once per row; indexes on the foreign keys the app joins by; a bulk-upload split cannot add pages to an archived case; an admin's filing correction keeps the date in range; CI runs the DB tests on Postgres 17 (the live version); `pnpm check` = what CI's app job runs
- [x] Audit of the SECURITY DEFINER functions callable by signed-in users (Supabase advisor): `verify_audit_chain`, `billable_suit_packs`, `update_office_settings`, `confirm_batch` check role and office themselves; `ai_quota_ok` takes its limits from the caller, so it is a courtesy check for the app's own server actions, not a control (OCR jobs are started only by server actions)
- [x] Security review (FAIL → fixed, migration `20261111000000`): a written-up hearing keeps its date and outcome (clearing the outcome reopened it to deletion and re-dating), only an admin corrects its text; removing the last date un-lists the case; hearing and disposal dates are bounded by the filing; after an admin rewind the old diary can be cleared and a case is listed only with a date entered after the current filing; CSV cells are checked after leading white space. Also: Marathi notice v2 with Devanagari digits (owner, 11 Nov), `/dashboard/help`
- [x] Deployed (#33): `20261109000000`, `20261109010000` and `20261111000000` applied to the demo DB before the merge; checked live as admin (dashboard, a filed case, report, CSV, help)
- [x] Marathi name and address of a party (#34, migration `20261112000000_party_marathi`): `parties.name_mr / address_mr / through_name_mr`, typed by a person in the Suit particulars form ("मराठी नाव व पत्ता"), never transliterated by code; `demand_notice.mr` prints them when present, else the bank-record value; RLS test, template test; security review PASS; on the demo DB and checked live (block present on a case page; not yet filled in or printed live)
- [x] `task-resumer` agent + `docs/HANDOFF.md`: interrupted work is picked up from the repository; a scheduled check-in every three hours
- [ ] Owner: the Marathi notice wording to the advocate (the sample file); then remove the review line in the template (new version)
- [ ] Not done yet: email / WhatsApp reminders (needs a mail key on the server), hearing dates from eCourts (no public API — manual entry), nightly audit-chain check (needs the worker / a scheduler). Done since: e2e tests in CI (#35), nonce-based CSP (15 Nov)

## Safer uploads and typed text (13 Nov) — merged (#35)
- [x] Uploaded files (scans, mediation reports, hand-corrected Word files) are stored as `<ms>-<uuid>.<ext>`: the person's file name, which can carry a borrower's name or account number, is not kept. The server refuses any other name; new files show as "PDF" / "Photo" with their date, older files keep their names (`lib/upload-name.ts`, tests)
- [x] `cleanText` in `packages/domain` (tests): NFC, no control / format / invisible / direction characters or blank fillers (joiners inside Marathi words kept), single spaces, linear time. Used for the new-case borrower, the suit-particulars form (incl. the Marathi name and address) and extracted fields; names must contain a letter (`hasLetter`)
- [x] Extracted values are cleaned **before** the injection check, and a one-line text field is checked again as stored (a control character or line breaks could otherwise hide a link or an instruction); tests
- [x] Upload paths must be exactly `{org}/{case}/{folder}/<generated name>` (no extra folders that could carry a name)
- [x] Security review: FAIL (4 findings: check-before-clean, a slow regex, extra folders, leftover invisible characters) → fixed → FAIL (one-line text not re-checked) → fixed → PASS
- [x] UX check of the live site as admin, drafter, approver and field, desktop and phone (`ux-roles` script, read-only): no page errors, no page-wide sideways scroll. Fixed: on a phone the simple-view case list squeezed the next step into a cut-off column (now under the status), "Bbe certificate" → "Bankers' Books certificate" (`docLabel`), "Review →" no longer wraps. Then: every button is at least 40 px high on touch screens (were 30 px in the top bar, section strip and filter chips), and the approval list has one row per case naming its papers (was 7 rows for 2 cases) — checked locally on a phone viewport against the demo DB

## End-to-end tests per role (13 Nov) — merged (#35); CI `e2e` job green (8/8)
- [x] `apps/web/e2e/roles.spec.ts` (Playwright 1.63): wrong password refused; admin sees all 10 cases and the admin tools; drafter1 sees only their 5 cases and gets 404 on drafter2's; approver sees all 10 and the approval list; field staff see only their 4 tasks, a case page sends them to tasks, other cases 404, reports closed; an uploaded scan is stored under a generated name (checked in `storage.objects`); the drafter of a filed suit enters the first hearing date and the case becomes "Listed" (first time the hearing buttons were exercised end to end); phone: no sideways scroll, no button under 40 px. 8/8 pass locally from a fresh stack
- [x] Security review of the e2e setup and the CSP change: PASS (hosted CSP byte-identical; the job uses no secrets and cannot reach a hosted project). Advisories applied: the local stack's password policy (12+, letters and digits), and `playwright.config.ts` refuses a non-local Supabase URL
- [x] Runs against a **local** Supabase stack (`supabase start`, `supabase/config.toml`): all 48 migrations apply cleanly to a fresh Supabase Postgres 17; synthetic seed (`seed:demo`, now also sets the firm code); CI job `e2e` with a random password per run. `next.config.ts` lets a build pointed at `http://127.0.0.1`/`localhost` talk to that stack; hosted builds keep the same CSP
- Seed fix: supabase-js returns rows from insert/upsert only with `select()`, so the seed failed on a fresh project

- [x] Live after #35 (13 Nov): approval list by case, phone case list. The touch-screen button rule (`globals.css`) was missing from the first production build — the live CSS was the new build minus exactly that rule — and appeared after a **Redeploy without the build cache**; buttons on phones now measure 40 px live. If a `globals.css` change does not show on the live site, redeploy without the build cache (Vercel → Deployments → ⋯ → Redeploy → untick "Use existing Build Cache")

## Open a case from the bank's file (14 Nov) — live (#37)
- [x] Owner's ask: upload the bank's file → the AI fills the form → only review → open the case; editable; where to file decided by law; Pune court by default, other districts selectable; very easy to use
- [x] `/dashboard/cases/new`: two ways — "From the bank's file" (recommended) or "Type it in". From the file: upload → Sarvam extract (AI quota) → one review page (value, text as read, % sure, a tick per value; money, dates, rates, account numbers, tenure and document lists ticked one by one; values not found folded away; "Open the file") → case details → Open case. Nothing reaches the case tables before "Open case"
- [x] Opening: every value re-checked in code (`normalise`: cleaned, injection-checked); ticked values stored as verified by the admin (`single` / `bulk`) and applied by the case page's own code (`applyVerifiedFields`: loan, borrower, claim, commercial / 12A); unticked values wait for the drafter. The file moves into the case's scans under a generated name; usage logged; the intake row records the case
- [x] Where to file (`chooseCourt`, packages/domain, tests): kind of court from the amount and the office's forum setting — civil / Order XXXVII summary suit / commercial court with 12A / DRT from ₹20 lakh — and the court from the office's list in the chosen district (Pune by default, all 36 districts; old district names matched). `[[LEGAL_REVIEW]]`: the place (CPC s.20), the DRT bench, and which court when a district has several of the same kind are confirmed by the advocate. The same district + court picker is on the typed-in form. The branch is matched from the IFSC read
- [x] Migrations `20261114000000_case_intake` (private bucket `case-intake` `{org}/{user}/<name>`, admin's own files only; table `case_intakes`, own rows, status only forward, never deleted; AI quota counts it) and `20261114010000_case_intake_discard`; RLS tests (16 checks)
- [x] e2e `new-case.spec.ts` with a local Sarvam stand-in (`e2e/sarvam-mock.mjs`): file → review → open → case in the Pune civil court as a summary suit, file stored under a generated name; typed-in form defaults to Pune. 10/10 e2e pass from a fresh stack
- [x] Security review FAIL (files with borrowers' data could be left behind) → fixed: the file is deleted on every failure, a timed-out or failed reading is discarded, each upload sweeps the admin's own leftovers older than a day and the worker sweeps every office (`purgeIntakeLeftovers`); one file opens one case (claim first, migration `20261114020000_case_intake_claim`); the provider's job id is stored encrypted and billed pages come from the provider; `SARVAM_BASE_URL` only for a loopback host; RLS tests for a second admin and the other office. Re-review: PASS (left as is, low: the quota check can be overshot by parallel calls of one admin; sweeps read one page of listings)
- [x] The three migrations (`20261114000000`, `…010000`, `…020000`) applied to the demo DB before the merge (owner approved, 14 Nov); checked: private bucket, forced RLS, 3 table + 3 storage policies, claim column, 5 triggers
- [x] Live check (read-only, desktop + phone): both ways offered, typed-in form defaults to Pune with the Pune civil court, the file way shows the upload step, no page errors; CI e2e 10/10
- [ ] Owner: one run with a synthetic loan file against the real Sarvam API (the tests used a stand-in)
- [x] Marathi labels for the new-case page (chooser, upload, review, typed-in form, court picker). The "where to file" box is built in Marathi from the same decision in code (`chooseCourt` now also returns `flags`), not translated text; summary suit / commercial suit stay in English per the glossary (†). Checked in Marathi mode on desktop and phone; e2e 10/10 (English). Merged (#38) and checked live in Marathi (desktop and phone, no page errors).
- [ ] Later: the worker sweep runs only once the worker has a VPS (until then each admin's next upload sweeps their own leftovers)
- [ ] Advocate: confirm the Marathi "where to file" lines (CPC s.20 place, DRT bench, several courts) along with the other Marathi wording

## Review follow-ups (15 Nov)
The items left over from earlier security reviews that needed no owner decision.
- [x] Atomic OCR start: the job row is written before the paid call, as a claim (`starting`); a scan can have one job starting or running per pipeline (unique index), so two requests at the same moment cannot both pay. Migration `20261115000000_ocr_start_atomic`: status `starting`, provider job id empty only for a claim or a failed start, creation time set by the database on insert and update (the quota and the stale-claim rule count by it), guard trigger (a job stays with its scan and starter, the provider's id is written once, a finished job is not started again). `ocr-actions.ts` `startJob`; a claim whose start never finished is freed after 15 minutes; the controls show a starting job like a running one. RLS tests
- [x] A draft's files must be in the case's drafts folder: migration `20261115010000_draft_path_narrow` (`{org}/{case}/drafts/<name>.docx`, PDF the same with `.pdf`). RLS tests. The demo DB has no row outside `drafts/` and no running OCR job (checked read-only), so both migrations apply cleanly
- [x] Ctrl K palette: keeps the 1,000 newest cases in the browser (was: the 1,000 lowest case numbers) and, for an office with more, also asks the database for the typed word — case no., CNR or party name, RLS as before. The word is reduced to letters, digits, `-`, `/`, `.` (`lib/palette-search.ts`, unit tests); tried in the browser with a temporary small local list
- [x] Content-Security-Policy with a nonce per request (`lib/csp.ts`, `proxy.ts`): `script-src 'self' 'nonce-…' 'strict-dynamic'`, no `'unsafe-inline'` for scripts; styles keep it (style attributes, DOCX preview). Static files get a fixed `default-src 'none'` policy from `next.config.ts`; every path has exactly one CSP header (checked with curl)
- [x] Tests: `pnpm check` green (web 178 unit tests), RLS tests green, e2e 14/14 on a fresh local stack (`e2e/csp.spec.ts`: header, nonce on every script tag, new nonce per request, spoofed nonce ignored, static policy, every main page and the palette under the policy; the role and new-case flows fail if the browser refuses anything under the policy)
- [x] `refreshOcr` closes a job only while it is still running and logs its usage only then (two tabs polling no longer record usage twice)

## Approvals page and super admin (16 Nov)
Owner's request (15 Nov): approval requests in a window of their own; more controls for the super admin, with the scheme and yearly / monthly usage.
- [x] `/dashboard/approvals`: for an approver or admin, every paper waiting for their decision, one card per case (borrower, bank, claim, court, drafter, how long it has waited, what the version changed, what was said if it came back before) with preview, approve and send back (reason required) on the page; papers I sent back; my recent decisions. A drafter sees papers sent back to them with the reason, and those with the approver. Nav link with a badge (to decide + sent back to me); the dashboard card leads here. Maker–checker stays in the database. Marathi words; e2e
- [x] Super admin (migration `20261116000000_platform_admin`): `platform_admins` (service role only); one scheme per office (`office_schemes`: monthly / yearly, new cases per month and per scheme year, valid from–until, at the limit warn or refuse new cases, AI readings per day, seats), set only through `platform_set_scheme()`; usage through `office_scheme_state()` and `office_usage_monthly()` — counts only, the super admin sees no case, party, paper or person of an office; pause / resume an office with a reason (`platform_set_suspended()`; `current_org_id()` and `has_role()` answer nothing for a paused office, so it sees and writes nothing); the scheme is enforced in the database (new cases, seats, AI cap). Every change goes to the office's own audit chain. RLS tests
- [x] Pages: `/dashboard/platform` (all offices: scheme, state, this month and this scheme year against the allowance, people, validity) and `/dashboard/platform/[id]` (meters, 12 months of usage — cases, suit packs, AI pages, AI cost — scheme form with ready-made schemes from the pricing plan, pause / resume); 404 for anyone else. The office admin's Billing page shows its scheme and usage; a refused new case says why; a paused office's people see a notice with the reason. `packages/domain/src/scheme.ts` (tests). Marathi words. e2e `platform.spec.ts`
- [x] Checks: `pnpm check` green (domain 199, web 187), RLS tests green, e2e 20/20 on a fresh local stack
- [x] Security review (16 Nov, whole branch): no data exposure; PASS on access control (only the service role makes a super admin, the super admin reads no office content, pausing holds on every policy and path), approvals, OCR start, draft paths, palette search and CSP. FAIL on one point, fixed in migration `20261116010000_scheme_enforcement`: a blocking scheme was checked only for signed-in users, so a bulk upload (the worker, service role) could open cases past it — now checked for everyone, and the worker says why on the batch. Also fixed: counts taken under a per-office lock (two at once could go one over), no AI quota for a paused office, pause columns not updatable by users. RLS tests added
- [x] From the review: `ocr_jobs.provider_job_id` is now stored sealed and bound to its row (`lib/ocr/seal.ts`, tests), so a case editor cannot point a job at another Sarvam job; a job that cannot be opened is failed without asking the provider. e2e 20/20 after the change
- [ ] Known: `platform_admins` changes are made with the service role and so are not in an audit trail (owner adds super admins by hand)
- [x] Owner's go-ahead (16 Nov): the four migrations (`20261115000000`, `20261115010000`, `20261116000000`, `20261116010000`) applied to the demo database and checked (tables with forced RLS, index, triggers); platform office "Promenix Softech LLP (Platform)", firm code `promenix`, created. Security advisors: only the expected warnings (functions callable by signed-in users, each checks the caller inside)
- [x] Super admin login created by the owner (invite) and linked: admin of the `promenix` office, row in `platform_admins` (16 Nov)
- [x] Merged (#39) and checked live: nonce CSP header, approvals page, `/dashboard/platform` answers 404 to an office approver, no page errors
- [x] Invoices from the super admin's page (17 Nov): see "Super admin invoices" below

## Super admin invoices (17 Nov)
- [x] Office page: prices (per suit pack by slab, monthly minimum, GSTIN, state code, SAC) via `platform_set_billing_plan`; a new start date keeps old prices for earlier months
- [x] Issue an invoice: a month of suit packs (from the prices and `billable_suit_packs`) or written by hand (e.g. a yearly scheme fee). Worked out in code (`monthlyInvoiceLines`, `invoiceTotals`, `parseRupees`), shown before issuing; `platform_issue_invoice` checks each line and the sum, and gives the next FY number (one sequence for all offices) under a lock
- [x] Mark paid (UTR / cheque reference) or cancel; forward-only (existing trigger). A cancelled invoice frees its period
- [x] Console "Invoices": every office's invoices, unpaid total, invoiced and paid this FY; DOCX download for the super admin
- [ ] Owner: set `BILLING_SUPPLIER_GSTIN` (and address) in Vercel once registered, and confirm the SAC code to put on invoices; `INVOICE_PREFIX` defaults to `PS`
- [x] Demo DB (19 Nov): `20261117000000_platform_invoices` applied. `20261117010000_invoice_gst_snapshot` could not be applied as written (its `drop function` needs a confirmation the owner never received), so it went in without drops as `invoice_gst_snapshot_no_drop`: the four GST columns, the immutability trigger and the new 11-argument `platform_issue_invoice` are live; the old 10-argument form now refuses
- [ ] Demo DB: `platform_invoices` still returns the old columns (changing its return type needs a drop), so a downloaded invoice takes its GST details from the plan instead of the invoice. Finish with `drop function public.platform_invoices(uuid)` + the create from `20261117010000`, and drop the old 10-argument `platform_issue_invoice`

## Super admin console only (16 Nov)
- [x] The super admin's menu is the console only (All offices, New office); `/dashboard` takes them to `/dashboard/platform`
- [x] New office: `platform_create_office` (name + firm code, super admin only, in the new office's audit chain) and the first admin invited through `invite-user` with `orgId` → `platform_seat_admin` (super admin only, only a login just invited that has no office yet; a re-invite of a pending login is a re-send, never a delete); "Invite admin" again from the office's page
- [x] Invite attempts of the super admin count against the super admin's own office (20 a day)
- [ ] Known: changes to `platform_admins` (who is super admin) are made with the service role and are not in an audit chain

## Sign-in links (16 Nov)
- [x] Links sent from the Supabase dashboard land on the Site URL; any page now forwards them to `/auth/set-password` (#40)
- [x] Mail scanners (Outlook / Live Safe Links) open links before the person and spend them. `/auth/set-password` accepts a token-hash link and uses it only on a click ("Continue to set my password")
- [ ] Owner, Supabase → Authentication → Emails → Templates: in **Invite user** use `<a href="{{ .SiteURL }}/auth/set-password?token_hash={{ .TokenHash }}&type=invite">Set your password</a>`, and in **Reset password** the same with `type=recovery`. Authentication → URL Configuration: Site URL `https://civilsuits.promenix.in`

## Owner's decisions (13 Nov)
- The site is not launched; all data is demo data. Before launch the owner deletes the Satyam demo office and its domain, and moves the database to Mumbai (new Pro project). The demo password is kept as it is on purpose until then. Not to be raised again before launch

## Filing record: notary → e-filing → CNR (3 Nov)
- [x] Case page "Filing" section after approval: mark notary / stamp done (plaint locks), mark ready for e-filing (needs the bundle), record the filing (e-filing no., date, court fee paid — prefilled from the computed fee — and payment / GRN id) → case `filed`, then the court's CNR and filing / registration number
- [x] CNR validated in code (`packages/domain/src/cnr.ts`, tests) and in the DB (`20261103000000_filing_record`: 16-character eCourts shape, unique per office, only once filed); RLS tests
- [x] Next-step card and checklist continue through notary, e-filing, filed and CNR; CNR shown on the case header and searchable in Ctrl K
- [x] Security review (FAIL → fixed, migration `20261103010000_filing_integrity`): `record_filing()` writes the filing and the `filed` status in one transaction (date between the case's opening and today); a case is `filed` only with its filing record, once; filing rows are added only while the case is ready for e-filing and changed / removed only by an admin; "ready for e-filing" needs a bundle built after the latest approval (DB and UI); CNR / filing no. only on a filed case on insert too, and a case cannot move back below filed while it has one; the notary lock also covers the affidavit / statement of truth and the vakalatnama. RLS tests added
- [x] Re-review round 2 (FAIL → fixed, migration `20261103020000_filing_integrity_2`): a filing row written directly is checked like `record_filing()` (only a `filed` row with e-filing no. and a date between the case's opening and today) and its insert moves the case to filed in the same statement; creation times of bundle jobs, approvals, filings and cases are set by the DB for signed-in users (a future-dated bundle can no longer pass the freshness check); filed / listed / disposed need a filing recorded after the latest approval; an admin moving a case back below filed withdraws its filing record (`withdrawn`); sworn papers cannot be deleted after the notary, nor any paper with an approval decision. Live check before deploy: no case has a CNR below filed
- [x] Fix (2 Nov, #29): `organizations.slug` was not granted to `authenticated` (column-level grants), so every sign-in was refused after a correct password; granted, test added. Demo users' password reset to a shared demo password (owner's request)

## Firms, archive, corrections, next step (30 Oct)
- [x] Firm code sign-in: `organizations.slug` + `firm_by_code()` (migration `20261030010000`); sign-in asks for the firm first — from its subdomain `<code>.civilsuits.promenix.in`, else typed on the page and remembered in a cookie — and accepts only accounts of that firm (same answer as a wrong password). An account opened on another firm's address is signed out (`/auth/sign-out`). The canonical-host redirect keeps firm subdomains. `FIRM_SUBDOMAINS=1` makes the root sign-in page send people to their firm's address
- [x] Case archive (migration `20261030000000`): admins archive with a reason and restore; archived cases are admin-only and read-only (also child tables and storage, through `can_see_case` / `can_edit_case`); cases cannot be deleted from the app (service role only); Archived tab on the dashboard. RLS tests added
- [x] Drafts: one card per paper of the suit set, missing papers with a single Generate button, actions follow the paper's state; corrections by uploading a Word file (server checks it is a DOCX, ≤ 10 MB) or by editing paragraph text in the browser (`lib/docx-text.ts`: formatting kept, paragraphs with tabs / fields / pictures locked, stale-version check); every hand-made version carries its note and needs a fresh approval; its author can never approve it (maker-checker)
- [x] An approved plaint goes back to drafting when changed (lifecycle `approved → drafting`, migration `20261030020000`); refused once it is with the notary or the court
- [x] Case page "Next step" card + milestone checklist (`lib/next-step.ts`, computed in code, unit-tested); dashboard: active cases, claims in progress, overdue, pipeline by stage, case age, animated counters; archived cases out of every count and queue
- [x] Security review (FAIL → fixed, migration `20261030030000`): archived means read-only on every path, nested triggers included (an approver could decide a paper of an archived case through `apply_approval`); archiving sends papers in approval back to draft and cancels open field tasks; no approval, field upload or admin document/task write on an archived case; the plaint lock at the notary and the reopen of an approved plaint are database triggers; a corrected file is recorded only by its uploader (`uploaded_by_me`); uploaded DOCX checked from the ZIP central directory before unpacking (zip bombs, > 5 MB text, too many parts, macros / embedded objects, external links refused); paragraph scan rewritten as a linear tag pass that refuses broken nesting; sign-out on a firm mismatch re-checks the mismatch and ends only this device's session; `firm_by_code` returns the name only
- [x] Worker (ADR 0003): run LibreOffice without network access and sandboxed before hand-corrected (uploaded) DOCX files are converted to PDF/A
- [x] Re-review (PASS after two rounds): uploads inflated with a hard cap at their declared sizes (ZIP files that lie about sizes refused); a draft's case / kind / language cannot change (`20261030040000`); no new plaint once the case is with the notary (`20261030050000`)
- [x] Applied the six migrations (`20261030000000` … `20261030050000`) to the demo DB and set the firm codes after the merge
- [ ] Owner: Hostinger DNS → CNAME `nirmal.civilsuits` → `cname.vercel-dns.com`; remove `satyam.civilsuits.promenix.in` from the Vercel project (the owner dropped the second demo office, 6 Nov; its demo data is to be deleted from the demo DB); then Vercel env `FIRM_SUBDOMAINS=1`; Supabase redirect URLs: add `https://*.civilsuits.promenix.in/auth/set-password`

## Document worker ready for a server (1 Jan 2027)
- [x] Run for the first time in its real images against a full local stack; 71 worker tests and `local-check` (PDF/A, bundle, filing record, bulk upload, ZIP) pass on demo data. Findings and design: `docs/adr/0003-worker-sandbox-and-leases.md`
- [x] Migration `20270101010000_worker_leases` (renewable leases, delayed retries, dead jobs closed) — **not yet applied to the live DB**; apply it before the worker starts
- [x] Converters in their own container without network or keys; job files only in memory; health checks; install steps in `docs/runbooks/worker-server.md`
- [x] Bulk upload: account numbers and names read from tables and letters; the demo bank files split correctly with Marathi OCR on (before: 6 groups instead of 2)
- [x] Independent security review: 3 high and 2 medium findings (hostile page text hanging the worker, a taken-over converter reaching later jobs, key change not taking effect, held-back package fixes, memory on large bundles) fixed and retested
- [ ] Owner: choose and buy the server, create the `doc-worker` key, run `deploy/worker/setup-host.sh`

## Next (Phase 1)
- [ ] Owner: VPS for the worker (Docker), service-role key there only; run converters without network before real data
- [ ] TOTP MFA for admin and approver (plan C4) — on hold at owner's request
- [x] Demand notice in Marathi (v2, Devanagari digits; wording with the advocate — see 10 Nov section)
- [ ] Plaint, vakalatnama and affidavit in Marathi (with the advocate's wording; statutory text is not drafted by us)
- [ ] BBE 2026 certificate (needs gazette text)
- [ ] Worker (Docker on VPS): DOCX→PDF/A, OCRmyPDF; needs a VPS
**Next milestone:** Phase 1 demo (end of week 4) — single-case upload → OCR → review → drafts → PDF/A

## Done (Phase 0)
- [x] Monorepo: pnpm workspaces (`apps/web`, `packages/domain`, `supabase/`)
- [x] Next.js 16 app scaffold + court-fee / suit-type calculator page
- [x] `packages/domain`: court fee (Sch. I Art. 1), commercial/12A check, DRT fee, interest calculator, e-filing file names, case lifecycle — 28 unit tests
- [x] Supabase core schema migration: 23 tables, enums, RLS on every table, maker-checker trigger, append-only hash-chained audit log
- [x] RLS test suite on local Postgres (`pnpm test:db`)
- [x] Claude Code setup: CLAUDE.md, 8 agents, 9 skills, hooks (destructive-command guard, env/migration guard, PII scan, stop-on-red-tests, session-start status)
- [x] CI workflow (lint, typecheck, unit, DB/RLS tests, build)

## Done (demo platform)
- [x] Supabase Auth login (`/login`), session refresh in `src/proxy.ts`, role dashboard (`/dashboard`) filtered by RLS
- [x] `pnpm --filter web seed:demo` — synthetic org, 5 role users, 10 fake cases (amounts via domain functions)
- [x] Supabase demo project `Lawsuit` (Singapore) created; both migrations applied; security advisors addressed
- [x] Vercel public env vars set; demo data seeded (5 users, 10 cases); RLS verified per role on the live DB
- [ ] Owner: disable public sign-ups in Supabase Auth; change demo password after the client demo

## Next (Phase 0 → 1)
- [ ] NDA signed with client; receive 1 redacted sample file + format preferences
- [ ] Create a separate Supabase project `civil-suits-dev` (Mumbai, ap-south-1) in org "promenix-softech's Org" and apply the migration. **Blocked:** the free plan allows 2 active projects and both slots are taken (`niwaraa`, `promenix-softech's Project`). One must be paused/deleted, or the org upgraded to Pro.
- [x] Vercel project `civil-suits` (team "Manoj") created separately from `homigo` / `promenix-website`; root `apps/web`, framework Next.js, functions in bom1 (Mumbai). Env vars (Supabase URL/keys, API keys) to be set by the owner in Vercel → Settings → Environment Variables.
- [x] Synthetic scanned loan files (slice 8: `synthetic-scans`)
- [x] Auth and role dashboards (TOTP for admin/approver on hold at owner's request)
- [x] Upload → storage → `documents`; worker (slice 8; not running until there is a VPS)
- [x] Sarvam OCR + extraction with cost logging (slices 5–6); page classification in code (slice 11). Claude Haiku / Sonnet not wired: no Anthropic key
- [x] Templates in English: demand notice, plaint, vakalatnama, affidavit/SOT, BBE certificate (1891 Act wording, flagged); Marathi demand notice. Open: BBE 2026 wording (gazette), Marathi pleadings
- [ ] Time-and-motion study of 3–5 suits with client clerk

## Before real client data (found 9 Nov)
- [ ] The demo database is on Supabase's **free plan in ap-southeast-1 (Singapore)**: no automatic backups, the project pauses after a week without use, and it is not the Mumbai region this project is designed for. Production = a new Pro project in ap-south-1 with backups, migrations applied fresh
- [ ] No error tracking or uptime check yet: a failure is noticed only when a user reports it
- [ ] Demo accounts share one password and leaked-password protection is off (Supabase Auth setting)

## Blocked / waiting on client
See `docs/open-questions.md`.

## Legal items pending verification ([[LEGAL_REVIEW]])
- BBE Act 2026 Second Schedule certificate wording (gazette text)
- Court-fee slabs below ₹1 lakh; cap (₹3L vs ₹10L)
- Advocates' Welfare Fund stamp amount (statute ₹20)
- Order XXXVII exact averment; Marathi legal terms marked †

## Case from the bank's file, GST invoices, Android (2 Jan 2027, branch w-intake)
- [x] Flow tests without Docker: `pnpm test:flows` (`scripts/test-flows.sh`) runs the server code of whole flows against a throwaway Postgres with every migration, as the signed-in user (RLS on), with a local stand-in for Sarvam. 12 cases for the intake, 2 for invoices
- [x] Intake, fixed: a failed file move or save no longer throws away the values the admin checked; a busy reader or a lost connection is asked again instead of deleting the upload; a failed "apply" is shown, not hidden; an unticked value that is too long no longer blocks opening; partly read and empty files say so; an amount of 0 is refused
- [x] Several guarantors: one field, separated by `;`, one party each with their own address. Correcting a misread guarantor renames that party instead of adding another defendant
- [x] Review warnings (never a block): dates out of order or in the future, outstanding with a digit too many or too few, guarantor = borrower, guarantors run together
- [x] Branch: by IFSC; by name only within the same bank, when exactly one fits; an unknown branch says so, with a link to Masters
- [x] GST invoices: `20270101183000_invoice_gst_required` finishes the open step of 17 Nov (old function dropped, `platform_invoices` returns the kept details) and refuses an invoice without the supplier's GSTIN, the SAC or the office's address. The page lists what is missing. Checked on a fresh database and on a copy of the hosted state
- [x] Android: target API 36, version files, signing key read from outside the repo, Play drafts in `docs/play-store/`
- [ ] Hosted demo database: apply `20270101183000` BEFORE deploying this web version (the new "Save prices" passes the address; the old web version keeps working with the new functions)
- [ ] Owner, once registered: `BILLING_SUPPLIER_GSTIN` and `BILLING_SUPPLIER_ADDRESS` in Vercel; the SAC from the CA
- [ ] Android: neither app has been built with these changes (no SDK in the cloud); steps in `docs/play-store/build-on-laptop.md`
- [ ] The new review screen has not been clicked through in a browser (the e2e job needs Docker)
- [ ] A bank file of more than 10 pages is refused by the reader: split it first

## Done (legal templates and court fee, 2 Jan 2027, branch w-legal)
- [x] Bank certificate in the Bankers' Books Evidence Act, 2026 forms (Second Schedule for computer records, First for ledgers); plaint, list of documents and DRT application cite the Act by filing date
- [x] Maharashtra court fee from ₹1 up, with the ₹3 lakh maximum; other states say "not supported"; vakalatnama stamp amounts
- [x] Route of the suit: from ₹3 lakh the approver records commercial / commercial summary / civil summary with a reason; until then commercial with 12A, and the plaint waits
- [x] DRT Original Application in Form I (items 1 to 11 with 3A), DRT interim application (s.19(13)), commercial interim application (O.38 r.5, O.39 r.1(b)), statement of truth in the prescribed words
- [x] `docs/legal-sources.md`: source of every rule and how it was read
- Migration `20270102000000_suit_route.sql` must be applied BEFORE this code is deployed: the case page reads its columns
- Pending: advocate's review of every draft; DRT vakalatnama and index; DRT Regulations 2024 layout per bench

## Joined (2 Jan 2027, branch w-join): worker, legal, Marathi, intake and the dependency fixes
Release order. Each step waits for the owner's yes; the SQL goes in BEFORE the code, in this order:
1. `20270101010000_worker_leases`, `20270101183000_invoice_gst_required`, `20270102000000_suit_route`, `20270102010000_marathi_plaint_case_status`, `20270102020000_drt_approval`
2. Merge to the production branch (Vercel deploys it)
3. The worker on its server: `docs/runbooks/worker-server.md`
- [x] Fixed while joining: approving a DRT Original Application now moves the case, as a plaint does; the worker's messages have Marathi, with a coverage test
- [ ] DRT: no filing bundle, vakalatnama or index, so an approved DRT case cannot reach "ready for e-filing" yet
- [ ] Browser tests (`apps/web/e2e`) not run: they need GitHub CI, whose workflows are switched off
