import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import JSZip from "jszip";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { pgSupabase, runSql, type Files } from "./pg-supabase";

/**
 * Whole flows, server code against the real database rules (see pg-supabase.ts):
 * a case opened from the bank's file, and a GST invoice from prices to paid and cancelled.
 * Needs FLOW_DB_URL: run with `bash scripts/test-flows.sh`. Synthetic data only.
 */
const URL_ = process.env.FLOW_DB_URL ?? "";

const ORG = "11111111-1111-4111-8111-111111111111";
const HOME = "99999999-9999-4999-8999-999999999999";
const ADMIN = "00000000-0000-4000-8000-00000000000a";
const ADMIN2 = "00000000-0000-4000-8000-00000000000b";
const DRAFTER = "00000000-0000-4000-8000-0000000000d1";
const APPROVER = "00000000-0000-4000-8000-0000000000a1";
const SUPER = "00000000-0000-4000-8000-0000000000e9";
const BRANCH = "b0000000-0000-4000-8000-000000000001";
const COURT = "c0000000-0000-4000-8000-000000000001";

const session = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => session.client }));

const files: Files = new Map();
const broken: { upload?: boolean } = {};
const signIn = (id: string) => (session.client = pgSupabase(URL_, id, files, broken));
const sql = <T,>(q: string): T => {
  const r = runSql(URL_, q);
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
};

// ---- the reader (Sarvam) as a local server: the real SDK talks to it
type Reading = { status?: string; result?: Record<string, unknown>; sure?: number; pages?: [number, number]; busy?: number };
let reading: Reading = {};
let sarvam: Server;

const LOAN_FILE = {
  borrower_name: "Ramesh Demo Patil",
  borrower_address: "Flat 0, Sample Heights, Demo Road, Pune 411000",
  guarantor_name: "Kiran Test Pawar; Meena Test Joshi",
  guarantor_address: "Sample Lane, Pune 411000; Example Peth, Nashik 422000",
  bank_name: "State Bank of India",
  branch_name: "Demo Branch, Pune",
  ifsc: "SBIN0DEMO01",
  loan_account_number: "DEMO 0000 4002",
  facility_type: "Term Loan",
  sanction_date: "15/06/2023",
  sanction_amount: "Rs. 4,75,000.00",
  interest_rate: "10.50% p.a.",
  npa_date: "31st March 2025",
  outstanding_amount: "Rs. 5,62,310.00",
  outstanding_as_on: "20/10/2026",
  loan_purpose: "Purchase of shop equipment",
  tenure_months: "60 monthly instalments",
  executed_documents: ["Loan Agreement | 20/06/2023", "Deed of Guarantee | 20/06/2023"],
};

