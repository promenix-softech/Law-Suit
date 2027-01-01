import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { FIELDS } from "./extract/fields";
import { messageTranslator, translator } from "./i18n";
import { MR_CASE } from "./i18n-case";
import { MR_MESSAGES } from "./i18n-messages";
import { MR_SCREENS } from "./i18n-screens";
import { docLabel, fmtDate } from "./ui";

const SRC = join(__dirname, "..");
const files = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f) && !/lib[\\/]i18n/.test(f))
  .map((f) => join(SRC, f));
const parse = (f: string) => ts.createSourceFile(f, readFileSync(f, "utf8"), ts.ScriptTarget.Latest, true, f.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);

const mr = translator("mr");
const message = messageTranslator("mr");
const devanagari = /[ऀ-ॿ]/;

/** Kept in English on purpose: the same word is used in Marathi offices, or it is a code, a name or the super admin's own term. */
const SAME_IN_MARATHI = new Set(["Suit packs", "{n} suit packs", "Super admin", "Offices", "Office admin", "Scheme", "SAC code", "State code (place of supply)", "DRT", "KYC", "Hash", "Invoice", "Invoices", "GSTIN", "IFSC", "PAN", "CNR", "UTR / cheque no.", "Payment reference (UTR / cheque no.)", "Switch to English"]);

/** Visits literals: `"text"`, and both sides of `cond ? "a" : "b"`. */
function literals(n: ts.Node | undefined, out: string[] = []): string[] {
  if (!n) return out;
  if (ts.isStringLiteralLike(n)) out.push(n.text);
  else if (ts.isConditionalExpression(n)) {
    literals(n.whenTrue, out);
    literals(n.whenFalse, out);
  } else if (ts.isParenthesizedExpression(n) || ts.isAsExpression(n)) literals(n.expression, out);
  return out;
}

function collect(pick: (n: ts.Node) => ts.Node | undefined, only: string[]): { file: string; text: string }[] {
  return only.flatMap((f) => {
    const found: { file: string; text: string }[] = [];
    const visit = (n: ts.Node) => {
      for (const text of literals(pick(n))) found.push({ file: relative(SRC, f), text });
      ts.forEachChild(n, visit);
    };
    visit(parse(f));
    return found;
  });
}

