/**
 * A loan often has more than one guarantor. The reading keeps them in one field, separated by ";"
 * (addresses in the same order), and here they become the case's guarantor parties.
 */
export interface Guarantor {
  name: string;
  address: string | null;
}

const split = (s: string | null | undefined) => (s ?? "").split(";").map((x) => x.trim()).filter(Boolean);
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** One guarantor keeps the whole address; several get theirs only when the numbers agree. */
export function guarantorsOf(names: string | null | undefined, addresses: string | null | undefined): Guarantor[] {
  const list = split(names).filter((n, i, all) => all.findIndex((m) => same(m, n)) === i);
  const addr = split(addresses);
  return list.map((name, i) => ({
    name,
    address: list.length === 1 ? (addresses ?? "").trim() || null : addr.length === list.length ? addr[i]! : null,
  }));
}

export interface GuarantorParty {
  id: string;
  name: string;
  position: number;
}

/**
 * How to bring the case's guarantors in line with the verified list: same name → keep; otherwise a
 * corrected name replaces the one it was read as, so a spelling fix does not add a second guarantor.
 * When the case already has more guarantors than the list names, it is not clear which one was
 * corrected, so the name is added. Nobody is ever removed here.
 */
export function guarantorChanges(existing: GuarantorParty[], wanted: Guarantor[]) {
  const free = [...existing].sort((a, b) => a.position - b.position);
  const update: { id: string; name: string; address: string | null }[] = [];
  const unmatched: Guarantor[] = [];
  for (const g of wanted) {
    const i = free.findIndex((p) => same(p.name, g.name));
    if (i >= 0) update.push({ id: free.splice(i, 1)[0]!.id, ...g });
    else unmatched.push(g);
  }
  const insert: Guarantor[] = [];
  const canPair = wanted.length >= existing.length;
  for (const g of unmatched) {
    const p = canPair ? free.shift() : undefined;
    if (p) update.push({ id: p.id, ...g });
    else insert.push(g);
  }
  return { update, insert };
}
