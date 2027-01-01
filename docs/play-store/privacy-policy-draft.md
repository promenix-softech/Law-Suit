# DRAFT: Privacy Policy for Civil Suits and Civil Suits Field

> **DRAFT for the owner to review. Not published, not legal advice.** Written from the code as of
> 2027-01-01. Fill every `[[...]]`, remove this box and "Notes for the owner", then publish it as a
> public web page (Google Play does not accept a PDF).

Effective date: [[date]]

This privacy policy covers two apps by **Promenix Softech LLP** ("we"):

- **Civil Suits** (`com.promenix.civilsuits`), which opens the Civil Suits website, civilsuits.promenix.in;
- **Civil Suits Field** (`com.promenix.civilsuitsfield`), the app for field staff.

They are work tools for advocate offices that prepare bank-recovery suits. Only people invited by an
office or by us can sign in. They are not meant for children.

## Who decides about the data

The advocate office you work for decides which case data is entered and how long it is kept. We run
the service and handle that data on the office's behalf. If your details appear in a case, for
example as a borrower or guarantor, please write to that office first; we help it answer.

## What is handled

**Your account (both apps):** work email address, password, name, office and role. The password is
sent over an encrypted connection to our sign-in provider. The apps do not store it.

**Civil Suits Field:**

- The tasks given to you: type of work, case number, court, bank branch, due date and the office's instructions.
- What you send back: that you started or finished a task, when, an optional note and an optional proof photo.
- A proof photo comes from your camera app, or from a file you choose. Before sending, the app shrinks
  it and saves it again, which removes the location and other hidden details a camera may add. What
  the picture itself shows stays visible.
- The app refuses notes that contain a PAN or a number of nine or more digits.

**Civil Suits (website):** what office staff enter or upload for a case: names and addresses of
borrowers and guarantors, loan and account details, amounts, dates, scanned documents, drafts, notes,
hearing dates, and a record of who did what and when. Scanned documents can show more, such as phone
numbers, dates of birth, PAN or Aadhaar. For the office itself: its bank account and PAN for invoices
and papers. The website uses only the cookies it needs to keep you signed in and remember your
language, view and office.

**Technical records:** the companies that host the service may keep ordinary server logs, such as IP
address, browser type and time of request, for security and running the service.

## What the apps do not do

- They do not ask for or use your location, contacts, call records, messages or microphone.
- They contain no advertising and no advertising or usage-tracking tools.
- Fingerprint and face checks are done by your phone. The app only learns whether the check passed.
- We do not sell personal data.

## What the data is used for

Signing you in, showing and recording work on cases, preparing court papers, keeping a record of
changes, security, support, and billing the office. Not for advertising.

## Who else handles it

Companies that run parts of the service for us:

| Company | What for |
|---|---|
| Supabase | Database, sign-in and file storage, currently in **Singapore** |
| Vercel | Hosting of the website |
| Sarvam AI | Reading text from scanned pages and picking out details, when office staff start it |
| [[email provider for invitations and password mails]] | Sending those mails |

People in your own office see data according to their role. We may also have to give data to an
authority where the law requires it.

Data is therefore stored outside India, in Singapore, at present. [[Change this if the live service moves to Mumbai.]]

## How it is protected

- All connections are encrypted (HTTPS).
- Database rules let a person see only their own office's data, and field staff only their own tasks.
- Borrowers' loan account numbers and the text and details read from scanned pages are also encrypted one by one before they are stored. Names, addresses and amounts confirmed on a case are protected by the database rules above.
- Civil Suits Field asks for your phone's fingerprint, face or screen lock when it is opened again,
  blocks screenshots, keeps your sign-in encrypted on the phone and leaves it out of phone backups.

No system is perfectly safe. If something goes wrong with your data we will inform the office, and the authorities where the law requires it.

## How long it is kept

Each office decides; these are our standard periods [[owner and office to confirm]]:

| Data | Kept |
|---|---|
| Case record, drafts, filed papers, scans, recognised text, proof photos | Until the suit has ended and the time for appeal and execution has passed, then as the bank instructs |
| Record of who changed what | As long as the office uses the service; never edited |
| Usage records and invoices | 8 years |
| Exported files (ZIP) | 30 days |
| Bank files uploaded for opening cases | One to 30 days, by kind [[only true once the clean-up program runs]] |
| Your account | [[period after you leave the office]] |
| On the phone | The sign-in until you sign out or uninstall; temporary photo files until the task is sent, the photo is removed or the app is next started |

## Your choices

You can ask to see, correct or delete your personal data, or to close your account. Write to us or to
your office's admin. A request can be refused where the data is needed for a live legal claim; you
will then be told why. You can also sign out or uninstall at any time; that does not delete what you already sent to the office.

## Contact

Promenix Softech LLP, [[registered address]]
Privacy and grievance contact: [[name or role]], [[contact email]]

We will post any change on this page with a new date.

---

## Notes for the owner (remove before publishing)

Where each statement comes from:

- Field app: `data/SupabaseApi.kt` (what is sent), `AppViewModel.kt` (`noteProblem`, `complete`,
  `shrink`, `clearProofFiles`), `security/TokenVault.kt`, `security/DeviceGuard.kt`, `AndroidManifest.xml`.
- Case data fields: `supabase/migrations/20261020000000_core_schema.sql`. The table also has columns for
  a party's phone, date of birth, PAN and Aadhaar's last four digits. The website code does not fill them today
  (only an old or hand-made row could), so the policy does not say that they are collected as fields. Update it if that changes.
- Encrypted one by one: `apps/web/src/app/dashboard/cases/[id]/ocr-actions.ts` and `extract-actions.ts`.
- Cookies, all in `apps/web/src/lib`: `lang.ts`, `view-mode.ts`, `firm-server.ts` and the `server.ts` in its `supabase` folder.
- Sarvam: `apps/web/src/lib/ocr/sarvam.ts` and `apps/web/src/lib/extract`.
- Region: `docs/DEMO_SETUP.md`. Retention: `docs/runbooks/retention-erasure.md`, where the periods
  are **proposals** still to be confirmed.

Check or decide:

1. Sarvam gets the scanned pages as they are, with names and numbers visible. Confirm its terms on storing and using them. The project rules also name Claude (Anthropic); the running website code does not call it. Add it here before it is switched on.
2. Automatic removal exists only for bank files uploaded to open cases (`apps/worker/src/supabase.ts`: 24 hours for a single file, 7 days after a batch closes, 30 days if abandoned). That worker does **not run** on the live site yet. No automatic removal of exports after 30 days was found in the code. Promise only what really happens.
3. The website has no function to remove a user. Agree who does it, and how fast.
4. Who sends the invitation mails (Supabase's own mail service or another one)?
5. Have a lawyer check it against the DPDP Act before real bank data is used.
