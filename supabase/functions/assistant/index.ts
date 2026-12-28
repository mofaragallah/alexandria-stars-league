// Personal admin assistant. Reads and writes league data with the CALLER's own permissions (RLS);
// the service role is used only for the assistant_* tables.
import { createClient } from "npm:@supabase/supabase-js@2.58.0";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const env = (k: string) => Deno.env.get(k) ?? "";
const URL_ = env("SUPABASE_URL");
const service = createClient(URL_, env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const norm = (s: string) => String(s ?? "").replace(/[\u064B-\u065F\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").toLowerCase().replace(/\s+/g, " ").trim();
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(new Date());

/* ---------- providers race ---------- */
const PROVIDERS = [
  { id: "groq", url: "https://api.groq.com/openai/v1/chat/completions", model: "llama-3.3-70b-versatile", extra: {} },
  { id: "nvidia", url: "https://integrate.api.nvidia.com/v1/chat/completions", model: "meta/llama-3.3-70b-instruct", extra: {} },
  { id: "gemini", url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", model: "gemini-flash-lite-latest", extra: { reasoning_effort: "minimal" } },
  { id: "agnes", url: "https://apihub.agnes-ai.com/v1/chat/completions", model: "agnes-3.0-flash", extra: { chat_template_kwargs: { enable_thinking: false } } },
];
const parseJson = (s: string) => {
  const t = s.replace(/<think>[\s\S]*?<\/think>/g, "").replace(/```(?:json)?/g, "");
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  return a >= 0 && b > a ? JSON.parse(t.slice(a, b + 1)) : null;
};
async function race(messages: unknown[], valid: (j: any) => boolean) {
  const done = new AbortController();
  const calls = PROVIDERS.flatMap((p) => env(`${p.id.toUpperCase()}_API_KEY`).split(",").map((k) => k.trim()).filter(Boolean).map(async (key) => {
    const call = (extra: object) => fetch(env(`${p.id.toUpperCase()}_URL`) || p.url, {
      method: "POST", signal: AbortSignal.any([done.signal, AbortSignal.timeout(14000)]),
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: env(`${p.id.toUpperCase()}_MODEL`) || p.model, messages, temperature: 0.2, max_tokens: 900, ...extra }),
    });
    let res = await call(p.extra);
    if (res.status === 400 && Object.keys(p.extra).length) res = await call({});
    if (!res.ok) { console.warn(p.id, res.status); throw new Error(`${p.id} ${res.status}`); }
    const json = parseJson((await res.json()).choices?.[0]?.message?.content ?? "");
    if (!json || !valid(json)) throw new Error(`${p.id} invalid`);
    return json;
  }));
  if (!calls.length) return { error: "no_keys" };
  try { const json = await Promise.any(calls); done.abort(); return { json }; }
  catch { return { error: "all_failed" }; }
}

/* ---------- league context with short references instead of ids ---------- */
async function context(db: any, roles: any[], text: string) {
  const ids = new Map<string, string>(), refs = new Map<string, string>(), count: Record<string, number> = {};
  const ref = (p: string, id: string) => {
    if (!refs.has(id)) { const r = p + (count[p] = (count[p] ?? 0) + 1); refs.set(id, r); ids.set(r, id); }
    return refs.get(id)!;
  };
  const get = async (q: any) => { const { data, error } = await q; if (error) throw error; return data ?? []; };
  const [comps, rules, teams, players, squad, matches, events, regs, lineups, snaps] = await Promise.all([
    get(db.from("competitions").select("id,name_ar,venue").eq("archived", false).order("sort")),
    get(db.from("competition_rules").select("*").order("version")),
    get(db.from("teams").select("id,competition_id,name_ar")),
    get(db.from("players").select("id,full_name")),
    get(db.from("squad_members").select("team_id,player_id,shirt_number,position")),
    get(db.from("matches").select("id,competition_id,home_team_id,away_team_id,status,home_score,away_score,match_date,kickoff_at,venue").order("match_date", { ascending: false, nullsFirst: false }).limit(120)),
    get(db.from("match_events").select("id,match_id,team_id,type,player_id,assist_player_id,minute").limit(2000)),
    get(db.from("registrations").select("id,team_name,competition_id,status").eq("status", "pending")),
    get(db.from("lineups").select("id,match_id,team_id,status")),
    get(db.from("standings_snapshots").select("competition_id,rows").eq("active", true).eq("is_override", true)),
  ]);
  const tn = new Map(teams.map((t: any) => [t.id, t.name_ar])), pn = new Map(players.map((p: any) => [p.id, p.full_name]));
  const msg = norm(text), mine = roles.filter((r) => r.role === "manager").map((r) => r.team_id);
  const focus = new Set<string>(mine);
  for (const t of teams) if (msg.includes(norm(t.name_ar))) focus.add(t.id);
  for (const m of matches) if (m.status === "live") { focus.add(m.home_team_id); focus.add(m.away_team_id); }
  for (const s of squad) { const n = norm(String(pn.get(s.player_id))); if (n.length > 2 && msg.includes(n)) focus.add(s.team_id); }

  const out: string[] = [`النهارده ${today()}`];
  for (const c of comps) {
    const r = rules.filter((x: any) => x.competition_id === c.id).at(-1);
    const list = teams.filter((t: any) => t.competition_id === c.id);
    out.push(`## ${ref("C", c.id)} ${c.name_ar} | الملعب ${c.venue ?? "-"}`);
    if (r) out.push(`قواعد: قايمة ${r.squad_min}-${r.squad_max}، أساسيين ${r.starters}، تغييرات ${r.max_subs}، ${r.yellows_per_ban} إنذارات=${r.yellow_ban_matches}، طرد=${r.red_ban_matches}، قفل التشكيل ${r.lineup_lock_minutes} دقيقة، أقل سن ${r.min_age ?? "-"}`);
    out.push("فرق: " + list.map((t: any) => `${ref("T", t.id)}=${t.name_ar}`).join("، "));
    const snap = snaps.find((s: any) => s.competition_id === c.id);
    const table = new Map<string, any>(list.map((t: any) => [t.id, { id: t.id, p: 0, gf: 0, ga: 0, pts: 0 }]));
    if (!snap) for (const m of matches.filter((x: any) => x.competition_id === c.id && x.status === "finished")) {
      for (const [id, f, a] of [[m.home_team_id, m.home_score, m.away_score], [m.away_team_id, m.away_score, m.home_score]]) {
        const row = table.get(id); if (!row) continue;
        row.p++; row.gf += f ?? 0; row.ga += a ?? 0; row.pts += f > a ? (r?.points_win ?? 3) : f === a ? (r?.points_draw ?? 1) : 0;
      }
    }
    const rows = snap ? snap.rows.map((x: any) => ({ ...x, id: x.team_id })) : [...table.values()].sort((a, b) => b.pts - a.pts || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf);
    out.push(`الترتيب (${snap ? "رسمي" : "محسوب تقريبي"}): ` + rows.filter((x: any) => x.p).map((x: any, i: number) => `${i + 1}.${tn.get(x.id)} ${x.pts}ن`).join("، "));
    const cm = new Set(matches.filter((m: any) => m.competition_id === c.id).map((m: any) => m.id));
    const goals = new Map<string, number>();
    for (const e of events) if (cm.has(e.match_id) && e.player_id && ["goal", "penalty"].includes(e.type)) goals.set(e.player_id, (goals.get(e.player_id) ?? 0) + 1);
    out.push("الهدافين: " + ([...goals].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([p, n]) => `${pn.get(p)} ${n}`).join("، ") || "مفيش"));
  }
  out.push("## ماتشات (المرجع: الفريقين | الحالة | التاريخ | النتيجة)");
  for (const m of matches.slice(0, 70)) out.push(`${ref("M", m.id)}: ${ref("T", m.home_team_id)} ${tn.get(m.home_team_id)} × ${ref("T", m.away_team_id)} ${tn.get(m.away_team_id)} | ${m.status} | ${m.match_date ?? "بدون تاريخ"}${m.status === "finished" || m.status === "live" ? ` | ${m.home_score ?? 0}-${m.away_score ?? 0}` : ""}`);
  for (const t of [...focus].slice(0, 6)) {
    const { data: bans } = await db.rpc("ban_state", { team: t });
    const banned = new Set((bans ?? []).map((b: any) => b.player_id));
    out.push(`قايمة ${tn.get(t)}: ` + (squad.filter((s: any) => s.team_id === t).map((s: any) => `${ref("P", s.player_id)}=${pn.get(s.player_id)}${s.position ? ` (${s.position})` : ""}${banned.has(s.player_id) ? " [موقوف]" : ""}`).join("، ") || "فاضية"));
  }
  const live = matches.filter((m: any) => m.status === "live").map((m: any) => m.id);
  for (const e of events.filter((e: any) => live.includes(e.match_id))) out.push(`حدث ${ref("E", e.id)}: ${refs.get(e.match_id)} ${e.type} ${pn.get(e.player_id) ?? ""} د${e.minute ?? "-"}`);
  if (lineups.length) out.push("تشكيلات: " + lineups.filter((l: any) => refs.has(l.match_id)).map((l: any) => `${ref("L", l.id)}: ${tn.get(l.team_id)} في ${refs.get(l.match_id)} (${l.status})`).join("، "));
  if (regs.length) out.push("طلبات تسجيل معلقة: " + regs.map((r: any) => `${ref("R", r.id)}=${r.team_name}`).join("، "));
  return { text: out.join("\n"), ids, refs, teams: tn, players: pn, matches: new Map(matches.map((m: any) => [m.id, m])) };
}

/* ---------- proposals: validate references, describe in our own words ---------- */
const STATUS: Record<string, string> = { scheduled: "لم يبدأ", live: "لايف", finished: "انتهى", postponed: "تأجلت", cancelled: "اتلغى" };
const TYPE: Record<string, string> = { goal: "هدف", penalty: "ضربة جزاء", own_goal: "هدف عكسي", yellow: "إنذار", red: "طرد" };
function prepare(p: any, c: any): { kind: string; payload: any } | null {
  const a = p?.args ?? {}, id = (r: any) => (typeof r === "string" ? c.ids.get(r) : undefined);
  const T = (r: any) => (r?.startsWith?.("T") ? id(r) : undefined), M = (r: any) => (r?.startsWith?.("M") ? id(r) : undefined), P = (r: any) => (r?.startsWith?.("P") ? id(r) : undefined);
  const mname = (m: string) => { const x = c.matches.get(m); return `${c.teams.get(x.home_team_id)} × ${c.teams.get(x.away_team_id)}`; };
  const date = /^\d{4}-\d\d-\d\d$/.test(a.date ?? "") ? a.date : null, time = /^\d\d:\d\d$/.test(a.time ?? "") ? a.time : null;
  const num = (v: any, max = 200) => (Number.isInteger(+v) && +v >= 0 && +v <= max && v !== null && v !== "" ? +v : null);
  const make = (payload: any, summary: string) => ({ kind: p.kind, payload: { ...payload, summary } });
  switch (p?.kind) {
    case "create_match": { const h = T(a.home), w = T(a.away); if (!h || !w || h === w) return null;
      return make({ home: h, away: w, date, time, venue: a.venue ?? null }, `ماتش جديد: ${c.teams.get(h)} × ${c.teams.get(w)}${date ? ` يوم ${date}` : " (من غير تاريخ)"}${time ? ` الساعة ${time}` : ""}`); }
    case "reschedule_match": { const m = M(a.match); if (!m || !date) return null;
      return make({ match: m, date, time, venue: a.venue ?? null }, `تغيير ميعاد ${mname(m)} ليوم ${date}${time ? ` الساعة ${time}` : ""}`); }
    case "set_status": { const m = M(a.match); if (!m || !["scheduled", "live", "postponed", "cancelled"].includes(a.status)) return null;
      return make({ match: m, status: a.status }, `${mname(m)}: الحالة تبقى «${STATUS[a.status]}»`); }
    case "set_result": { const m = M(a.match), h = num(a.home_score, 99), w = num(a.away_score, 99); if (!m || h === null || w === null) return null;
      const x = c.matches.get(m); return make({ match: m, home_score: h, away_score: w }, `إنهاء الماتش: ${c.teams.get(x.home_team_id)} ${h} - ${w} ${c.teams.get(x.away_team_id)}`); }
    case "add_event": { const m = M(a.match), t = T(a.team), pl = P(a.player) ?? null, as = P(a.assist) ?? null; if (!m || !t || !TYPE[a.type]) return null;
      const x = c.matches.get(m); if (![x.home_team_id, x.away_team_id].includes(t)) return null;
      if (!pl && ["yellow", "red"].includes(a.type)) return null;
      return make({ match: m, team: t, type: a.type, player: pl, assist: as, minute: num(a.minute) }, `${TYPE[a.type]} في ${mname(m)}: ${c.players.get(pl) ?? "من غير اسم"} (${c.teams.get(t)})${num(a.minute) !== null ? ` دقيقة ${num(a.minute)}` : ""}${as ? `، صناعة ${c.players.get(as)}` : ""}`); }
    case "delete_event": { const e = typeof a.event === "string" && a.event.startsWith("E") ? id(a.event) : null; if (!e) return null; return make({ event: e }, `مسح الحدث ${String(a.label ?? "")}`.trim()); }
    case "add_player": { const t = T(a.team), name = String(a.name ?? "").trim(); if (!t || name.length < 2 || name.length > 60) return null;
      return make({ team: t, name }, `إضافة اللاعب ${name} لقايمة ${c.teams.get(t)}`); }
    case "update_player": { const pl = P(a.player), shirt = num(a.shirt, 99), position = ["حارس", "دفاع", "وسط", "هجوم"].includes(a.position) ? a.position : null; if (!pl || (!shirt && !position)) return null;
      return make({ player: pl, shirt, position }, `تعديل ${c.players.get(pl)}:${shirt ? ` رقم ${shirt}` : ""}${position ? ` ${position}` : ""}`); }
    case "news": { const title = String(a.title ?? "").trim(); if (!title) return null; const comp = a.competition?.startsWith?.("C") ? id(a.competition) : null;
      return make({ title: title.slice(0, 140), body: String(a.body ?? "").slice(0, 4000), competition: comp, published: !!a.published }, `${a.published ? "نشر" : "حفظ مسودة"} خبر: ${title}\n${String(a.body ?? "").slice(0, 4000)}`); }
    case "notify": { const title = String(a.title ?? "").trim(), body = String(a.body ?? "").trim(); if (!title || !body) return null;
      return make({ title: title.slice(0, 80), body: body.slice(0, 300) }, `إشعار عام: ${title} - ${body} (مينفعش يترجع فيه)`); }
    case "save_lineup": { const m = M(a.match), t = T(a.team); const s = (a.starters ?? []).map(P).filter(Boolean), b = (a.subs ?? []).map(P).filter(Boolean); if (!m || !t || !s.length) return null;
      return make({ match: m, team: t, starters: s, subs: b }, `مسودة تشكيل ${c.teams.get(t)} في ${mname(m)}\nأساسي: ${s.map((x: string) => c.players.get(x)).join("، ")}${b.length ? `\nاحتياطي: ${b.map((x: string) => c.players.get(x)).join("، ")}` : ""}`); }
    case "lineup_status": { const l = a.lineup?.startsWith?.("L") ? id(a.lineup) : null; if (!l || !["submitted", "approved", "rejected"].includes(a.status)) return null;
      const word = ({ submitted: "إرسال", approved: "اعتماد", rejected: "رفض" } as any)[a.status];
      return make({ lineup: l, status: a.status, note: a.note ?? null }, `${word} التشكيل ${String(a.label ?? "")}`.trim()); }
    case "registration": { const r = a.registration?.startsWith?.("R") ? id(a.registration) : null; if (!r || !["approved", "rejected"].includes(a.status)) return null;
      return make({ id: r, status: a.status }, `${a.status === "approved" ? "قبول" : "رفض"} طلب تسجيل ${String(a.label ?? "")}`.trim()); }
  }
  return null;
}

/* ---------- execution with an undo trail ---------- */
type Op = { t: string; op: "insert" | "update" | "delete"; key: Record<string, unknown>; before?: any; after?: any };
const strip = ({ name_key: _n, ...row }: any) => row;
async function must(q: any) { const { data, error } = await q; if (error) throw new Error(error.message); return data; }
async function insert(db: any, ops: Op[], t: string, row: any, keys = ["id"]) {
  const data = await must(db.from(t).insert(row).select().single());
  ops.push({ t, op: "insert", key: Object.fromEntries(keys.map((k) => [k, data[k]])) });
  return data;
}
async function update(db: any, ops: Op[], t: string, key: Record<string, unknown>, patch: any) {
  const before = await must(db.from(t).select("*").match(key).single());
  let q = db.from(t).update(patch).match(key);
  if (before.version != null) q = q.eq("version", before.version);
  const data = await must(q.select());
  if (!data.length) throw new Error("not_allowed_or_changed");
  ops.push({ t, op: "update", key, before: Object.fromEntries(Object.keys(patch).map((k) => [k, before[k]])), after: data[0] });
  return data[0];
}
async function remove(db: any, ops: Op[], t: string, key: Record<string, unknown>) {
  const data = await must(db.from(t).delete().match(key).select());
  if (!data.length) throw new Error("not_allowed_or_changed");
  for (const row of data) ops.push({ t, op: "delete", key, before: strip(row) });
}
const kickoff = (d: string | null, t: string | null) => {
  if (!d || !t) return null;
  const guess = new Date(`${d}T${t}:00Z`);
  const shown = new Date(guess.toLocaleString("en-US", { timeZone: "Africa/Cairo" }));
  const utc = new Date(guess.toLocaleString("en-US", { timeZone: "UTC" }));
  return new Date(guess.getTime() - (shown.getTime() - utc.getTime())).toISOString();
};
async function execute(db: any, uid: string, kind: string, p: any, ops: Op[]) {
  const match = async (id: string) => await must(db.from("matches").select("*").eq("id", id).single());
  switch (kind) {
    case "create_match": { const h = await must(db.from("teams").select("competition_id").eq("id", p.home).single()); const c = await must(db.from("competitions").select("venue").eq("id", h.competition_id).single());
      await insert(db, ops, "matches", { competition_id: h.competition_id, home_team_id: p.home, away_team_id: p.away, match_date: p.date, kickoff_at: kickoff(p.date, p.time), time_confirmed: !!(p.date && p.time), venue: p.venue ?? c.venue }); return; }
    case "reschedule_match": await update(db, ops, "matches", { id: p.match }, { match_date: p.date, kickoff_at: kickoff(p.date, p.time), time_confirmed: !!p.time, status: "scheduled", ...(p.venue ? { venue: p.venue } : {}) }); return;
    case "set_status": { const m = await match(p.match);
      await update(db, ops, "matches", { id: p.match }, { status: p.status, ...(p.status === "live" ? { live_started_at: new Date().toISOString(), home_score: m.home_score ?? 0, away_score: m.away_score ?? 0 } : {}) }); return; }
    case "set_result": await update(db, ops, "matches", { id: p.match }, { status: "finished", home_score: p.home_score, away_score: p.away_score, estimated: false }); return;
    case "add_event": await insert(db, ops, "match_events", { match_id: p.match, team_id: p.team, type: p.type, player_id: p.player, assist_player_id: p.assist, minute: p.minute }); return;
    case "delete_event": await remove(db, ops, "match_events", { id: p.event }); return;
    case "add_player": { const t = await must(db.from("teams").select("competition_id").eq("id", p.team).single());
      const squad = await must(db.from("squad_members").select("players(full_name)").eq("team_id", p.team));
      if (squad.some((s: any) => norm(s.players?.full_name) === norm(p.name))) throw new Error("duplicate_player");
      const pl = await insert(db, ops, "players", { full_name: p.name, name_confirmed: true });
      await insert(db, ops, "squad_members", { competition_id: t.competition_id, team_id: p.team, player_id: pl.id }, ["competition_id", "player_id"]); return; }
    case "update_player": { const rows = await must(db.from("squad_members").select("competition_id").eq("player_id", p.player));
      for (const row of rows) await update(db, ops, "squad_members", { competition_id: row.competition_id, player_id: p.player }, { ...(p.shirt ? { shirt_number: p.shirt } : {}), ...(p.position ? { position: p.position } : {}) });
      return; }
    case "news": { await insert(db, ops, "news", { title: p.title, body: p.body, competition_id: p.competition, published: p.published, published_at: p.published ? new Date().toISOString() : null }); return; }
    case "notify": await must(db.from("notifications").insert({ kind: "broadcast", title: p.title, body: p.body, dedupe_key: `bc:${today()}:${p.title}:${p.body}` })); return;
    case "save_lineup": {
      let l = await must(db.from("lineups").select("*").eq("match_id", p.match).eq("team_id", p.team).maybeSingle());
      if (!l) l = await insert(db, ops, "lineups", { match_id: p.match, team_id: p.team });
      else if (l.status !== "draft") l = await update(db, ops, "lineups", { id: l.id }, { status: "draft" });
      const old = await must(db.from("lineup_players").select("*").eq("lineup_id", l.id));
      if (old.length) await remove(db, ops, "lineup_players", { lineup_id: l.id });
      for (const [list, starter] of [[p.starters, true], [p.subs, false]] as const) for (const player_id of list) await insert(db, ops, "lineup_players", { lineup_id: l.id, player_id, is_starter: starter }, ["lineup_id", "player_id"]);
      return; }
    case "lineup_status": await update(db, ops, "lineups", { id: p.lineup }, { status: p.status, ...(p.note ? { review_note: p.note } : {}) }); return;
    case "registration": {
      const r = await must(db.from("registrations").select("id,team_name,competition_id,status").eq("id", p.id).single());
      if (r.status !== "pending") throw new Error("already_decided");
      if (p.status === "approved") { const teams = await must(db.from("teams").select("name_ar").eq("competition_id", r.competition_id));
        if (!teams.some((t: any) => norm(t.name_ar) === norm(r.team_name))) await insert(db, ops, "teams", { competition_id: r.competition_id, name_ar: r.team_name }); }
      await must(db.from("registrations").update({ status: p.status, reviewed_by: uid }).eq("id", p.id));
      ops.push({ t: "registrations", op: "update", key: { id: p.id }, before: { status: "pending", reviewed_by: uid } }); return; }
  }
  throw new Error("unknown_kind");
}
async function undo(db: any, ops: Op[]) {
  for (const o of [...ops].reverse()) {
    if (o.op === "insert") {
      // Deleting a player or an empty lineup needs a higher role; leaving the orphan row is harmless.
      try { await remove(db, [], o.t, o.key); } catch (e) { if (o.t !== "players" && o.t !== "lineups") throw e; }
    }
    else if (o.op === "delete") await must(db.from(o.t).insert(o.before));
    else {
      let q = db.from(o.t).update(o.before).match(o.key);
      if (o.after?.version != null) q = q.gte("version", o.after.version).lte("version", o.after.version);
      const data = o.t === "registrations" ? (await must(q), [1]) : await must(q.select());
      if (!data.length) throw new Error("not_allowed_or_changed");
    }
  }
}

const SYSTEM = `انت المساعد الشخصي لمسؤول في «دوري نجوم الإسكندرية للهواة». رد بالمصري، قصير ومباشر.
قواعد ثابتة:
- اعتمد على البيانات اللي تحت بس. متخترعش نتيجة ولا لاعب ولا ميعاد. لو المعلومة مش موجودة قول كده.
- متطلبش ومتحفظش أرقام تليفونات ولا تواريخ ميلاد.
- ممنوع تكتب JSON أو مراجع زي M3 و T2 جوه reply.
- proposals بس لما المستخدم يطلب تغيير صريح في البيانات. السؤال أو الاقتراح العام = proposals فاضية.
- إنت مبتنفذش حاجة؛ المستخدم بيأكد الكارت. متقولش «اتعمل».
رد بـJSON فقط:
{"reply":"...","proposals":[{"kind":"...","args":{}}],"remember":["تفضيل أو عادة ثابتة للمستخدم"],"lesson":["تصحيح صححه المستخدم عشان متغلطش تاني"]}
الأنواع: create_match{home,away,date YYYY-MM-DD,time HH:MM,venue}; reschedule_match{match,date,time,venue}; set_status{match,status scheduled|live|postponed|cancelled}; set_result{match,home_score,away_score}; add_event{match,team,type goal|penalty|own_goal|yellow|red,player,assist,minute} (team هو المستفيد من الهدف أو صاحب الكارت); delete_event{event,label}; add_player{team,name}; update_player{player,shirt,position حارس|دفاع|وسط|هجوم}; news{title,body,competition,published}; notify{title,body}; save_lineup{match,team,starters[],subs[]}; lineup_status{lineup,status submitted|approved|rejected,note,label}; registration{registration,status approved|rejected,label}
في args استخدم المراجع (T.. M.. P.. C.. L.. R.. E..) بالظبط.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  try {
    const auth = req.headers.get("Authorization") ?? "";
    const db = createClient(URL_, env("SUPABASE_ANON_KEY") || req.headers.get("apikey")!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    const { data: { user } } = await db.auth.getUser(auth.replace(/^Bearer /, ""));
    if (!user) return reply({ error: "unauthorized" }, 401);
    const uid = user.id;
    const { data: roles } = await db.from("user_roles").select("role,team_id,competition_id").eq("user_id", uid);
    if (!roles?.some((r) => r.role !== "player")) return reply({ error: "forbidden" }, 403);
    const body = await req.json();
    const mine = (t: string) => service.from(t).select("*").eq("user_id", uid);

    if (body.mode === "history") {
      const [conv, actions, memory, lessons] = await Promise.all([
        mine("assistant_conversations").maybeSingle(), mine("assistant_actions").order("created_at", { ascending: false }).limit(20),
        mine("assistant_memory").order("created_at"), mine("assistant_lessons").order("created_at")]);
      return reply({ messages: conv.data?.messages ?? [], actions: (actions.data ?? []).map((a) => ({ id: a.id, status: a.status, summary: a.payload.summary, kind: a.kind, created_at: a.created_at })), memory: memory.data ?? [], lessons: lessons.data ?? [] });
    }
    if (body.mode === "forget") {
      const table = body.table === "lessons" ? "assistant_lessons" : "assistant_memory";
      await service.from(table).delete().eq("id", body.id).eq("user_id", uid);
      return reply({ ok: true });
    }
    if (body.mode === "clear") { await service.from("assistant_conversations").delete().eq("user_id", uid); return reply({ ok: true }); }

    if (body.mode === "confirm" || body.mode === "reject" || body.mode === "revert") {
      const from = body.mode === "revert" ? "applied" : "proposed";
      const to = body.mode === "reject" ? "rejected" : "confirmed";
      // Claim the row first so a double tap cannot apply the same proposal twice.
      const { data: action } = await service.from("assistant_actions").update({ status: to, decided_at: new Date().toISOString() }).eq("id", body.id).eq("user_id", uid).eq("status", from).select().maybeSingle();
      if (!action) return reply({ error: "already_decided" }, 409);
      if (body.mode === "reject") return reply({ status: "rejected" });
      const ops: Op[] = [];
      try {
        if (body.mode === "confirm") await execute(db, uid, action.kind, action.payload, ops);
        else {
          if (action.kind === "notify") throw new Error("cannot_revert_notification");
          await undo(db, action.after?.ops ?? []);
        }
      } catch (e) {
        if (body.mode === "confirm" && ops.length) await undo(db, ops).catch((x) => console.error("rollback", x));
        const status = body.mode === "confirm" ? "failed" : "applied";
        await service.from("assistant_actions").update({ status }).eq("id", action.id);
        console.error(action.kind, e);
        return reply({ status, error: (e as Error).message }, 400);
      }
      const status = body.mode === "confirm" ? "applied" : "reverted";
      await service.from("assistant_actions").update({ status, ...(body.mode === "confirm" ? { after: { ops }, before: ops.map((o) => o.before ?? null) } : {}) }).eq("id", action.id);
      return reply({ status });
    }

    const text = String(body.text ?? "").slice(0, 1500).trim();
    if (!text) return reply({ error: "empty" }, 400);

    if (body.mode === "parse") {
      const c = await context(db, roles, text);
      const m = c.matches.get(body.match_id) as any;
      if (!m) return reply({ error: "no_match" }, 404);
      const two = await context(db, roles, `${text} ${c.teams.get(m.home_team_id)} ${c.teams.get(m.away_team_id)}`);
      const lists = two.text.split("\n").filter((l) => l.startsWith(`قايمة ${two.teams.get(m.home_team_id)}:`) || l.startsWith(`قايمة ${two.teams.get(m.away_team_id)}:`)).join("\n");
      const r = await race([{ role: "system", content: `استخرج حدث ماتش من الجملة. رد JSON فقط: {"type":"goal|penalty|own_goal|yellow|red","team":"T..","player":"P.. أو null","assist":"P.. أو null","minute":رقم أو null}. team هو المستفيد من الهدف أو صاحب الكارت.\nالفريقين: ${two.refs.get(m.home_team_id)}=${two.teams.get(m.home_team_id)}، ${two.refs.get(m.away_team_id)}=${two.teams.get(m.away_team_id)}\n${lists}` }, { role: "user", content: text }], (j) => typeof j.type === "string");
      if (!r.json) return reply({ error: r.error }, 503);
      const j = r.json, id = (x: any) => two.ids.get(x) ?? null;
      return reply({ type: TYPE[j.type] ? j.type : "goal", team: id(j.team), player: id(j.player), assist: id(j.assist), minute: Number.isInteger(j.minute) ? j.minute : null });
    }

    const [conv, memory, lessons] = await Promise.all([mine("assistant_conversations").maybeSingle(), mine("assistant_memory").order("created_at").limit(40), mine("assistant_lessons").order("created_at").limit(40)]);
    const history: any[] = conv.data?.messages ?? [];
    const c = await context(db, roles, [...history.slice(-4).map((h) => h.content), text].join(" "));
    const personal = [memory.data?.length ? "تفضيلات المستخدم:\n" + memory.data.map((x) => "- " + x.content).join("\n") : "", lessons.data?.length ? "دروس من تصحيحاته (التزم بيها):\n" + lessons.data.map((x) => "- " + x.lesson).join("\n") : ""].join("\n");
    const who = `دور المستخدم: ${roles.map((r) => r.role + (r.team_id ? ` لفريق ${c.teams.get(r.team_id)}` : "")).join("، ")}`;
    const r = await race([{ role: "system", content: `${SYSTEM}\n\n${who}\n${personal}\n\nبيانات الدوري:\n${c.text}` }, ...history.slice(-8), { role: "user", content: text }], (j) => typeof j.reply === "string");
    if (!r.json) return reply({ error: r.error }, 503);

    const clean = String(r.json.reply).replace(/```[\s\S]*?```/g, "").replace(/\{[\s\S]*\}/g, "").replace(/\b[TMPCLRE]\d+\b=?/g, "").trim();
    const proposals = (Array.isArray(r.json.proposals) ? r.json.proposals.slice(0, 8) : []).map((p: any) => prepare(p, c)).filter(Boolean) as { kind: string; payload: any }[];
    let cards: any[] = [];
    if (proposals.length) {
      const { data } = await service.from("assistant_actions").insert(proposals.map((p) => ({ user_id: uid, kind: p.kind, payload: p.payload }))).select();
      cards = (data ?? []).map((a) => ({ id: a.id, status: a.status, kind: a.kind, summary: a.payload.summary }));
    }
    const private_ = (s: unknown) => typeof s === "string" && s.trim().length > 2 && !/[0-9٠-٩]{7,}|\d{4}-\d\d-\d\d|ميلاد|تليفون|موبايل/.test(s);
    for (const [key, table, col] of [["remember", "assistant_memory", "content"], ["lesson", "assistant_lessons", "lesson"]] as const) {
      const known = new Set((key === "remember" ? memory.data : lessons.data)?.map((x: any) => norm(x[col])));
      const fresh = (Array.isArray(r.json[key]) ? r.json[key] : []).filter(private_).filter((s: string) => !known.has(norm(s))).slice(0, 3);
      if (fresh.length) await service.from(table).insert(fresh.map((s: string) => ({ user_id: uid, [col]: s.slice(0, 300) })));
    }
    const answer = clean || (cards.length ? "راجع الكارت وأكّد." : "مقدرتش أرد. جرّب تاني.");
    const messages = [...history, { role: "user", content: text }, { role: "assistant", content: answer }].slice(-30);
    if (conv.data) await service.from("assistant_conversations").update({ messages, updated_at: new Date().toISOString() }).eq("id", conv.data.id);
    else await service.from("assistant_conversations").insert({ user_id: uid, messages });
    return reply({ reply: answer, proposals: cards });
  } catch (e) {
    console.error(e);
    return reply({ error: "server" }, 500);
  }
});
