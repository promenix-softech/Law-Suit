import { BULK_KINDS, confidenceOf, editable, FIELD_BY_KEY, FIELDS, LOW_CONFIDENCE, normalise, rawText, type FieldKind } from "@/lib/extract/fields";
import { guarantorsOf } from "@/lib/extract/guarantors";

/**
 * One value read from the bank's file, as the "open a case from the file" review shows it.
 * `value` is what goes in the input box (the normalised value in its editable form, or the text
 * as read when it did not validate). `checked` starts ticked only for plain text the reader was
 * sure of; amounts, dates, rates, account numbers, tenure and document lists are always ticked by
 * a person, one by one (the same rule as on the case page).
 */
export interface IntakeField {
  key: string;
  label: string;
  kind: FieldKind;
  /** Exactly as read, for the person to compare; null when nothing was found. */
  asRead: string | null;
  value: string;
  confidence: number | null;
  /** Why the value as read was not accepted, if it was not. */
  problem: string | null;
  checked: boolean;
}

export function intakeFields(result: Record<string, unknown>, annotations: Record<string, unknown>): IntakeField[] {
  return FIELDS.map((f) => {
    const asRead = rawText(result[f.key]);
    const confidence = asRead ? confidenceOf(annotations, f.key) : null;
    if (!asRead) return { key: f.key, label: f.label, kind: f.kind, asRead: null, value: "", confidence: null, problem: null, checked: false };
    const n = normalise(f.kind, asRead);
    const sure = confidence != null && confidence >= LOW_CONFIDENCE;
    return {
      key: f.key,
      label: f.label,
      kind: f.kind,
      asRead,
      value: n.ok ? editable(f.kind, n.stored) : asRead,
      confidence,
      problem: n.ok ? null : n.reason,
      checked: n.ok && sure && BULK_KINDS.includes(f.kind),
    };
  });
}

/** Kinds a person must tick one by one (never pre-ticked, never ticked in bulk). */
export const needsOwnTick = (kind: FieldKind) => !BULK_KINDS.includes(kind);

export interface KnownBranch {
  id: string;
  name: string;
  ifsc: string | null;
  /** The bank's full name and short code, to tell two banks' branches of the same town apart. */
  bank: string | null;
  bankCode: string | null;
}

const words = (s: string | null | undefined) =>
  (s ?? "")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .replace(/\b(ltd|limited|the|branch|br)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** True when one name contains the other as whole words. */
const overlaps = (a: string, b: string) => !!a && !!b && (` ${a} `.includes(` ${b} `) || ` ${b} `.includes(` ${a} `));

/**
 * The office's branch the file belongs to: the IFSC decides. By name only when exactly one branch
 * of the same bank fits, and never one whose IFSC differs from the one read. Null = a person picks.
 */
export function matchBranch(branches: KnownBranch[], read: { ifsc?: string; branch?: string; bank?: string }): string | null {
  const ifsc = (read.ifsc ?? "").toUpperCase().replace(/\s/g, "");
  const ifscRead = normalise("ifsc", ifsc).ok;
  if (ifscRead) {
    const exact = branches.find((b) => b.ifsc?.toUpperCase() === ifsc);
    if (exact) return exact.id;
  }
  const name = words(read.branch);
  const bank = words(read.bank);
  if (!name) return null;
  const fits = branches.filter(
    (b) =>
      overlaps(words(b.name), name) &&
      !(ifscRead && b.ifsc) &&
      (!bank || (!b.bank && !b.bankCode) || overlaps(words(b.bank), bank) || overlaps(words(b.bankCode), bank)),
  );
  return fits.length === 1 ? fits[0]!.id : null;
}

/**
 * Values that read well one by one but cannot all be right together: most are a misread digit or
 * two swapped dates. They are warnings for the person comparing with the file, never a block.
 * `values` are the boxes as they stand; anything that does not validate is left out here.
 */
export function intakeWarnings(values: Record<string, string>, todayIso: string): { key: string; message: string }[] {
  const v: Record<string, string> = {};
  for (const [key, raw] of Object.entries(values)) {
    const def = FIELD_BY_KEY.get(key);
    const n = def && raw.trim() ? normalise(def.kind, raw) : null;
    if (n?.ok) v[key] = n.stored;
  }
  const out: { key: string; message: string }[] = [];
  const warn = (key: string, message: string) => out.push({ key, message });

  for (const key of ["application_date", "sanction_date", "npa_date", "outstanding_as_on"]) {
    if (v[key] && v[key]! > todayIso) warn(key, "This date is in the future.");
  }
  if (v.application_date && v.sanction_date && v.application_date > v.sanction_date) warn("application_date", "The application is dated after the sanction.");
  if (v.sanction_date && v.npa_date && v.npa_date <= v.sanction_date) warn("npa_date", "The NPA date is not after the sanction date.");
  if (v.sanction_date && v.outstanding_as_on && v.outstanding_as_on <= v.sanction_date) warn("outstanding_as_on", "The outstanding is dated before the loan was sanctioned.");
  const sanctioned = Number(v.sanction_amount ?? 0);
  const due = Number(v.outstanding_amount ?? 0);
  if (sanctioned && due > sanctioned * 5) warn("outstanding_amount", "The outstanding is more than five times the sanctioned amount. Check the digits.");
  if (sanctioned && due && due * 50 < sanctioned) warn("outstanding_amount", "The outstanding is very small against the sanctioned amount. Check the digits.");

  const guarantors = guarantorsOf(v.guarantor_name, v.guarantor_address);
  if (v.borrower_name && guarantors.some((g) => words(g.name) === words(v.borrower_name))) warn("guarantor_name", "The guarantor has the same name as the borrower.");
  if (guarantors.length === 1 && /(\s(and|&)\s|\n|,\s*(shri|smt|mr|mrs|ms)\b)/i.test(v.guarantor_name!)) {
    warn("guarantor_name", "This may be more than one guarantor. Put ; between the names.");
  }
  if (guarantors.length > 1 && v.guarantor_address && guarantors.some((g) => !g.address)) {
    warn("guarantor_address", "Write one address for each guarantor, in the same order, with ; between them.");
  }
  return out;
}