beforeAll(async () => {
  if (!URL_) return;
  if (!/^postgres:\/\/[^/]*@(localhost|127\.0\.0\.1)(:\d+)?\//.test(URL_)) throw new Error("flow tests run only on a local database");
  sql(`with o as (insert into public.organizations (id, name) values ('${ORG}', 'Demo Advocates'), ('${HOME}', 'Promenix Demo')) select null`);
  const people = [ADMIN, ADMIN2, DRAFTER, APPROVER, SUPER];
  sql(`with u as (insert into auth.users (id, email) values ${people.map((p, i) => `('${p}', 'user${i}@example.test')`).join(",")}) select null`);
  sql(`with p as (insert into public.profiles (id, org_id, full_name) values ${people.map((p, i) => `('${p}', '${p === SUPER ? HOME : ORG}', 'Demo Person ${i}')`).join(",")}) select null`);
  sql(`with r as (insert into public.user_roles (user_id, org_id, role) values ('${ADMIN}','${ORG}','admin'),('${ADMIN2}','${ORG}','admin'),
       ('${DRAFTER}','${ORG}','drafter'),('${APPROVER}','${ORG}','approver'),('${SUPER}','${HOME}','admin')) select null`);
  sql(`with s as (insert into public.platform_admins (user_id) values ('${SUPER}')) select null`);
  sql(`with b as (insert into public.banks (id, org_id, name, short_code) values ('a0000000-0000-4000-8000-000000000001', '${ORG}', 'State Bank of India', 'SBI')) select null`);
  sql(`with b as (insert into public.bank_branches (id, org_id, bank_id, branch_name, ifsc) values ('${BRANCH}', '${ORG}', 'a0000000-0000-4000-8000-000000000001', 'Demo Branch Pune', 'SBIN0DEMO01')) select null`);
  sql(`with c as (insert into public.courts (id, org_id, name, district, state, court_type) values ('${COURT}', '${ORG}', 'Civil Judge Senior Division, Pune', 'Pune', 'MH', (enum_range(null::public.court_type))[1])) select null`);

  sarvam = createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      res.setHeader("content-type", "application/json");
      const send = (body: unknown, code = 200) => ((res.statusCode = code), res.end(JSON.stringify(body)));
      if (req.method === "POST") return send({ job_id: "flow-job", status: "Running", run_id: "r1" });
      // The SDK itself asks a busy server again twice; a longer outage reaches our code.
      if (reading.busy) return (reading.busy -= 1), send({ detail: "busy" }, 503);
      const status = reading.status ?? "completed";
      const [ok, total] = reading.pages ?? [3, 3];
      if (req.url!.includes("/status")) {
        return send({ job_id: "flow-job", status, pipeline: "extract", usage: { pages_total: total, pages_succeeded: ok }, created_at: "2027-01-01T00:00:00Z", updated_at: "2027-01-01T00:00:10Z" });
      }
      const result = reading.result ?? LOAN_FILE;
      const annotations = Object.fromEntries(Object.entries(result).map(([k, v]) => [k, Array.isArray(v) ? v.map(() => ({ confidence: 0.95 })) : { confidence: reading.sure ?? 0.95 }]));
      send({ job_id: "flow-job", type: "extract", status, usage: {}, result, annotations, version: 1 });
    });
  });
  await new Promise<void>((done) => sarvam.listen(0, "127.0.0.1", done));
  vi.stubEnv("SARVAM_API_KEY", "test-dummy");
  vi.stubEnv("SARVAM_BASE_URL", `http://127.0.0.1:${(sarvam.address() as AddressInfo).port}`);
  vi.stubEnv("FIELD_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
});
afterAll(() => {
  sarvam?.close();
  vi.unstubAllEnvs();
});
beforeEach(() => {
  reading = {};
  broken.upload = false;
  files.clear();
});

