
/**
 * Page classification and case grouping for bulk intake, in code (no AI): keyword scores on
 * the OCR text, the loan account number as the case key, and page order. A human confirms
 * every split, so this only has to make a good first proposal.
 */

export const PAGE_CLASSES = [
  "sanction_letter",
  "loan_agreement",
  "account_statement",
  "npa_notice",
  "demand_notice",
  "guarantee",
  "kyc",
  "other",
] as const;
export type PageClass = (typeof PAGE_CLASSES)[number];

const SIGNALS: Record<Exclude<PageClass, "other">, [RegExp, number][]> = {
  sanction_letter: [[/sanction letter/i, 5], [/has been sanctioned|pleased to inform/i, 3], [/sanctioned amount/i, 2]],
  loan_agreement: [[/loan agreement|agreement is made/i, 5], [/\("?the borrower"?\)/i, 2], [/executed/i, 1]],
  account_statement: [[/statement of account|account statement/i, 5], [/debit/i, 1], [/credit/i, 1], [/balance/i, 1], [/particulars/i, 1]],
  npa_notice: [[/non[- ]performing asset/i, 4], [/\bnpa\b/i, 1], [/rbi norms/i, 2]],
  demand_notice: [[/demand notice|legal notice/i, 5], [/calling upon you|within \d+ days/i, 2]],
  guarantee: [[/deed of guarantee|guarantee agreement/i, 5], [/guarantor hereby/i, 3]],
  kyc: [[/\bkyc\b|know your customer/i, 4], [/aadhaar|permanent account number|\bpan card\b/i, 2], [/proof of (address|identity)/i, 2]],
};

export interface Classified {
  class: PageClass;
  /** 0–1: share of the winning class in the total signal, damped when the evidence is thin. */
  confidence: number;
}

export function classifyPage(raw: string): Classified {
  // OCR breaks headings over lines ("DEED\nOF GUARANTEE").
  const text = raw.slice(0, MAX_PAGE_CHARS).replace(/\s+/g, " ");
  let best: PageClass = "other";
  let bestScore = 0;
  let total = 0;
  for (const [cls, signals] of Object.entries(SIGNALS) as [Exclude<PageClass, "other">, [RegExp, number][]][]) {
    const score = signals.reduce((s, [re, w]) => s + (re.test(text) ? w : 0), 0);
    total += score;
    if (score > bestScore) {
      best = cls;
      bestScore = score;
    }
  }
  if (bestScore < 3) return { class: "other", confidence: bestScore === 0 ? 0.5 : 0.3 };
  const confidence = (bestScore / total) * Math.min(1, bestScore / 5);
  return { class: best, confidence: Math.round(confidence * 1000) / 1000 };
}

export interface CaseKey {
  /** Normalised account number (OCR look-alikes folded), or null when none is printed. */
  account: string | null;
  borrower: string | null;
}

/** OCR confuses these; fold them so the same number read twice compares equal. */
export function normaliseAccount(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/[OQ]/g, "0").replace(/[IL]/g, "1").replace(/S/g, "5").replace(/B/g, "8");
}

// The number follows its label on the same line, or on the next one when the page is a table. Only
// the label is consumed: in "STATEMENT OF ACCOUNT / Account: 123" the second label still counts.
const ACCOUNT = /(?:\ba\/c|\baccount)(?=[ \t]*(?:(?:no|number|num)\b\.?)?[ \t]*[:.\-–]?[ \t]*\n?[ \t]*([A-Z0-9][A-Z0-9 \-\/]{4,24}[A-Z0-9]))/gi;
/** Person's name: 2–5 words, each starting with a capital. */
const PERSON = "([A-Z][A-Za-z.]*(?:[ \\t]+[A-Z][A-Za-z.]*){1,4})";
const NAME_LINE = new RegExp(`^(?:[Nn]ame|NAME|[Bb]orrower|BORROWER)[ \\t]*[:.]?[ \\t]*\\n?[ \\t]*${PERSON}[ \\t]*$`, "gm");
const DEAR = new RegExp(`^[Dd]ear[ \\t]+${PERSON}[ \\t]*,`, "gm");
const ADDRESSEE = new RegExp(`^To[,;:.]?[ \\t]*\\n+[ \\t]*${PERSON}[ \\t]*,?$`, "gm");
/** What stands in a name's place on signature blocks and letters to the bank. */
const NOT_A_PERSON = /\b(bank|branch|manager|officer|guarantor|borrower|witness|sir|madam|india|limited|ltd)\b/i;

