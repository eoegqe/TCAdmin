const CAPABILITIES = {
  service_subaccounts: { label: "Manage service sub-accounts", minimum: 2 },
  review_verifications: { label: "View verification requests", minimum: 3 },
  decide_verifications: { label: "Approve or reject verification requests", minimum: 3 },
  oauth_clients: { label: "Manage OAuth clients", minimum: 3 },
  send_mail: { label: "Send administrative email", minimum: 3 },
  manage_incidents: { label: "Manage incidents", minimum: 3 },
  view_official_apps: { label: "View official applications", minimum: 3 },
  official_apps: { label: "Manage official applications", minimum: 4 }
};

export const protectedRoutes = new Map([
  ["GET /api/admin/subaccounts", "service_subaccounts"],
  ["POST /api/admin/subaccounts", "service_subaccounts"],
  ["GET /api/admin/verification-requests", "review_verifications"],
  ["PATCH /api/admin/verification-requests", "decide_verifications"],
  ["GET /api/admin/oauth-clients", "oauth_clients"],
  ["POST /api/admin/oauth-clients", "oauth_clients"],
  ["DELETE /api/admin/oauth-clients", "oauth_clients"],
  ["POST /api/admin/send-mail", "send_mail"],
  ["GET /api/admin/official-apps", "view_official_apps"],
  ["POST /api/admin/official-apps", "official_apps"],
  ["DELETE /api/admin/official-apps", "official_apps"]
]);

const statuses = ["investigating", "identified", "monitoring", "resolved"];
const severities = ["minor", "major", "critical"];