describe("Marathi UI", () => {
  it("has Marathi for every text the screens pass to t()", () => {
    const keys = collect((n) => (ts.isCallExpression(n) && /^(t|tr)$/.test(n.expression.getText()) ? n.arguments[0] : undefined), files);
    expect(keys.length).toBeGreaterThan(500);
    expect(keys.filter((k) => /[a-z]/i.test(k.text) && !devanagari.test(mr(k.text)) && !SAME_IN_MARATHI.has(k.text))).toEqual([]);
  });

  it("has Marathi for every fixed message a server action returns", () => {
    const actions = files.filter((f) => /actions\.ts$/.test(f));
    const messages = collect((n) => (ts.isPropertyAssignment(n) && /^(error|message)$/.test(n.name.getText()) ? n.initializer : undefined), actions);
    expect(messages.length).toBeGreaterThan(200);
    expect(messages.filter((m) => !devanagari.test(message(m.text)))).toEqual([]);
  });

  it("has Marathi for every message the document worker stores", () => {
    const dir = join(SRC, "../../worker/src");
    const source = readdirSync(dir).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts")).map((f) => readFileSync(join(dir, f), "utf8")).join("\n");
    // Template messages are tried with a sample in place of each ${…}.
    const sample = (s: string) => s.replace(/\$\{name\}/g, "Annexure A").replace(/\$\{[^}]*\}/g, "7");
    const stored = [...source.matchAll(/new JobError\(\s*(?:"([^"]+)"|`([^`]+)`)/g)].map((m) => m[1] ?? sample(m[2]!));
    expect(stored.length).toBeGreaterThan(20);
    expect(stored.filter((m) => !devanagari.test(message(m)))).toEqual([]);
  });

  it("has Marathi for every field read from a loan file", () => {
    expect(FIELDS.map((f) => f.label).filter((l) => !devanagari.test(mr(l)) && !SAME_IN_MARATHI.has(l))).toEqual([]);
  });

  it("has Marathi for the intake's warnings and left-over steps, and for what an invoice lacks", () => {
    const from = (f: string, re: RegExp) => [...readFileSync(join(SRC, f), "utf8").matchAll(re)].map((m) => m[1]!);
    const texts = [
      ...from("lib/extract/intake.ts", /warn\([^"]*"[a-z_]+", "([^"]+)"\)|warn\(key, "([^"]+)"\)/g).filter(Boolean),
      ...from("app/dashboard/cases/new/intake-actions.ts", /(?:problems\.push\(|warning = |failed: )"([^"]+)"/g),
      ...from("app/dashboard/platform/invoice-controls.tsx", /^ {2}(?:supplier_\w+|sac|recipient_address): "([^"]+)"/gm),
    ];
    expect(texts.length).toBeGreaterThan(15);
    expect(texts.filter((x) => !devanagari.test(message(x)))).toEqual([]);
    expect(message("Outstanding: the amount is zero.")).toContain("रक्कम शून्य");
  });

  it("gives one word for one key across the dictionary files", () => {
    const seen = new Map<string, string>();
    const clash: string[] = [];
    for (const d of [MR_MESSAGES, MR_SCREENS, MR_CASE]) {
      for (const [k, v] of Object.entries(d)) {
        if (seen.has(k) && seen.get(k) !== v) clash.push(`${k}: ${seen.get(k)} / ${v}`);
        seen.set(k, v);
      }
    }
    expect(clash).toEqual([]);
  });

  it("keeps the {placeholders} of every text", () => {
    const names = (s: string) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort().join();
    const broken = [MR_SCREENS, MR_CASE].flatMap((d) => Object.entries(d)).filter(([k, v]) => names(k) !== names(v));
    expect(broken).toEqual([]);
  });

  it("translates messages that carry a number, a name or a label", () => {
    expect(message("Plaint v3 generated.")).toBe("वादपत्र: आवृत्ती 3 तयार झाली.");
    expect(message("Demand notice (Marathi) v1 generated.")).toBe("मागणी नोटीस (मराठी): आवृत्ती 1 तयार झाली.");
    expect(message("Case number CS-2026-0011 already exists.")).toBe("प्रकरण क्रमांक CS-2026-0011 आधीच वापरला आहे.");
    expect(message("field role given.")).toBe("फील्ड कर्मचारी ही भूमिका दिली.");
    expect(message("Applied to loan, guarantor address.")).toBe("प्रकरणात लागू केले: कर्ज, जामीनदाराचा पत्ता.");
    expect(message("NPA date: not a valid date.")).toBe("NPA दिनांक: ही बरोबर तारीख नाही.");
    expect(message("Case opened. 4 value(s) left for the drafter to verify on the case page.")).toContain("4 नोंदी");
  });

  it("returns an unknown message as it is, and leaves English alone", () => {
    expect(message("Something: nobody translated this.")).toBe("Something: nobody translated this.");
    expect(message("constructor")).toBe("constructor");
    expect(messageTranslator("en")("Saved.")).toBe("Saved.");
    expect(translator("en")("Plaint")).toBe("Plaint");
  });

  it("names papers and months in the UI language, with Western digits", () => {
    expect(docLabel("plaint")).toBe("Plaint");
    expect(docLabel("plaint", mr)).toBe("वादपत्र");
    expect(fmtDate("2026-12-05")).toBe("05 Dec 2026");
    expect(fmtDate("2026-12-05", "mr")).toMatch(/^05 डिसें/);
    expect(fmtDate(null, "mr")).toBe("—");
  });
});