describe.skipIf(!URL_)("a case from the bank's file", () => {
  const load = async () => ({
    ...(await import("@/app/dashboard/cases/new/intake-actions")),
    ...(await import("@/app/dashboard/cases/[id]/extract-actions")),
    ...(await import("@/lib/upload-name")),
  });
  let n = 0;

  /** Upload → read, as the page does it. */
  async function read(who = ADMIN) {
    signIn(who);
    const a = await load();
    const path = `${ORG}/${who}/${a.uploadName("application/pdf")}`;
    files.set(`case-intake/${path}`, new Blob(["%PDF-1.4 synthetic"], { type: "application/pdf" }));
    const started = await a.startIntake(path);
    if (!started.ok) throw new Error(started.error);
    return { a, intakeId: started.intakeId, path };
  }
  async function readFields(who = ADMIN) {
    const { a, intakeId, path } = await read(who);
    const r = await a.readIntake(intakeId);
    if (!r.ok || !r.done) throw new Error("not read");
    return { a, intakeId, path, r };
  }
  const header = () => ({ caseNo: `FLOW-${++n}`, branchId: BRANCH, courtId: COURT, drafterId: DRAFTER, approverId: APPROVER, urgent: false });
  type Shown = { key: string; value: string; checked: boolean };
  const tickAll = (fields: Shown[]) => fields.map((f) => ({ key: f.key, value: f.value, checked: !!f.value }));
  const caseRow = (id: string) =>
    sql<{
      status: string; claim: number; commercial: boolean; suit: string;
      parties: { role: string; name: string; address: string | null }[];
      loan: Record<string, unknown> | null; docs: number; fields: number; verified: number;
    }>(`select json_build_object('status', c.status, 'claim', c.claim_amount_paise, 'commercial', c.is_commercial, 'suit', c.suit_type,
      'parties', (select json_agg(json_build_object('role', role, 'name', name, 'address', address) order by position) from public.parties where case_id = c.id),
      'loan', (select to_json(l) from public.loans l where case_id = c.id),
      'docs', (select count(*) from public.documents where case_id = c.id),
      'fields', (select count(*) from public.extracted_fields where case_id = c.id),
      'verified', (select count(*) from public.extracted_fields where case_id = c.id and verified_at is not null))
      from public.cases c where c.id = '${id}'`);

  it("opens with its parties, loan, claim and document, and the upload is gone", async () => {
    const { a, intakeId, path, r } = await readFields();
    expect(r.pages).toBe(3);
    const done = await a.openCaseFromIntake({ intakeId, header: header(), fields: tickAll(r.fields) });
    expect(done).toMatchObject({ ok: true, message: "Case opened. Every value was checked." });
    const c = caseRow((done as { caseId: string }).caseId);
    expect(c.status).toBe("extraction_review");
    expect(c.claim).toBe(56231000);
    expect(c.suit).toBeTruthy();
    expect(c.parties).toEqual([
      { role: "borrower", name: "Ramesh Demo Patil", address: "Flat 0, Sample Heights, Demo Road, Pune 411000" },
      { role: "guarantor", name: "Kiran Test Pawar", address: "Sample Lane, Pune 411000" },
      { role: "guarantor", name: "Meena Test Joshi", address: "Example Peth, Nashik 422000" },
    ]);
    expect(c.loan).toMatchObject({
      account_last4: "4002", facility_type: "Term Loan", sanction_date: "2023-06-15", sanction_amount_paise: 47500000, roi_bps: 1050,
      npa_date: "2025-03-31", outstanding_paise: 56231000, interest_upto_date: "2026-10-20", tenure_months: 60, purpose: "Purchase of shop equipment",
    });
    expect((c.loan!.executed_docs as unknown[]).length).toBe(2);
    expect(JSON.stringify(c.loan)).not.toContain("DEMO00004002"); // only encrypted
    expect(c).toMatchObject({ docs: 1, fields: 18, verified: 18 });
    expect(files.has(`case-intake/${path}`)).toBe(false);
    expect([...files.keys()].filter((k) => k.startsWith("case-files/"))).toHaveLength(1);
    expect(sql(`select to_json(status) from public.case_intakes where id = '${intakeId}'`)).toBe("used");
    expect(sql(`select to_json(sum(qty)) from public.usage_events where meta ->> 'intake' = '${intakeId}'`)).toBe(3);

    // The same file cannot open a second case.
    expect(await a.openCaseFromIntake({ intakeId, header: header(), fields: tickAll(r.fields) })).toMatchObject({ ok: false });
  });

  it("opens with what there is when most values were not read", async () => {
    reading = { result: { borrower_name: "Sita Demo Kale", outstanding_amount: "" } };
    const { a, intakeId, r } = await readFields();
    const done = await a.openCaseFromIntake({ intakeId, header: header(), fields: tickAll(r.fields) });
    expect(done.ok).toBe(true);
    const c = caseRow((done as { caseId: string }).caseId);
    expect(c.parties).toEqual([{ role: "borrower", name: "Sita Demo Kale", address: null }]);
    expect(c).toMatchObject({ claim: null, loan: null, docs: 1 });
  });

  it("stops a ticked value that is wrong, and leaves an unticked one for the drafter", async () => {
    reading = { result: { ...LOAN_FILE, outstanding_amount: "Rs. 0", npa_date: "31/02/2025", tenure_months: "about five years", loan_purpose: "x".repeat(250) } };
    const { a, intakeId, r } = await readFields();
    const h = header();
    const refused = await a.openCaseFromIntake({ intakeId, header: h, fields: tickAll(r.fields) });
    expect(refused.ok).toBe(false);
    expect(Object.keys((refused as { fieldErrors: object }).fieldErrors).sort()).toEqual(["loan_purpose", "npa_date", "outstanding_amount", "tenure_months"]);
    expect(sql(`select to_json(count(*)) from public.cases where case_no_internal = '${h.caseNo}'`)).toBe(0);

    const wrong = ["loan_purpose", "npa_date", "outstanding_amount", "tenure_months"];
    const done = await a.openCaseFromIntake({ intakeId, header: h, fields: tickAll(r.fields).map((f) => (wrong.includes(f.key) ? { ...f, checked: false } : f)) });
    expect(done).toMatchObject({ ok: true, message: "Case opened. 4 value(s) left for the drafter to verify on the case page." });
    const c = caseRow((done as { caseId: string }).caseId);
    expect(c).toMatchObject({ claim: null, fields: 18, verified: 14 });
    expect(c.loan).toMatchObject({ npa_date: null, outstanding_paise: null, sanction_amount_paise: 47500000 });
  });

  it("needs the borrower's name ticked", async () => {
    const { a, intakeId, r } = await readFields();
    const res = await a.openCaseFromIntake({ intakeId, header: header(), fields: r.fields.map((f) => ({ key: f.key, value: f.value, checked: false })) });
    expect(res).toMatchObject({ ok: false, fieldErrors: { borrower_name: expect.stringContaining("tick it") } });
  });

  it("lets the admin type the values when the file could not be read, and keeps the file", async () => {
    reading = { status: "failed" };
    const { a, intakeId, r } = await readFields();
    expect(r.failed).toBe("The AI could not read this file.");
    const typed = { borrower_name: "Typed Demo Name", outstanding_amount: "2,50,000" } as Record<string, string>;
    const done = await a.openCaseFromIntake({ intakeId, header: header(), fields: r.fields.map((f) => ({ key: f.key, value: typed[f.key] ?? "", checked: !!typed[f.key] })) });
    expect(done.ok).toBe(true);
    expect(caseRow((done as { caseId: string }).caseId)).toMatchObject({ claim: 25000000, docs: 1 });
  });

  it("says so when nothing was found or only some pages were read", async () => {
    reading = { result: {} };
    expect((await readFields()).r.failed).toBe("The AI found no loan details in this file.");
    reading = { status: "partially_completed", pages: [2, 3] };
    const { r } = await readFields();
    expect(r.warning).toMatch(/^Some pages could not be read/);
    expect(r.pages).toBe(2);
  });

  it("keeps the upload when the reader is busy, and reads it on a later try", async () => {
    const { a, intakeId, path } = await read();
    reading = { busy: 3 };
    expect(await a.readIntake(intakeId)).toMatchObject({ ok: false, retry: true });
    expect(files.has(`case-intake/${path}`)).toBe(true);
    expect(await a.readIntake(intakeId)).toMatchObject({ ok: true, done: true });
  }, 30_000);

  it("keeps every checked value when the file cannot be moved into the case", async () => {
    const { a, intakeId, r } = await readFields();
    broken.upload = true;
    const done = await a.openCaseFromIntake({ intakeId, header: header(), fields: tickAll(r.fields) });
    expect(done).toMatchObject({ ok: false, problems: [expect.stringContaining("upload the file on the case page")] });
    expect(caseRow((done as { caseId: string }).caseId)).toMatchObject({ claim: 56231000, docs: 0, verified: 18 });
    broken.upload = false;
    // Still one case per file.
    expect(await a.openCaseFromIntake({ intakeId, header: header(), fields: tickAll(r.fields) })).toMatchObject({ ok: false });
  });

  it("opens one case when the button is pressed twice", async () => {
    const { a, intakeId, r } = await readFields();
    const h = [header(), header()];
    const both = await Promise.all(h.map((x) => a.openCaseFromIntake({ intakeId, header: x, fields: tickAll(r.fields) })));
    expect(both.filter((x) => x.ok)).toHaveLength(1);
    expect(sql(`select to_json(count(*)) from public.cases where case_no_internal in ('${h[0]!.caseNo}', '${h[1]!.caseNo}')`)).toBe(1);
  });

  it("gives the file back when the case number is taken, so another number works", async () => {
    const { a, intakeId, r } = await readFields();
    const taken = { ...header(), caseNo: "FLOW-1" };
    expect(await a.openCaseFromIntake({ intakeId, header: taken, fields: tickAll(r.fields) })).toMatchObject({ ok: false, error: "Case number FLOW-1 already exists." });
    expect((await a.openCaseFromIntake({ intakeId, header: header(), fields: tickAll(r.fields) })).ok).toBe(true);
  });

  it("is for admins, each with their own uploads", async () => {
    const { a, intakeId } = await read();
    signIn(ADMIN2);
    expect(await a.readIntake(intakeId)).toMatchObject({ ok: false });
    signIn(DRAFTER);
    expect(await a.readIntake(intakeId)).toMatchObject({ ok: false, error: "Only an admin can open cases." });
  });

  it("corrects a misread guarantor on the case page without adding another one", async () => {
    reading = { result: { ...LOAN_FILE, guarantor_name: "Kiran Test Pawer", guarantor_address: "" } };
    const { a, intakeId, r } = await readFields();
    const done = await a.openCaseFromIntake({ intakeId, header: header(), fields: tickAll(r.fields) });
    const caseId = (done as { caseId: string }).caseId;
    signIn(DRAFTER);
    expect(await a.verifyField({ caseId, fieldKey: "guarantor_name", value: "Kiran Test Pawar; Meena Test Joshi" })).toMatchObject({ ok: true });
    expect(await a.applyVerifiedFields(caseId)).toMatchObject({ ok: true });
    expect(caseRow(caseId).parties.map((p) => p.name)).toEqual(["Ramesh Demo Patil", "Kiran Test Pawar", "Meena Test Joshi"]);
  });
});

