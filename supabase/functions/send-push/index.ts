import { createClient } from "jsr:@supabase/supabase-js@2";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
function b64url(data: Uint8Array | string) {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  let bin = ""; bytes.forEach((c) => bin += String.fromCharCode(c));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function fcmAccessToken(sa: any) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64url(JSON.stringify({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }));
  const pem = String(sa.private_key).replace(/-----BEGIN PRIVATE KEY-----/, "").replace(/-----END PRIVATE KEY-----/, "").replace(/\s/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${header}.${claim}`)));
  const jwt = `${header}.${claim}.${b64url(sig)}`;
  const res = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }) });
  const data = await res.json();
  if (!res.ok || !data.access_token) throw new Error("FCM auth failed");
  return data.access_token as string;
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const legacyKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  let secretKeys: string[] = [];
  try { secretKeys = Object.values(JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}")); } catch { secretKeys = []; }
  const serviceKey = secretKeys[0] || legacyKey;
  const admin = createClient(url, serviceKey);
  const payload = await req.json().catch(() => ({}));
  const none = (message: string) => json({ sent: 0, failed: 0, total: 0, message });
  let title = "", body = "", type = "test";
  let tokens: { id: string; token: string }[] = [];
  if (payload.notification_id) {
    // Called by the database for a new notification. The one-time key authorizes it, and the
    // database picks the recipients: only people who can read this notification in the app.
    const { data, error } = await admin.rpc("push_claim", { p_id: String(payload.notification_id), p_key: String(payload.key) });
    if (error) return json({ error: error.message }, 500);
    if (!data) return json({ error: "unauthorized" }, 401);
    ({ title, body, kind: type, tokens } = data);
  } else {
    const auth = req.headers.get("Authorization") || "";
    const bearer = auth.replace(/^Bearer\s+/i, "") || req.headers.get("apikey") || "";
    if (!bearer) return json({ error: "unauthorized" }, 401);
    const isService = bearer === legacyKey || secretKeys.includes(bearer);
    if (!isService) {
      const { data: { user }, error } = await admin.auth.getUser(bearer);
      if (error || !user) return json({ error: "unauthorized" }, 401);
      const { data: roles } = await admin.from("user_roles").select("role").eq("user_id", user.id);
      const allowed = (roles || []).some((r: any) => r.role === "owner" || r.role === "organizer");
      if (!allowed) return json({ error: "admin only" }, 403);
    }
    type = String(payload.type || "test");
    // A broadcast is pushed when its row is inserted; sending it here too would deliver it twice.
    if (type === "broadcast") return none("broadcasts are pushed by the database");
    const { data: setting } = await admin.from("push_settings").select("enabled").eq("kind", type).maybeSingle();
    if (setting && !setting.enabled) return none("this event is switched off");
    title = String(payload.title || "دوري نجوم الإسكندرية").slice(0, 200);
    body = String(payload.body || "تجربة إشعار").slice(0, 1000);
    let query = admin.from("push_tokens").select("id, token");
    if (payload.user_id) query = query.eq("user_id", String(payload.user_id));
    const { data, error: tokenError } = await query;
    if (tokenError) return json({ error: tokenError.message }, 500);
    tokens = data || [];
  }
  if (tokens.length === 0) return none("no registered push tokens");
  const raw = Deno.env.get("FIREBASE_SERVICE_ACCOUNT");
  if (!raw) return json({ error: "FIREBASE_SERVICE_ACCOUNT secret is not set" }, 500);
  let sa: any;
  try { sa = JSON.parse(raw); } catch { return json({ error: "FIREBASE_SERVICE_ACCOUNT is not valid JSON" }, 500); }
  if (!sa.project_id || !sa.client_email || !sa.private_key) return json({ error: "FIREBASE_SERVICE_ACCOUNT is incomplete" }, 500);
  const accessToken = await fcmAccessToken(sa);
  let sent = 0, failed = 0;
  const errors: string[] = [];
  for (const row of tokens) {
    const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, { method: "POST", headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" }, body: JSON.stringify({ message: { token: row.token, notification: { title, body }, android: { priority: "HIGH", notification: { channel_id: "default" } }, data: { type, route: "#/notifications" } } }) });
    if (res.ok) { sent++; continue; }
    failed++;
    const text = await res.text();
    if (text.includes("UNREGISTERED")) await admin.from("push_tokens").delete().eq("id", row.id);
    errors.push(text.slice(0, 200));
  }
  return json({ sent, failed, total: tokens.length, errors });
});
