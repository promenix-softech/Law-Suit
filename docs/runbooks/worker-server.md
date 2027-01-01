# Runbook: the document worker's server

The worker makes PDF/A files and e-filing bundles, splits bulk uploads and builds case ZIPs. It is
two containers on one small server (design: `docs/adr/0003-worker-sandbox-and-leases.md`). The web
app keeps working without it; jobs wait in the queue.

## Server
Ubuntu 24.04, 2 vCPU, 8 GB RAM, 40 GB disk or more, in Mumbai if possible. No domain or open port is
needed: the worker only makes outgoing calls. Use the server for nothing else.

Measured on 1 Jan 2027 with the demo scans (300 dpi, English + Marathi OCR, 11 pages):

| CPU | Time per scanned page | 100-page bundle (estimate) |
|---|---|---|
| 2 | 2.3 s | about 4 min |
| 1 | 4.0 s | about 7 min |

4 GB RAM works with the smaller limits `setup-host.sh` then picks, but has not been tried with the largest jobs.

## Before the first start
1. **Database:** apply migration `20270101010000_worker_leases.sql`. The worker needs its functions.
2. **Key:** Supabase → Project Settings → API Keys → create a *new secret key* named `doc-worker`.
   One key per purpose means this one can be revoked without touching the web app. It is pasted on
   the server only: never in chat, mail, the repo or Vercel.
3. **Old jobs:** jobs already waiting start at once. Look first (SQL editor):
   `select id, kind, created_at from doc_jobs where status = 'queued' order by created_at;`

## Install (about 10 minutes of typing and waiting)
Sign in to the server with an SSH key, as a user with sudo.

```bash
sudo apt-get update && sudo apt-get install -y git
sudo git clone https://github.com/promenix-softech/Law-Suit.git /opt/civil-suits
cd /opt/civil-suits
sudo bash deploy/worker/setup-host.sh
```

The script installs Docker from Ubuntu, closes every incoming port except SSH, turns on automatic
security updates, asks for the project URL and the key, builds both images and waits until the
worker has reached the queue. It ends with `OK: the worker is running version …`.

If the repo is private, add the server's own public key as a read-only *deploy key* on GitHub and
clone with the `git@github.com:` address.

Then turn off password sign-in for SSH (`PasswordAuthentication no` in
`/etc/ssh/sshd_config.d/10-keys-only.conf`, `sudo systemctl reload ssh`), after checking in a second
window that the key works.

## Try it
On a demo case with an approved plaint and list of documents: **Prepare e-filing bundle**. It should
be ready within a minute or two, with bookmarks and page numbers.

## Daily use

| Task | Command (in `/opt/civil-suits`) |
|---|---|
| Is it well? | `sudo docker ps` (both must say *healthy*) |
| What did it do? | `sudo docker logs --since 1h civil-suits-worker-worker-1` (ids only, never names) |
| Update | `sudo bash deploy/worker/update.sh` (monthly at least: it also brings security fixes) |
| Go back | `sudo git checkout <older version> && sudo bash deploy/worker/update.sh --no-pull`. Before the next normal update: `sudo git checkout -` |
| Stop / start | `sudo docker stop -t 90 civil-suits-worker-worker-1` / `sudo docker start civil-suits-worker-worker-1` |
| New key | `sudo rm /etc/civil-suits/service-role.key && sudo bash deploy/worker/setup-host.sh`, then revoke the old one in Supabase |

Settings are in `/etc/civil-suits/worker.env`; after a change run `update.sh --no-pull`.

- `CONVERTER_MEMORY`, `JOB_DIR_SIZE`, `WORKER_MEMORY`: set from the server's memory.
- `EXPORT_MAX_MB` (45): raise it only together with the upload limit in Supabase → Storage settings.
- `EXPORT_KEEP_DAYS`, `BATCH_KEEP_DAYS` (7), `INTAKE_KEEP_HOURS` (24): when copies are deleted.

## When something is wrong
- **Worker unhealthy:** it has not reached the queue for 5 minutes. The log says why (`queue error`).
  Usual causes: wrong or revoked key, Supabase paused, migration missing.
- **A job failed:** the case page shows the reason. The office can fix what it names (a locked or
  damaged annexure, a missing court) and press the button again. Anything else was tried three times.
- **Server restarted or crashed:** nothing to do. The interrupted job is taken up again after 15
  minutes (bulk uploads 30).
- **Server may be compromised:** `docs/runbooks/breach.md`; revoke the `doc-worker` key first.

## What is where
Scans and drafts exist on the server only while a job runs, and only in memory. There is no backup
to make: everything lasting is in Supabase, and a new server is set up with the steps above.
