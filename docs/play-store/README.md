# Google Play: Civil Suits and Civil Suits Field

State on 2027-01-01: the code is prepared. **Nothing has been built, signed, uploaded or tested on a
phone with these settings yet.** The first build is on the owner's laptop: `build-on-laptop.md`.

| | Civil Suits (website app) | Civil Suits Field |
|---|---|---|
| Folder | `apps/android` | `apps/field-android` |
| applicationId (permanent after the first upload) | `com.promenix.civilsuits` | `com.promenix.civilsuitsfield` |
| What it is | Opens civilsuits.promenix.in through the phone's browser (Trusted Web Activity) | Native app for field staff |
| Version | `apps/android/version.properties` | `apps/field-android/version.properties` |
| Android versions | 7.0 (API 24) and up, targets 16 (API 36) | 8.0 (API 26) and up, targets 16 (API 36) |
| Permissions | Internet | Internet, biometric unlock |

## What Play requires now

- New apps and updates must target **Android 16 (API 36)** since 31 August 2026.
  Source: https://developer.android.com/google/play/requirements/target-sdk (page dated 2026-12-24).
- 64-bit native libraries must support 16 KB memory pages; updates without it are refused from
  **1 February 2027**. Source: https://developer.android.com/guide/practices/page-sizes.
  The field app takes in a small native library through Jetpack Compose, so check the built file
  (`build-on-laptop.md`, step 7b).
- A privacy policy on a public web page (not a PDF), linked in Play Console **and inside the app**.
  Source: https://support.google.com/googleplay/android-developer/answer/10144311
- Working sign-in details for the reviewer, in English, that work from any country and need no
  one-time code. Source: https://support.google.com/googleplay/android-developer/answer/15748846

## Decide first (owner)

1. **Public listing or private?** Both apps are useful only to invited offices. A private app
   (Managed Google Play, only for named organisations) or a closed-testing track reaches them
   without a public listing. The target-API page exempts permanently private apps for one organisation.
2. **Real data.** The live database is the demo one: free plan, Singapore, no automatic backups
   (`docs/DEMO_SETUP.md`). The project's own plan is a paid project in Mumbai before real bank
   data. The privacy policy and Data safety answers must match the database the published app uses;
   the field app's address is set at build time (`fieldSupabaseUrl`, `fieldSupabaseKey`).

## Order of steps

"Owner" = only the owner can do it. "Code" = can be prepared in the repository.

1. Owner: read and correct `privacy-policy-draft.md`, fill every `[[...]]`. Get legal advice if real bank data is involved.
2. Code: publish it as a public page on the website, and link it on the website's sign-in page (this covers the website app).
3. Owner: create the two upload keys and back them up (`build-on-laptop.md`, steps 3 and 4).
4. Owner: build both bundles on the laptop; give the field app the policy address (`-PfieldPrivacyPolicyUrl=...`).
5. Owner: try both apps on a real phone: sign in, rotate, back gesture, keyboard over the note, camera photo, chosen photo, mark done, sign out.
6. Owner: in Play Console create the two apps, accept the declarations and turn on Play App Signing.
7. Owner: upload to **Internal testing** first.
8. Owner: copy the **app signing key** SHA-256 from Play Console (App integrity). Code: put it in the website's `/.well-known/assetlinks.json` (below).
9. Owner: fill in App content: privacy policy, app access, ads (none), content rating, target audience (18 and over), Data safety, financial features, government apps, health, news. Names in the console may differ.
10. Owner: store listing: texts from `store-listing-*.md`, icon, feature graphic, screenshots.
11. Owner: closed testing where it applies, then production.

### Closed testing

Personal developer accounts created after 13 November 2023 must run a closed test with at least
12 testers, opted in for 14 days without a break, before asking for production access.
Source: https://support.google.com/googleplay/android-developer/answer/14151465. That page speaks
only of personal accounts; an organisation account shows in its own console whether any test is required.

### Website link file (needed by the website app)

Without it the app still opens, but with a browser address bar on top. The site does not have this
file today. It must answer at `https://civilsuits.promenix.in/.well-known/assetlinks.json` with
status 200, type `application/json`, no sign-in and no redirect:

```json
[{
  "relation": ["delegate_permission/common.handle_all_urls"],
  "target": {
    "namespace": "android_app",
    "package_name": "com.promenix.civilsuits",
    "sha256_cert_fingerprints": ["[[SHA-256 of the app signing key from Play Console]]"]
  }
}]
```

To see the same full-screen view with a build installed straight from the laptop, add the upload key's SHA-256 too.

### Test accounts for the review (App access)

- Website app: one account in a demo office with synthetic cases. Field app: one account with the
  `field` role **and at least one open task**.
- Enter the passwords only in Play Console, never in this repository. Keep both accounts working for
  every later update, since reviews repeat.
- Say in the notes for the field app: "The phone must have a screen lock (PIN or fingerprint); the
  app asks for it when reopened. Screenshots are blocked. The app does not open on rooted phones."
- Google's automatic test phones may have no screen lock or count as rooted, so their report can show
  only the first screens.

### Screenshots

- Phone screenshots, a 512x512 icon and a 1024x500 feature graphic are needed for each app.
  Play Console shows the exact current sizes.
- The field app's release build blocks screenshots. For the pictures only, install a debug build:
  `.\gradlew.bat assembleDebug "-PfieldAllowScreenshots=true"`.
- Use synthetic demo data only.

### Account deletion

Neither app lets a person create an account: an office admin or Promenix invites them. Google's
account-deletion rule is about apps in which accounts are created
(https://support.google.com/googleplay/android-developer/answer/13327111) and does not say how it
treats invited accounts. Play Console may still ask for a deletion address; the policy page with a
contact then serves. The website has no "remove a user" function today: Promenix would do it by hand.

## Android 16 behaviour changes, checked against the code

List: https://developer.android.com/about/versions/16/behavior-changes-16

| Change | Effect here |
|---|---|
| Edge-to-edge cannot be switched off | Field app already drew edge to edge. Fixed: dark status-bar icons on the dark background, content under side cutouts, keyboard over the note field. Website app: the browser draws the page |
| Predictive back on by default | Field app uses `BackHandler`, which supports it; nothing uses `onBackPressed` |
| Orientation and size limits ignored on large screens | Neither app sets any. Fixed: the camera photo was lost if the screen was rebuilt meanwhile. On a tablet the layout only stretches |
| Photo access | No storage or media permission is asked. Photos come from the system file chooser and the camera app |
| Elegant font height | Android's own font change; check Marathi court names on a phone |
| Health, Bluetooth, fixed-rate work, local network, MediaStore version | Not used |

Known limit: if Android closes the field app completely while the camera is open, the picture has to be taken again.