describe.skipIf(!URL_)("a GST invoice", () => {
  const GSTIN = "27AAPFU0939F1ZV"; // the synthetic one of the unit tests
  const line = { description: "Yearly scheme fee", qty: "1", rate: "60,000" };
  const invoice = { kind: "manual" as const, orgId: ORG, periodStart: "2026-04-01", periodEnd: "2027-03-31", lines: [line] };
  const plan = { orgId: ORG, effectiveFrom: "2026-01-01", slabs: [{ upTo: "", rate: "0" }], minimum: "5000", gstin: "", state: "27", sac: "", address: "" };
  const load = async (gstin?: string) => {
    vi.resetModules(); // the supplier's details are read when the module loads
    vi.stubEnv("BILLING_SUPPLIER_GSTIN", gstin ?? "");
    vi.stubEnv("BILLING_SUPPLIER_ADDRESS", gstin ? "Synthetic address, Pune" : "");
    return {
      ...(await import("@/app/dashboard/platform/billing-actions")),
      platform: (await import("@/app/dashboard/platform/invoices/[id]/route")).GET,
      office: (await import("@/app/dashboard/billing/invoices/[id]/route")).GET,
    };
  };
  const rows = () =>
    sql<{ id: string; invoice_no: string; status: string; total_paise: number; payment_ref: string | null; sac_code: string; supplier_gstin: string; recipient_address: string }[] | null>(
      "select json_agg(i order by invoice_no) from public.invoices i",
    ) ?? [];
  const refused = { ok: false, error: "This invoice cannot be issued yet: its GST details are not complete." };

  it("is not issued until the GSTIN, the SAC and the address are there; then paid, cancelled, issued again", async () => {
    signIn(SUPER);
    let a = await load();
    expect(await a.saveBillingPlan(plan)).toMatchObject({ ok: true });
    const draft = await a.previewInvoice(invoice);
    expect(draft).toMatchObject({ ok: true, draft: { totalPaise: 7080000, gaps: ["supplier_gstin", "supplier_address", "sac", "recipient_address"] } });
    expect(await a.issueInvoice(invoice)).toEqual(refused);

    // The GSTIN alone is not enough; a mistyped one is caught.
    a = await load("27AAPFU0939F1ZX");
    expect(await a.saveBillingPlan({ ...plan, sac: "998213", address: "Demo Road, Pune" })).toMatchObject({ ok: true });
    expect(await a.previewInvoice(invoice)).toMatchObject({ draft: { gaps: ["supplier_gstin_invalid"] } });
    expect(await a.issueInvoice(invoice)).toEqual(refused);
    expect(rows()).toEqual([]);

    a = await load(GSTIN);
    expect(await a.issueInvoice(invoice)).toMatchObject({ ok: true, message: expect.stringMatching(/^Invoice PS\/\d{4}-\d{2}\/0001 issued\.$/) });
    expect(await a.issueInvoice(invoice)).toMatchObject({ ok: false, error: expect.stringContaining("already has an invoice") });
    const [first] = rows();
    expect(first).toMatchObject({ status: "issued", total_paise: 7080000, sac_code: "998213", supplier_gstin: GSTIN, recipient_address: "Demo Road, Pune" });

    // The plan changes later; both copies still say what was issued.
    await a.saveBillingPlan({ ...plan, sac: "997331", address: "Another Road, Nagpur" });
    const params = { params: Promise.resolve({ id: first!.id }) };
    const text = async (res: Response) => {
      expect(res.status).toBe(200);
      const xml = await (await JSZip.loadAsync(await res.arrayBuffer())).file("word/document.xml")!.async("string");
      return xml.replace(/<[^>]+>/g, " ");
    };
    const copy = await text(await a.platform(new Request("http://localhost"), params));
    for (const s of [first!.invoice_no, GSTIN, "998213", "Demo Road, Pune", "₹70,800.00"]) expect(copy).toContain(s);
    expect(copy).not.toContain("997331");
    signIn(ADMIN);
    expect(await text(await a.office(new Request("http://localhost"), params))).toBe(copy);
    signIn(SUPER);

    expect(await a.setInvoiceStatus({ id: first!.id, status: "paid", paymentRef: "" })).toMatchObject({ ok: false });
    expect(await a.setInvoiceStatus({ id: first!.id, status: "paid", paymentRef: "UTR-TEST-001" })).toMatchObject({ ok: true });
    expect(rows()[0]).toMatchObject({ status: "paid", payment_ref: "UTR-TEST-001" });
    expect(await a.setInvoiceStatus({ id: first!.id, status: "cancelled" })).toMatchObject({ ok: true });
    expect(await a.setInvoiceStatus({ id: first!.id, status: "paid", paymentRef: "UTR-TEST-002" })).toMatchObject({ ok: false });
    expect(await a.issueInvoice(invoice)).toMatchObject({ ok: true, message: expect.stringContaining("/0002 issued") });
    expect(rows().map((r) => [r.status, r.sac_code])).toEqual([["cancelled", "998213"], ["issued", "997331"]]);
  });

  it("cannot be issued or changed by an office's own admin", async () => {
    signIn(ADMIN);
    const a = await load(GSTIN);
    expect((await a.issueInvoice(invoice)).ok).toBe(false);
    expect((await a.setInvoiceStatus({ id: rows()[1]!.id, status: "cancelled" })).ok).toBe(false);
  });
});
