# ADR 0003 — Worker sandbox, leases and retries

**Status:** Accepted for the first server (2027-01-01). Builds on ADR 0002.

## Context
The worker had never run outside tests. Bringing it up against a real API and the real image showed:
the image could not start (Node 20; supabase-js needs 22+), `pnpm start` would download pnpm at every
start, a job longer than 15 minutes would be handed out twice, a job whose worker died on its third
attempt blocked its case for ever, a retry failed because its own earlier output was in the way, and
all three attempts were used up within seconds. ADR 0002 also left one condition open: no real data
before the converters run without network or keys, because LibreOffice, Ghostscript and OCRmyPDF parse
files from outside.

## Decision
- **Two containers.** `worker` holds the key and talks to Supabase; it contains no converter.
  `converter` runs the tools; it has no network, no key, and refuses to start if given one. Both are
  read-only, as different users. The worker and the tools have no capabilities; the small service
  that starts the tools keeps three (SETUID, SETGID, KILL), so they run as a user of their own, and
  everything they left running is killed after each run. If something survives, the container restarts. The worker asks for one tool run per
  connection on a Unix socket; the request names a known tool and one job directory.
- **Files pass through a memory-backed volume** that only these two can enter. The worker writes with
  `O_EXCL` and reads regular files with `O_NOFOLLOW`, so a planted link cannot make it upload its key.
- **Leases.** The worker renews `locked_at` every minute; complete / fail carry the attempt number, so
  a worker that lost a job cannot finish it. Claiming closes jobs that died three times.
- **Retries** wait 1 and 4 minutes. A `JobError` (something a person must fix) fails at once and names
  the annexure. Shutdown hands the job back without counting the attempt.
- **A stuck worker** (main thread blocked for 2 minutes) is ended by a watchdog thread and restarted.
- **Limits:** 60 minutes per job, 400 MB of scans per bundle, 1,000 pages per bundle, 300 per annexure, memory and process limits
  per container. A bundle over 25 MB is merged again with scans at 200, then 150 dpi, and
  `output_meta.imageDpi` records it.
- In development and tests (`CONVERTER_SOCKET` unset) the same code runs the tools in-process.

## Consequences
- The open condition of ADR 0002 is met. A subverted tool sees the files of its own job only, and can
  spoil only that job's output. What remains is a flaw in the Linux kernel itself; gVisor or a
  virtual machine per job would be the next step, if it is ever needed.
- The key still has full service-role rights in Supabase, as the storage and queue functions need.
  A dedicated, separately revocable key limits the damage of a leak in time, not in scope.
- Reducing scans below 300 dpi departs from the e-filing guideline. It happens only when the file
  would otherwise be refused for its size.
- One worker per server: it clears the job directory between jobs.
- `apps/worker/scripts/local-check.ts` walks every worker-dependent part against a local stack.
