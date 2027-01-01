import "server-only";

export { parseSlabs } from "@civil-suits/domain";

/**
 * Supplier (Promenix) details for invoices, set in the environment once registered. Without the
 * GSTIN and the registered address no invoice can be issued (`invoiceGaps`).
 */
export const SUPPLIER = {
  name: process.env.BILLING_SUPPLIER_NAME?.trim() || "Promenix Softech LLP",
  address: process.env.BILLING_SUPPLIER_ADDRESS?.trim() || null,
  gstin: process.env.BILLING_SUPPLIER_GSTIN?.trim().toUpperCase() || null,
  state: "27", // Maharashtra
};

/** First and last day of the IST month containing `now`, as ISO dates. */
export function istMonth(now = new Date()): { start: string; end: string; today: string } {
  const today = new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
  const [y, m] = today.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { start: `${today.slice(0, 7)}-01`, end: `${today.slice(0, 7)}-${String(last).padStart(2, "0")}`, today };
}
