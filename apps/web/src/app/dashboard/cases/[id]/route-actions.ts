"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { SUIT_ROUTE_DECISIONS } from "@civil-suits/domain";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "./actions";

const RouteInput = z
  .object({ caseId: z.uuid(), route: z.enum(SUIT_ROUTE_DECISIONS), reason: z.string().trim().max(1000) })
  .refine((v) => v.route !== "summary_civil" || v.reason.length >= 10, { path: ["reason"] });

/** Records the advocate's choice of route. The database checks who decides and sets what follows from it. */
export async function decideSuitRoute(input: z.input<typeof RouteInput>): Promise<ActionResult> {
  const parsed = RouteInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Choose a route. Without mediation, write the reason in at least 10 characters." };
  const { caseId, route, reason } = parsed.data;
  const supabase = await createClient();
  if (!supabase) return { ok: false, error: "Database is not configured." };
  const { error } = await supabase.rpc("set_suit_route", { p_case: caseId, p_route: route, p_reason: reason || null });
  if (error) {
    if (error.code === "42501") return { ok: false, error: "Only the approver of this case or the admin decides the route." };
    if (error.code === "55000") return { ok: false, error: "The plaint is in approval or later. Return it to drafting first." };
    return { ok: false, error: "Could not record the route. Check that the claim is from ₹3 lakh to under ₹20 lakh." };
  }
  revalidatePath(`/dashboard/cases/${caseId}`);
  return { ok: true, message: "Route recorded. Check the court of this case, and regenerate papers made before this." };
}
