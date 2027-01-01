# Data safety answers: Civil Suits Field

DRAFT for the owner to confirm in Play Console. Rules used:
https://support.google.com/googleplay/android-developer/answer/10787469 ("collect" = send off the
phone; a company working only on our instructions is not "sharing").

Paths are under `apps/field-android/app/src/main/java/com/promenix/civilsuitsfield/` unless shown in full.

## Overview questions

| Question | Answer | Rests on |
|---|---|---|
| Does the app collect or share any required user data type? | Yes | `data/SupabaseApi.kt` |
| Is all of it encrypted in transit? | Yes | `apps/field-android/app/src/main/res/xml/network_security_config.xml` (no cleartext), `https` address in `app/build.gradle.kts` |
| Can users create an account in the app? | No; they are invited and only sign in | `ui/AuthScreens.kt`, `docs/runbooks/onboard-office.md` |
| Can users ask for their data to be deleted? | Yes, by writing to the contact in the policy. Answer yes **only once that contact exists and is read** | no such function in the app; `docs/runbooks/retention-erasure.md` |

## Data types: answer "collected"

None is "shared". None is processed only for a moment. Purpose is "App functionality"; for email and user ID also "Account management".

| Play data type | Required or optional | What it is | Rests on |
|---|---|---|---|
| Personal info: Email address | Required | Work email at sign-in | `SupabaseApi.signIn` |
| Personal info: User IDs | Required | Account id in each request | `AppViewModel.loadFieldUser`, `fetchTasks` |
| Photos and videos: Photos | Optional | Proof photo | `AppViewModel.complete`, `SupabaseApi.upload` |
| App activity: Other user-generated content | Optional | Note on a task | `AppViewModel.complete` |
| App activity: Other actions | Required | Task started or done | `AppViewModel.start`, `complete` |

The password is also sent at sign-in; the form has no type for it. The person's name and office are
shown in the app but come *from* the server, so the app does not collect them.

## Data types: answer "not collected"

| Play data type | Why | Rests on |
|---|---|---|
| Location | No permission; photos are saved again without their hidden details | `AndroidManifest.xml`, `AppViewModel.shrink` |
| Financial, health, messages, contacts, calendar, audio, web browsing | No such code or permission | `AndroidManifest.xml` |
| Files and docs | Only pictures are accepted | `AppViewModel.shrink` refuses anything else |
| Crash logs, diagnostics | No crash or analytics library | `app/build.gradle.kts` dependencies |
| Device or other IDs | None read | whole source folder |
| Biometrics | Checked by Android; the app gets only yes or no | `security/DeviceGuard.kt` |

A proof photo or note can show someone else's details (a stamped paper, for example). It stays declared as photo and note.

## Other App content answers

- Ads: none. Target age: 18 and over.
- App access: restricted, sign-in needed (see `README.md`, test accounts).
- Financial features: none offered to the user. Government app: no. Health: no. News: no.
