/**
 * Walks the four worker-dependent parts of the product end to end against a LOCAL Supabase stack
 * with the demo seed and a running worker, signed in as the demo users (so RLS and every database
 * rule apply, as in the web app):
 *   1. draft DOCX → PDF/A           3. notary → ready → filed → CNR (the filing record)
 *   2. e-filing bundle              4. bulk upload of many loan files, and the case ZIP export
 *
 *   SUPABASE_URL=http://127.0.0.1:54321 ANON_KEY=… DEMO_PASSWORD=… \
 *     pnpm --filter @civil-suits/worker local-check [folder to keep the results in]
 *
 * Synthetic data only. Refuses any address that is not this computer.
 */
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { strFromU8, unzipSync } from "fflate";

const url = process.env.SUPABASE_URL ?? "";
if (!["127.0.0.1", "localhost"].includes(new URL(url).hostname)) throw new Error("This check runs against a local stack only");
const need = (name: string) => process.env[name] || (() => { throw new Error(`${name} is required`); })();
const DOCS = resolve(dirname(fileURLToPath(import.meta.url)), "../../../docs");
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const keep = process.argv[2] ? resolve(process.argv[2]) : null;
if (keep) mkdirSync(keep, { recursive: true });
const run = Date.now().toString(36).toUpperCase();
const tmp = mkdtempSync(join(tmpdir(), "local-check-"));

const say = (s: string) => console.log(s);
function check(ok: unknown, what: string) {
  if (!ok) throw new Error(`FAILED: ${what}`);
  say(`  ok  ${what}`);
}
/** Result of a call that must succeed. */
function must<R extends { data: unknown; error: { message: string } | null }>(r: R, what: string): NonNullable<Extract<R, { error: null }>["data"]> {
  if (r.error || r.data == null) throw new Error(`FAILED: ${what}: ${r.error?.message ?? "no data"}`);
  return r.data as NonNullable<Extract<R, { error: null }>["data"]>;
}

async function signIn(who: string): Promise<SupabaseClient> {
  const sb = createClient(url, need("ANON_KEY"), { auth: { persistSession: false } });
  must(await sb.auth.signInWithPassword({ email: `${who}@demo.civilsuits.test`, password: need("DEMO_PASSWORD") }), `sign in ${who}`);
  return sb;
}

async function until<T>(what: string, get: () => Promise<T | null | undefined | false>, seconds = 240): Promise<T> {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await new Promise((r) => setTimeout(r, 1500))) {
    const v = await get();
    if (v) return v;
  }
  throw new Error(`FAILED: ${what} did not finish in ${seconds} s`);
}

interface JobRow {
  status: string;
  attempts: number;
  output_path: string;
  output_meta: Record<string, unknown>;
  error: string | null;
}
async function job(sb: SupabaseClient, org: string, caseId: string, kind: string, payload: object): Promise<JobRow> {
  const { id } = must(await sb.from("doc_jobs").insert({ org_id: org, case_id: caseId, kind, payload }).select("id").single(), `queue ${kind}`);
  return until(kind, async () => {
    const r = must(await sb.from("doc_jobs").select("status, attempts, output_path, output_meta, error").eq("id", id).single(), kind) as JobRow;
    return ["done", "failed"].includes(r.status) && r;
  });
}

async function download(sb: SupabaseClient, bucket: string, path: string, name: string): Promise<string> {
  const blob = must(await sb.storage.from(bucket).download(path), `download ${name}`);
  const file = join(keep ?? tmp, name);
  writeFileSync(file, Buffer.from(await blob.arrayBuffer()));
  return file;
}
const tool = (cmd: string, ...args: string[]) => execFileSync(cmd, args, { maxBuffer: 1 << 27 }).toString();

