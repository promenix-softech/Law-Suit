# Data safety answers: Civil Suits (website app)

DRAFT for the owner to confirm in Play Console. Rules used:
https://support.google.com/googleplay/android-developer/answer/10787469.

The Android app itself has no code of its own that reads or sends data: it opens our website in the
phone's browser (`apps/android/app/src/main/AndroidManifest.xml`). Google wants data declared where
an app controls the web content it opens. The website is ours, so these answers **declare what the
website collects**. That is the careful reading.

## Overview questions

| Question | Answer | Rests on |
|---|---|---|
| Does the app collect or share any required user data type? | Yes, through the website | `apps/web/src` |
| Is all of it encrypted in transit? | Yes | `usesCleartextTraffic="false"` in the manifest; HSTS in `apps/web/next.config.ts`; `upgrade-insecure-requests` in `apps/web/src/lib/csp.ts` |
| Can users create an account in the app? | No; an admin invites them. Confirm that public sign-ups are off in Supabase (open item in `docs/STATUS.md`) | `apps/web/src/app/login/login-form.tsx`, `apps/web/src/app/dashboard/team/invite-form.tsx` |
| Can users ask for their data to be deleted? | Yes, by writing to the contact in the policy. Answer yes **only once that contact exists and is read** | `docs/runbooks/retention-erasure.md` |

## Data types: answer "collected"

Purpose: "App functionality"; for email, name and user ID also "Account management". None is used for
ads or analytics. Apart from sign-in, all of it is entered by office staff about cases.

| Play data type | Required or optional | What it is | Rests on |
|---|---|---|---|
| Personal info: Name | Required | Staff and case parties | `supabase/migrations/20261020000000_core_schema.sql`, tables `profiles`, `parties` |
| Personal info: Email address | Required | Sign-in, invitations | `login-form.tsx`, `invite-form.tsx` |
| Personal info: User IDs | Required | Account id | `apps/web/src/lib/supabase/server.ts` |
| Personal info: Address | Optional | Case parties | `apps/web/src/app/dashboard/cases/[id]/extract-actions.ts` |
| Personal info: Phone number | Optional | Only inside scanned papers and the text read from them; declared to be safe | `apps/web/src/app/dashboard/cases/[id]/ocr-actions.ts` |
| Personal info: Other info | Optional | The office's PAN in settings; dates of birth, PAN or Aadhaar inside scanned papers | `apps/web/src/app/dashboard/settings/settings-form.tsx`, `ocr-actions.ts` |
| Financial info: Other financial info | Optional | Loan account, sanctioned and outstanding amounts; the office's bank account | `extract-actions.ts` (table `loans`), `settings-form.tsx` |
| Photos and videos: Photos | Optional | Proof photo on a field task | `apps/web/src/app/dashboard/tasks/task-controls.tsx` |
| Files and docs | Optional | Scanned and uploaded case papers | `supabase/migrations/20261020020000_case_files_storage.sql` |
| App activity: Other user-generated content | Optional | Notes, instructions, drafts | tables `tasks`, `drafts` |
| App activity: Other actions | Required | Record of who changed what and when | table `audit_log` |

## "Shared": answer No, if these hold

Supabase, Vercel and Sarvam AI handle data for us (`apps/web/src/lib/supabase`,
`apps/web/src/lib/ocr/sarvam.ts`). Google does not count a service provider as sharing when it works
only on our instructions. **Owner: confirm this in each company's terms**, above all Sarvam's, which
receives scanned pages unmasked. If one may use the data for itself, answer "shared" for Files and docs.

## Data types: answer "not collected"

| Play data type | Why | Rests on |
|---|---|---|
| Location, audio | Switched off for the site | `Permissions-Policy` in `apps/web/next.config.ts` |
| Contacts, calendar, messages, health, web history | No such code | `apps/web/src` |
| Payment info, purchase history | No payment is taken; the billing page shows invoices | `apps/web/src/app/dashboard/billing` |
| Crash logs, diagnostics, advertising or device IDs | No analytics or crash library | `apps/web/package.json`, `apps/android/app/build.gradle.kts` |

The browser may keep its own records under its own policy; that is not this app's data.

## Other App content answers

- Ads: none. Target age: 18 and over.
- App access: restricted, sign-in needed (see `README.md`, test accounts).
- Financial features: the app prepares legal papers about bank loans; it does not offer or arrange
  loans, payments or accounts. Read the form's own wording before choosing "none".
- Government app: no. Say nowhere that it belongs to or is approved by a court, eCourts or a bank.