/** One page of a loan file is a few thousand characters; more is not a page worth reading. */
const MAX_PAGE_CHARS = 100_000;

/**
 * Single spaces and line breaks only. The patterns below allow optional spaces in several places,
 * and on a long run of them (a hostile PDF can hold thousands) they would try every division.
 */
export function tidy(raw: string): string {
  return raw
    .slice(0, MAX_PAGE_CHARS)
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

export function caseKey(raw: string): CaseKey {
  const text = tidy(raw);
  // "Account classified NPA" and "STATEMENT OF ACCOUNT" match the label too, so the first match
  // that really holds a number counts. Digits are counted as printed: folding look-alikes first
  // would turn words into numbers.
  let account: string | null = null;
  for (const m of text.matchAll(ACCOUNT)) {
    const value = accountIn(m[1]!);
    if (value) {
      account = normaliseAccount(value);
      break;
    }
  }
  let borrower: string | null = null;
  for (const re of [NAME_LINE, DEAR, ADDRESSEE]) {
    borrower ??= [...text.matchAll(re)].map((m) => m[1]!).find((n) => !NOT_A_PERSON.test(n)) ?? null;
  }
  return { account, borrower: borrower ? borrower.trim().replace(/\s+/g, " ").slice(0, 80) : null };
}

/** The number at the start of a match: "3041 2345 678 dated" → "3041 2345 678"; null when it is words. */
function accountIn(s: string): string | null {
  const words = s.trim().split(/[ \t]+/);
  let end = 0;
  while (end < words.length && /\d/.test(words[end]!)) end++;
  const value = words.slice(0, end).join(" ");
  return (value.match(/\d/g) ?? []).length >= 5 ? value : null;
}

/** Levenshtein distance, capped (we only care whether it is ≤ 1). */
function distance(a: string, b: string, cap = 2): number {
  if (Math.abs(a.length - b.length) >= cap) return cap;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return Math.min(prev[b.length]!, cap);
}

/**
 * With Marathi switched on, OCR sometimes mangles the letters in front of a number ("DEMO0040021"
 * read as "2800040021") and keeps the digits. Two readings with the same last 6 digits are then one
 * account — unless both are plain numbers of the same length, which really are two accounts.
 */
function sameTail(a: string, b: string): boolean {
  if (a.slice(-6) !== b.slice(-6) || !/^\d{6}$/.test(a.slice(-6))) return false;
  return !(/^\d+$/.test(a) && /^\d+$/.test(b) && a.length === b.length);
}

export const sameAccount = (a: string, b: string) => a === b || (a.length >= 8 && distance(a, b) <= 1) || sameTail(a, b);

export interface PageKey extends CaseKey {
  pageNo: number;
}

/**
 * Groups pages into proposed cases (1-based group numbers, in page order). A page with an
 * account number joins the group holding a matching number, else starts a new group; a page
 * without one stays with the page before it (loan files are scanned one after another).
 */
export function groupPages(pages: PageKey[]): number[] {
  const groups: { accounts: string[]; borrowers: string[] }[] = [];
  const out: number[] = [];
  let current = -1;
  for (const p of pages) {
    let g = -1;
    if (p.account) g = groups.findIndex((x) => x.accounts.some((a) => sameAccount(a, p.account!)));
    else if (p.borrower) g = groups.findIndex((x) => x.borrowers.includes(p.borrower!.toLowerCase()));
    if (g < 0 && !p.account && current >= 0) g = current;
    if (g < 0) {
      groups.push({ accounts: [], borrowers: [] });
      g = groups.length - 1;
    }
    if (p.account && !groups[g]!.accounts.includes(p.account)) groups[g]!.accounts.push(p.account);
    if (p.borrower) groups[g]!.borrowers.push(p.borrower.toLowerCase());
    out.push(g + 1);
    current = g;
  }
  return out;
}
