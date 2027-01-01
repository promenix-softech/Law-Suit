import { execFileSync } from "node:child_process";

/**
 * A stand-in for the Supabase client in flow tests: the same calls the server code makes, run by
 * `psql` on a throw-away local Postgres with every migration applied, as the signed-in user
 * (`set role authenticated` + their id). So the real tables, RLS, triggers and functions answer;
 * only the network layer is replaced. Files live in memory. Covers just the calls the tested code
 * uses and throws on anything else. Run by scripts/test-flows.sh; synthetic data only.
 */
type Row = Record<string, unknown>;
type DbError = { code: string; message: string };
type Reply = { data: unknown; error: DbError | null };

const ident = (s: string) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw new Error(`not an identifier: ${s}`);
  return `"${s}"`;
};
function literal(v: unknown): string {
  if (v === null || v === undefined) return "null";
  if (typeof v === "number") return String(v);
  if (typeof v === "boolean") return v ? "true" : "false";
  if (typeof v === "object") return `${literal(JSON.stringify(v))}::jsonb`;
  return `'${String(v).replaceAll("'", "''")}'`;
}

/** Runs one statement that returns a single JSON value. */
export function runSql(url: string, sql: string, userId?: string): Reply {
  const act = userId
    ? `select set_config('request.jwt.claim.sub', ${literal(userId)}, true), set_config('request.jwt.claim.role', 'authenticated', true);\nset local role authenticated;`
    : "";
  const script = `\\set VERBOSITY verbose\n\\set ON_ERROR_STOP on\nbegin;\n\\o /dev/null\n${act}\n\\o\n${sql};\ncommit;\n`;
  try {
    const out = execFileSync("psql", [url, "-X", "-q", "-t", "-A"], { input: script, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
    return { data: out ? JSON.parse(out) : null, error: null };
  } catch (e) {
    const err = String((e as { stderr?: string }).stderr ?? e);
    const m = /ERROR:\s+([0-9A-Z]{5}): (.*)/.exec(err);
    if (!m) throw new Error(err);
    return { data: null, error: { code: m[1]!, message: m[2]! } };
  }
}

/** "id, loans(id), parties(id, name)" → columns; a nested table is read by its case_id. */
function columns(list: string): string {
  return list
    .split(/,(?![^(]*\))/)
    .map((c) => c.trim())
    .map((c) => {
      const nested = /^([a-z_]+)\((.*)\)$/.exec(c);
      if (!nested) return c === "*" ? "t.*" : `t.${ident(c)}`;
      if (nested[1] === "organizations") return `(select json_build_object('name', o.name) from public.organizations o where o.id = t.org_id) as organizations`;
      const rel = ident(nested[1]!);
      const cols = nested[2]!.split(",").map((x) => `r.${ident(x.trim())}`).join(", ");
      return `(select coalesce(json_agg(n), '[]') from (select ${cols} from public.${rel} r where r.case_id = t.id) n) as ${rel}`;
    })
    .join(", ");
}

class Query implements PromiseLike<Reply> {
  private where: string[] = [];
  private order_: string[] = [];
  private limit_ = "";
  private returning: string | null = null;
  private one: "single" | "maybe" | null = null;

  constructor(
    private readonly url: string,
    private readonly userId: string,
    private readonly table: string,
    private op: { kind: "select" | "insert" | "update"; rows?: Row[]; conflict?: string } = { kind: "select" },
  ) {}

  select(cols = "*") {
    this.returning = cols;
    return this;
  }
  insert(v: Row | Row[]) {
    this.op = { kind: "insert", rows: Array.isArray(v) ? v : [v] };
    return this;
  }
  upsert(v: Row | Row[], o: { onConflict: string }) {
    this.op = { kind: "insert", rows: Array.isArray(v) ? v : [v], conflict: o.onConflict };
    return this;
  }
  update(v: Row) {
    this.op = { kind: "update", rows: [v] };
    return this;
  }
  eq(c: string, v: unknown) {
    this.where.push(`t.${ident(c)} = ${literal(v)}`);
    return this;
  }
  lt(c: string, v: unknown) {
    this.where.push(`t.${ident(c)} < ${literal(v)}`);
    return this;
  }
  in(c: string, v: unknown[]) {
    this.where.push(`t.${ident(c)} in (${v.map(literal).join(", ")})`);
    return this;
  }
  is(c: string, v: null) {
    this.where.push(`t.${ident(c)} is ${literal(v)}`);
    return this;
  }
  not(c: string, op: "is", v: null) {
    this.where.push(`t.${ident(c)} ${op} not ${literal(v)}`);
    return this;
  }
  order(c: string, o: { ascending?: boolean } = {}) {
    this.order_.push(`t.${ident(c)} ${o.ascending === false ? "desc" : "asc"}`);
    return this;
  }
  limit(n: number) {
    this.limit_ = ` limit ${n}`;
    return this;
  }
  single() {
    this.one = "single";
    return this;
  }
  maybeSingle() {
    this.one = "maybe";
    return this;
  }

  private sql(): string {
    const from = `public.${ident(this.table)}`;
    const where = this.where.length ? ` where ${this.where.join(" and ")}` : "";
    const { kind, rows, conflict } = this.op;
    if (kind === "select") {
      const order = this.order_.length ? ` order by ${this.order_.join(", ")}` : "";
      return `select coalesce(json_agg(x), '[]') from (select ${columns(this.returning!)} from ${from} t${where}${order}${this.limit_}) x`;
    }
    const keys = [...new Set(rows!.flatMap((r) => Object.keys(r)))].map(ident);
    const source = `json_populate_recordset(null::${from}, ${literal(JSON.stringify(rows))}::json) r`;
    const set = (alias: string) => keys.map((k) => `${k} = ${alias}.${k}`).join(", ");
    const stmt =
      kind === "insert"
        ? `insert into ${from} as t (${keys.join(", ")}) select ${keys.map((k) => `r.${k}`).join(", ")} from ${source}` +
          (conflict ? ` on conflict (${conflict.split(",").map(ident).join(", ")}) do update set ${set("excluded")}` : "")
        : `update ${from} t set ${set("r")} from ${source}${where}`;
    // Like the API: rows come back (and must be readable) only when asked for.
    return this.returning ? `with w as (${stmt} returning ${columns(this.returning)}) select coalesce(json_agg(w), '[]') from w` : stmt;
  }

  then<A = Reply, B = never>(ok?: ((r: Reply) => A | PromiseLike<A>) | null, no?: ((e: unknown) => B | PromiseLike<B>) | null): PromiseLike<A | B> {
    return Promise.resolve()
      .then((): Reply => {
        const r = runSql(this.url, this.sql(), this.userId);
        if (r.error || !this.one) return r;
        const rows = (r.data ?? []) as Row[];
        if (rows.length === 1) return { data: rows[0], error: null };
        return this.one === "maybe" && !rows.length ? { data: null, error: null } : { data: null, error: { code: "PGRST116", message: `${rows.length} rows` } };
      })
      .then(ok, no);
  }
}

export type Files = Map<string, Blob>;

export function pgSupabase(url: string, userId: string, files: Files, broken: { upload?: boolean } = {}) {
  return {
    auth: { getUser: async () => ({ data: { user: { id: userId } }, error: null }) },
    from: (table: string) => new Query(url, userId, table),
    rpc: async (fn: string, args: Row = {}): Promise<Reply> => {
      const kind = runSql(url, `select json_build_object('set', proretset, 'void', prorettype = 'void'::regtype) from pg_proc where proname = ${literal(fn)}`).data as { set: boolean; void: boolean };
      const call = `public.${ident(fn)}(${Object.entries(args).map(([k, v]) => `${ident(k)} => ${literal(v)}`).join(", ")})`;
      if (kind.set) return runSql(url, `select coalesce(json_agg(x), '[]') from ${call} x`, userId);
      return runSql(url, kind.void ? `select null from ${call}` : `select to_json(${call})`, userId);
    },
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, blob: Blob) => {
          if (broken.upload) return { data: null, error: { message: "storage is down" } };
          files.set(`${bucket}/${path}`, blob);
          return { data: { path }, error: null };
        },
        download: async (path: string) => ({ data: files.get(`${bucket}/${path}`) ?? null, error: null }),
        remove: async (paths: string[]) => {
          for (const p of paths) files.delete(`${bucket}/${p}`);
          return { data: [], error: null };
        },
        list: async () => ({ data: [], error: null }),
        createSignedUrl: async (path: string) => ({ data: files.has(`${bucket}/${path}`) ? { signedUrl: `http://127.0.0.1/${path}` } : null, error: null }),
      }),
    },
  };
}