function json(body, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

async function readJson(request) {
  try { return await request.json(); } catch { return null; }
}

async function authorize({ request, env }, minimum) {
  const token = request.headers.get("Authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token) return { error: json({ error: "not_authenticated" }, 401) };
  let identity;
  try {
    const response = await fetch("https://accounts.theegget.com/oauth/userinfo", {
      headers: { Authorization: "Bearer " + token, Accept: "application/json" },
      cf: { cacheTtl: 0 }
    });
    if (response.status >= 500) return { error: json({ error: "tc_accounts_unavailable" }, 503) };
    if (response.ok) identity = await response.json();
  } catch {
    return { error: json({ error: "tc_accounts_unavailable" }, 503) };
  }
  const id = Number(identity?.sub);
  if (!Number.isSafeInteger(id) || id < 1) return { error: json({ error: "not_authenticated" }, 401) };
  const actor = await env.TC.prepare("SELECT id, role, status FROM users WHERE id = ?").bind(id).first();
  if (!actor || actor.status !== "active" || Number(actor.role) < minimum) {
    return { error: json({ error: "forbidden", message: "Your role does not allow this action." }, 403) };
  }
  return { actor };
}

export async function checkCapability(context, capability) {
  const auth = await authorize(context, CAPABILITIES[capability].minimum);
  if (auth.error || auth.actor.id === 1) return auth;
  const denied = await context.env.TC.prepare(
    "SELECT 1 FROM tcadmin_permission_restrictions WHERE user_id = ? AND capability = ?"
  ).bind(auth.actor.id, capability).first();
  return denied ? { error: json({ error: "permission_restricted", message: "The Owner restricted this permission for your account." }, 403) } : auth;
}

export async function permissions(context) {
  const { request, env } = context;
  const auth = await authorize(context, 5);
  if (auth.error) return auth.error;
  if (auth.actor.id !== 1) return json({ error: "owner_only" }, 403);
  if (request.method === "GET") {
    const accounts = await env.TC.prepare(
      "SELECT id, username, role FROM users WHERE id <> 1 AND role BETWEEN 2 AND 4 AND status = 'active' ORDER BY username COLLATE NOCASE"
    ).all();
    const restrictions = await env.TC.prepare(
      "SELECT user_id, capability FROM tcadmin_permission_restrictions"
    ).all();
    return json({ capabilities: CAPABILITIES, accounts: accounts.results, restrictions: restrictions.results });
  }
  const body = await readJson(request);
  const id = body?.user_id;
  const capability = body?.capability;
  if (!Number.isSafeInteger(id) || id <= 1 || !Object.hasOwn(CAPABILITIES, capability) || typeof body?.restricted !== "boolean") {
    return json({ error: "invalid_permission_change" }, 400);
  }
  const target = await env.TC.prepare(
    "SELECT role FROM users WHERE id = ? AND status = 'active'"
  ).bind(id).first();
  const minimum = CAPABILITIES[capability].minimum;
  if (!target || Number(target.role) < minimum || Number(target.role) >= 5) {
    return json({ error: "permission_outside_role" }, 403);
  }
  if (body.restricted) {
    await env.TC.prepare(
      "INSERT INTO tcadmin_permission_restrictions (user_id, capability, changed_by, changed_at) SELECT id, ?, 1, ? FROM users WHERE id = ? AND role BETWEEN ? AND 4 AND status = 'active' ON CONFLICT(user_id, capability) DO UPDATE SET changed_by = excluded.changed_by, changed_at = excluded.changed_at"
    ).bind(capability, new Date().toISOString(), id, minimum).run();
  } else {
    await env.TC.prepare("DELETE FROM tcadmin_permission_restrictions WHERE user_id = ? AND capability = ?")
      .bind(id, capability).run();
  }
  return json({ success: true });
}

export async function incidents(context) {
  const { request, env } = context;
  const auth = await checkCapability(context, "manage_incidents");
  if (auth.error) return auth.error;
  const db = env.TC;
  if (request.method === "GET") {
    const id = new URL(request.url).searchParams.get("id");
    if (id) {
      const incident = await db.prepare("SELECT * FROM tcadmin_incidents WHERE id = ?").bind(id).first();
      if (!incident) return json({ error: "incident_not_found" }, 404);
      const updates = await db.prepare(
        "SELECT status, message, version, created_at FROM tcadmin_incident_updates WHERE incident_id = ? ORDER BY version DESC"
      ).bind(id).all();
      return json({ incident, updates: updates.results });
    }
    const rows = await db.prepare(
      "SELECT * FROM tcadmin_incidents ORDER BY status = 'resolved', updated_at DESC LIMIT 100"
    ).all();
    return json({ incidents: rows.results });
  }

  const body = await readJson(request);
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  if (!message || message.length > 3000) return json({ error: "invalid_update", message: "Enter an update of 1 to 3,000 characters." }, 400);
  const now = new Date().toISOString();
  const updateId = crypto.randomUUID();
  if (request.method === "POST") {
    const service = typeof body.service === "string" ? body.service.trim() : "";
    const title = typeof body.title === "string" ? body.title.trim() : "";
    if (!service || service.length > 80 || !title || title.length > 140 || !severities.includes(body.severity)) {
      return json({ error: "invalid_incident" }, 400);
    }
    const id = crypto.randomUUID();
    await db.batch([
      db.prepare("INSERT INTO tcadmin_incidents (id, service, title, severity, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'investigating', ?, ?)")
        .bind(id, service, title, body.severity, now, now),
      db.prepare("INSERT INTO tcadmin_incident_updates (id, incident_id, version, status, message, actor_id, created_at) VALUES (?, ?, 1, 'investigating', ?, ?, ?)")
        .bind(updateId, id, message, auth.actor.id, now)
    ]);
    return json({ id }, 201);
  }

  if (typeof body.id !== "string" || !Number.isSafeInteger(body.version) || body.version < 1 || !statuses.includes(body.status)) {
    return json({ error: "invalid_incident_update" }, 400);
  }
  const [inserted] = await db.batch([
    db.prepare("INSERT INTO tcadmin_incident_updates (id, incident_id, version, status, message, actor_id, created_at) SELECT ?, id, version + 1, ?, ?, ?, ? FROM tcadmin_incidents WHERE id = ? AND version = ? AND status <> 'resolved'")
      .bind(updateId, body.status, message, auth.actor.id, now, body.id, body.version),
    db.prepare("UPDATE tcadmin_incidents SET status = ?, version = version + 1, updated_at = ?, resolved_at = ? WHERE id = ? AND version = ? AND EXISTS (SELECT 1 FROM tcadmin_incident_updates WHERE id = ?)")
      .bind(body.status, now, body.status === "resolved" ? now : null, body.id, body.version, updateId)
  ]);
  if (!inserted.meta.changes) return json({ error: "incident_conflict", message: "This incident changed or was resolved. Refresh to see its latest state." }, 409);
  return json({ success: true });
}