async function main() {
  const [admin, drafter, approver] = [await signIn("admin"), await signIn("drafter1"), await signIn("approver")];
  const me = must(await admin.auth.getUser(), "user").user!.id;
  const drafterId = must(await drafter.auth.getUser(), "user").user!.id;
  const org = must(await admin.from("profiles").select("org_id").eq("id", me).single(), "office").org_id as string;
  const court = must(await admin.from("courts").select("id").limit(1).single(), "court").id as string;
  const caseNo = `CHECK-${run}`;
  const c = must(
    await admin.from("cases").insert({ org_id: org, case_no_internal: caseNo, court_id: court, assigned_drafter: drafterId }).select("id").single(),
    "open a case",
  );
  const caseId = c.id as string;
  must(
    await admin
      .from("parties")
      .insert([
        { org_id: org, case_id: caseId, name: "Rohit Demo Joshi", role: "borrower", address: "Flat 7, Sample Heights, Pune", position: 1 },
        { org_id: org, case_id: caseId, name: "Swati Test Joshi", role: "guarantor", address: "Flat 7, Sample Heights, Pune", position: 2 },
      ])
      .select("id"),
    "parties",
  );
  const advance = async (sb: SupabaseClient, status: string) => sb.from("cases").update({ status }).eq("id", caseId).select("id");
  // Notice and mediation are not what is checked here; take the case to drafting by the lifecycle.
  for (const s of ["docs_uploaded", "extraction_review", "notice_generated", "notice_sent", "drafting"]) {
    const r = await advance(admin, s);
    if (r.error || !r.data?.length) throw new Error(`FAILED: case to ${s}: ${r.error?.message ?? "refused"}`);
  }

  say("\n1. Drafts and PDF/A");
  const papers: [string, string][] = [
    ["plaint", "01-plaint-summary-suit-synthetic.docx"],
    ["vakalatnama", "04-vakalatnama-synthetic.docx"],
    ["list_of_documents", "02-list-of-documents-synthetic.docx"],
    ["address_memo", "05-address-memo-synthetic.docx"],
    ["affidavit", "03-affidavit-synthetic.docx"],
  ];
  const versions: Record<string, string> = {};
  for (const [kind, file] of papers) {
    const d = must(await drafter.from("drafts").insert({ org_id: org, case_id: caseId, doc_kind: kind, language: "en" }).select("id").single(), kind);
    const path = `${org}/${caseId}/drafts/${kind}-en-v1-${run}.docx`;
    must(await drafter.storage.from("case-files").upload(path, readFileSync(join(DOCS, "samples/suit-set", file)), { contentType: DOCX }), `upload ${kind}`);
    versions[kind] = must(await drafter.from("draft_versions").insert({ org_id: org, draft_id: d.id, version: 1, docx_path: path }).select("id").single(), `version ${kind}`).id;
    must(await drafter.from("drafts").update({ current_version: 1, status: "draft" }).eq("id", d.id).select("id").single(), `current ${kind}`);
    must(await drafter.from("drafts").update({ status: "in_approval" }).eq("id", d.id).select("id").single(), `submit ${kind}`);
    if (kind === "plaint") must(await advance(drafter, "in_approval"), "case in approval");
    must(await approver.from("approvals").insert({ org_id: org, draft_id: d.id, decision: "approved" }).select("id").single(), `approve ${kind}`);
  }
  const pdf = await job(drafter, org, caseId, "draft_pdf", { draft_version_id: versions.plaint });
  check(pdf.status === "done", `plaint converted (${pdf.output_meta.pages} pages)${pdf.error ? `: ${pdf.error}` : ""}`);
  const plaint = await download(drafter, "case-files", pdf.output_path, "plaint.pdf");
  check(/pdfaid:part(?:>|=["'])2/.test(tool("pdfinfo", "-meta", plaint)), "it is PDF/A-2");
  const again = await job(drafter, org, caseId, "draft_pdf", { draft_version_id: versions.plaint });
  check(again.status === "done", "the same paper can be converted again");

  say("\n2. E-filing bundle");
  const scans: Record<string, string> = {};
  const addScan = async (name: string, body: Buffer, pages: number) => {
    const path = `${org}/${caseId}/scans/${run}-${name}`;
    must(await drafter.storage.from("case-files").upload(path, body, { contentType: "application/pdf" }), `upload ${name}`);
    const sha256 = createHash("sha256").update(body).digest("hex");
    scans[name] = must(
      await drafter.from("documents").insert({ org_id: org, case_id: caseId, storage_path: path, sha256, page_count: pages, doc_type: "scan" }).select("id").single(),
      `record ${name}`,
    ).id;
  };
  const demoA = join(DOCS, "demo-kit/DEMO-CASE-A-bank-scans.pdf");
  const demoB = join(DOCS, "demo-kit/DEMO-CASE-B-bank-scans.pdf");
  const part = (src: string, pages: string, out: string) => (tool("qpdf", "--empty", "--pages", src, pages, "--", join(tmp, out)), readFileSync(join(tmp, out)));
  await addScan("agreement.pdf", part(demoA, "1-3", "a.pdf"), 3);
  await addScan("statement.pdf", part(demoA, "4-6", "b.pdf"), 3);
  tool("qpdf", "--encrypt", "secret", "owner", "256", "--", join(tmp, "a.pdf"), join(tmp, "locked.pdf"));
  await addScan("locked.pdf", readFileSync(join(tmp, "locked.pdf")), 3);

  const refused = await job(drafter, org, caseId, "efiling_bundle", { annexures: [{ document_id: scans["locked.pdf"], title: "Locked" }] });
  check(refused.status === "failed" && refused.attempts === 1, `a locked annexure is refused at once: “${refused.error}”`);

  const early = await advance(admin, "notary_stamp");
  must(early, "notary / stamp recorded");
  const tooEarly = await advance(admin, "efiling_ready");
  check(tooEarly.error?.code === "23514", "“ready for e-filing” is refused while there is no bundle");

  const t0 = Date.now();
  const bundle = await job(drafter, org, caseId, "efiling_bundle", {
    annexures: [
      { document_id: scans["agreement.pdf"], title: "Sanction letter and loan agreement" },
      { document_id: scans["statement.pdf"], title: "Statement of account" },
    ],
    include_index: true,
  });
  check(bundle.status === "done", `bundle built in ${Math.round((Date.now() - t0) / 1000)} s${bundle.error ? `: ${bundle.error}` : ""}`);
  const file = await download(drafter, "case-files", bundle.output_path, "bundle.pdf");
  const entries = bundle.output_meta.entries as { title: string; from: number; to: number; mark?: string }[];
  check(
    entries.map((e) => e.title).join(" | ") ===
      "Index | Plaint | Vakalatnama | List of documents | Sanction letter and loan agreement | Statement of account | Address memo | Affidavit in support of plaint",
    "papers are in the office's filing order",
  );
  check(Number(tool("qpdf", "--show-npages", file)) === entries.at(-1)!.to, `page numbers run through to ${entries.at(-1)!.to}`);
  check(JSON.parse(tool("qpdf", "--json", "--json-key=outlines", file)).outlines.length === entries.length, "one bookmark per paper");
  for (const e of entries.filter((x) => x.mark)) {
    const text = tool("pdftotext", "-f", String(e.from), "-l", String(e.from), file, "-");
    check(text.includes(`Ann-${e.mark}`) && text.includes(`(${e.from})`), `annexure ${e.mark} is stamped and numbered on page ${e.from}`);
    check(text.length > 200, `annexure ${e.mark} is searchable`);
  }

  say("\n3. Filing record");
  must(await advance(admin, "efiling_ready"), "ready for e-filing");
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const filed = await admin.rpc("record_filing", { p_case_id: caseId, p_efiling_no: `AMH${run}`, p_filed_on: today, p_fee_paise: 1_043_000, p_txn_id: "DEMO-GRN" });
  check(!filed.error, `e-filing number, date and court fee recorded${filed.error ? `: ${filed.error.message}` : ""}`);
  const cnr = `MHPU01${String(Date.now()).slice(-6)}2027`;
  const reg = must(await admin.from("cases").update({ cnr_no: cnr, filing_no: "SCS/1/2027" }).eq("id", caseId).select("status, cnr_no").single(), "CNR");
  check(reg.status === "filed" && reg.cnr_no === cnr, `case is filed, CNR ${cnr}`);

  say("\n4a. Bulk upload");
  tool("qpdf", "--empty", "--pages", demoA, demoB, "--", join(tmp, "bulk.pdf"));
  const bulk = readFileSync(join(tmp, "bulk.pdf"));
  const batch = randomUUID();
  const at = `${org}/${batch}/scan.pdf`;
  must(await admin.storage.from("case-batches").upload(at, bulk, { contentType: "application/pdf" }), "upload the big scan");
  must(await admin.from("batches").insert({ id: batch, org_id: org, storage_path: at, sha256: createHash("sha256").update(bulk).digest("hex") }).select("id").single(), "record it");
  const state = (want: string) => async () => {
    const b = must(await admin.from("batches").select("status, error, page_count").eq("id", batch).single(), "batch");
    if (b.status === "failed") throw new Error(`FAILED: batch: ${b.error}`);
    return b.status === want && b;
  };
  await until("splitting", state("review"));
  const pages = must(await admin.from("batch_pages").select("page_no, class, group_no, account_last4, borrower_hint").eq("batch_id", batch).order("page_no"), "pages");
  for (const p of pages) say(`      page ${p.page_no}: case ${p.group_no}, ${p.class}, account …${p.account_last4 ?? "-"}, ${p.borrower_hint ?? "-"}`);
  check(pages.map((p) => p.group_no).join("") === "11111122222", "11 pages are split into the right two cases");
  const groups = [1, 2].map((g) => ({ pages: pages.filter((p) => p.group_no === g).map((p) => p.page_no), case_id: null, case_no: `CHECK-${run}-${g}` }));
  const ok = await admin.rpc("confirm_batch", { p_batch: batch, p_plan: groups });
  check(!ok.error, `the office confirms the split${ok.error ? `: ${ok.error.message}` : ""}`);
  await until("applying", state("applied"));
  const made = must(await admin.from("cases").select("case_no_internal, documents(page_count)").like("case_no_internal", `CHECK-${run}-%`).order("case_no_internal"), "new cases");
  check(made.map((m) => (m.documents as { page_count: number }[])[0]?.page_count).join() === "6,5", "two new cases, each with its own scan (6 and 5 pages)");

  say("\n4b. Case ZIP");
  const notAdmin = await drafter.from("doc_jobs").insert({ org_id: org, case_id: caseId, kind: "case_export", payload: {} });
  check(notAdmin.error, "only an admin can export");
  const zip = await job(admin, org, caseId, "case_export", {});
  check(zip.status === "done", `ZIP made${zip.error ? `: ${zip.error}` : ""}`);
  const names = unzipSync(new Uint8Array(readFileSync(await download(admin, "case-exports", zip.output_path, "case.zip"))));
  const data = JSON.parse(strFromU8(names["case.json"]!));
  check(data.caseNo === caseNo && data.filings[0].efiling_no === `AMH${run}`, "case.json holds the case and its filing");
  check(Object.keys(names).some((n) => n.startsWith("files/filing/")) && Object.keys(names).filter((n) => n.startsWith("files/scans/")).length === 3, `${Object.keys(names).length} files inside: scans, drafts, PDF and the bundle`);
  check(!/_enc"/.test(strFromU8(names["case.json"]!)), "no encrypted columns leave in it");

  say("\nAll parts work end to end.");
}

main()
  .catch((e) => {
    console.error((e as Error).message);
    process.exitCode = 1;
  })
  .finally(() => rmSync(tmp, { recursive: true, force: true }));
