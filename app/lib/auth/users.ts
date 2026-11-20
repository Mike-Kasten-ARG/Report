import { getSql } from "../db";
import { clientError } from "../http/clientError";
import { isForcedDemoUsername } from "../demo/forceFlag";
import { dummyPasswordCheck, hashPassword, verifyPassword } from "./passwords";
import { DEFAULT_MEMBERSHIP_ROLE, isMembershipRole, parseMembershipRole, type MembershipRole } from "./roles";
import {
  collectTenantIds,
  planMembershipReplace,
  sessionTenantsFromRows,
  uniqueStringIds,
  type SessionTenantOpt,
} from "./sessionTenants";
import {
  loadAllMembershipAllowedTabs,
  loadMembershipAllowedTabsByUser,
  pruneMembershipAllowedTabs,
  setMembershipAllowedTabs,
} from "./tabPermissions";
import { SELF_EMAIL_LOCK_NS } from "./selfEmailRateLimit";
import { clearEmailSessionKeepCache } from "./sessionEpoch";
import { decideUserEmailWrite, normalizeUserEmail, storedUserEmail, UserEmailError, USER_EMAIL_IN_USE } from "./userEmail";

export type AuthUserRow = {
  id: string;
  username: string;
  password_hash: string;
  is_master: boolean;
  force_demo: boolean;
  active: boolean;
  email: string | null;
};

export type TenantRow = {
  id: string;
  name: string;
  slug: string | null;
  company_tag: string;
  active: boolean;
};

export type MembershipTenant = {
  tenantId: string;
  tenantName: string;
  tenantCompanyTag: string;
  role: MembershipRole;
  /** null = all current grantable tabs (safe default). */
  allowedTabs: string[] | null;
};

function str(value: unknown) {
  return String(value == null ? "" : value).trim();
}

function boolish(value: unknown) {
  if (value === true || value === 1) return true;
  const s = str(value).toLowerCase();
  return s === "t" || s === "true" || s === "1" || s === "yes" || s === "y";
}

function mapUser(row: Record<string, unknown> | null | undefined): AuthUserRow | null {
  if (!row) return null;
  const id = str(row.id) || str(row.user_id);
  const username = str(row.username) || str(row.user_name) || str(row.login);
  if (!id || !username) return null;
  return {
    id: id,
    username: username,
    password_hash: str(row.password_hash) || str(row.hashed_password) || str(row.password),
    is_master: boolish(row.is_master) || boolish(row.isMaster),
    force_demo: boolish(row.force_demo) || boolish(row.forceDemo) || isForcedDemoUsername(username),
    active: row.active == null && row.is_active == null ? true : boolish(row.active) || boolish(row.is_active),
    email: storedUserEmail(row.email),
  };
}

export function mapTenant(row: Record<string, unknown> | null | undefined): TenantRow | null {
  if (!row) return null;
  const id = str(row.id);
  const companyTag = str(row.company_tag);
  if (!id || !companyTag) return null;
  return {
    id: id,
    name: str(row.name) || companyTag,
    slug: str(row.slug) || null,
    company_tag: companyTag,
    active: row.active == null ? true : boolish(row.active),
  };
}

export async function findUserByUsername(username: string) {
  const wanted = str(username);
  if (!wanted) return null;
  const sql = getSql();
  const rows = await sql`
    SELECT * FROM public.users
    WHERE LOWER(TRIM(username)) = LOWER(${wanted})
    LIMIT 1
  `;
  const row = rows && rows[0] ? (rows[0] as Record<string, unknown>) : null;
  const mapped = mapUser(row);
  if (row && !mapped) {
    const keys = Object.keys(row).join(",");
    console.error("[auth] users row not mapped keys=" + keys);
    throw new Error("AUTH_MAP");
  }
  return mapped;
}

export async function findUserById(userId: string) {
  const id = str(userId);
  if (!id) return null;
  const sql = getSql();
  const rows = await sql`
    SELECT * FROM public.users
    WHERE CAST(id AS text) = ${id}
    LIMIT 1
  `;
  return mapUser((rows && rows[0]) as Record<string, unknown>);
}

export async function authenticateUser(username: string, password: string) {
  const wanted = str(username);
  if (!wanted || !password) return { error: "invalid" as const };
  const sql = getSql();
  let rows: Record<string, unknown>[];
  try {
    rows = (await sql`
      SELECT *,
        (crypt(${password}, password_hash) = password_hash) AS pw_ok
      FROM public.users
      WHERE LOWER(TRIM(username)) = LOWER(${wanted})
      LIMIT 1
    `) as Record<string, unknown>[];
  } catch (e: any) {
    const msg = e && e.message ? String(e.message).toLowerCase() : "";
    if (
      msg.indexOf("crypt") >= 0 ||
      msg.indexOf("gen_salt") >= 0 ||
      msg.indexOf("invalid salt") >= 0 ||
      msg.indexOf("permission denied") >= 0 ||
      msg.indexOf("does not exist") >= 0
    ) {
      const user = await findUserByUsername(wanted);
      if (!user) {
        await dummyPasswordCheck(password);
        return { error: "not_found" as const };
      }
      if (!user.active) return { error: "inactive" as const };
      const ok = await verifyPassword(password, user.password_hash);
      if (!ok) return { error: "bad_password" as const };
      return { user: user };
    }
    throw e;
  }
  const row = rows && rows[0] ? rows[0] : null;
  if (!row) {
    await dummyPasswordCheck(password);
    return { error: "not_found" as const };
  }
  const user = mapUser(row);
  if (!user) {
    console.error("[auth] users row not mapped keys=" + Object.keys(row).join(","));
    throw new Error("AUTH_MAP");
  }
  if (!user.active) return { error: "inactive" as const };
  const pwOk = row.pw_ok;
  const cryptOk = pwOk === true || pwOk === "t" || pwOk === "true";
  if (cryptOk) return { user: user };
  const jsOk = await verifyPassword(password, user.password_hash);
  if (!jsOk) return { error: "bad_password" as const };
  return { user: user };
}

export async function probeLogin(username: string, password: string) {
  const sql = getSql();
  let count = 0;
  try {
    const c = await sql`SELECT COUNT(*)::int AS n FROM public.users`;
    count = Number(c && c[0] && (c[0] as { n?: number }).n) || 0;
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "";
    console.error("[auth] probe users failed", msg);
    throw new Error("AUTH_DB");
  }
  const auth = await authenticateUser(username, password);
  if (auth.user) return { error: null as string | null, user: auth.user, count: count };
  return { error: auth.error || "invalid", count: count };
}

export async function listMembershipTenants(userId: string): Promise<MembershipTenant[]> {
  const sql = getSql();
  const rows = await sql`
    SELECT t.id, t.name, t.company_tag, t.active, m.role
    FROM public.memberships m
    INNER JOIN public.tenants t ON t.id = m.tenant_id
    WHERE CAST(m.user_id AS text) = ${userId}
      AND t.active IS TRUE
      AND t.deleted_at IS NULL
    ORDER BY t.name
  `;
  const tabsByTenant = await loadMembershipAllowedTabsByUser(userId);
  const out: MembershipTenant[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i] as Record<string, unknown>;
    const tenant = mapTenant(row);
    if (!tenant) continue;
    out.push({
      tenantId: tenant.id,
      tenantName: tenant.name,
      tenantCompanyTag: tenant.company_tag,
      role: parseMembershipRole(row.role),
      allowedTabs: Object.prototype.hasOwnProperty.call(tabsByTenant, tenant.id)
        ? tabsByTenant[tenant.id]
        : null,
    });
  }
  return out;
}

export async function listActiveTenants(): Promise<TenantRow[]> {
  const sql = getSql();
  const rows = await sql`
    SELECT * FROM public.tenants
    WHERE active IS TRUE
      AND deleted_at IS NULL
    ORDER BY name
  `;
  const out: TenantRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    const tenant = mapTenant(rows[i] as Record<string, unknown>);
    if (tenant) out.push(tenant);
  }
  return out;
}

export async function findActiveTenantById(tenantId: string) {
  const id = str(tenantId);
  if (!id) return null;
  const sql = getSql();
  const rows = await sql`
    SELECT * FROM public.tenants
    WHERE id = ${id}::uuid
      AND active IS TRUE
      AND deleted_at IS NULL
    LIMIT 1
  `;
  return mapTenant((rows && rows[0]) as Record<string, unknown>);
}

export async function userCanActivateTenant(opts: {
  userId: string;
  isMaster: boolean;
  tenantId: string;
}) {
  const tenant = await findActiveTenantById(opts.tenantId);
  if (!tenant) return null;
  if (opts.isMaster) return tenant;
  const memberships = await listMembershipTenants(opts.userId);
  for (let i = 0; i < memberships.length; i++) {
    if (memberships[i].tenantId === tenant.id) return tenant;
  }
  return null;
}

/**
 * Membership-filtered tenants the signed-in user may activate.
 * Join-table SQL stays here. The left-rail filter calls `listTenantsForUser`
 * in `listTenantsForUser.ts` (does not query memberships itself). Coder 3: keep
 * feeding this function from user↔tenant memberships.
 */
export async function pickableTenantsForUser(opts: { userId: string; isMaster: boolean }) {
  if (opts.isMaster) return listActiveTenants();
  const memberships = await listMembershipTenants(opts.userId);
  const out: TenantRow[] = [];
  for (let i = 0; i < memberships.length; i++) {
    out.push({
      id: memberships[i].tenantId,
      name: memberships[i].tenantName,
      slug: null,
      company_tag: memberships[i].tenantCompanyTag,
      active: true,
    });
  }
  return out;
}

/** Membership-filtered tenants for session.user.tenants and GET /api/auth/tenants. */
export async function listSessionTenantsForUser(opts: {
  userId: string;
  isMaster: boolean;
}): Promise<SessionTenantOpt[]> {
  const rows = await pickableTenantsForUser(opts);
  return sessionTenantsFromRows(rows);
}

async function requireActiveTenantIds(tenantIds: string[]) {
  const ids = uniqueStringIds(tenantIds);
  const resolved: string[] = [];
  for (let i = 0; i < ids.length; i++) {
    const tenant = await findActiveTenantById(ids[i]);
    if (!tenant) throw clientError(404, "Tenant not found or inactive");
    resolved.push(tenant.id);
  }
  return resolved;
}

export type ListedUser = {
  id: string;
  username: string;
  active: boolean;
  isMaster: boolean;
  email: string | null;
  memberships: MembershipTenant[];
};

export async function listUsersWithMemberships(): Promise<ListedUser[]> {
  const sql = getSql();
  const userRows = await sql`
    SELECT * FROM public.users
    ORDER BY username
  `;
  const memRows = await sql`
    SELECT m.user_id, m.role, t.id as tenant_id, t.name as tenant_name, t.company_tag
    FROM public.memberships m
    INNER JOIN public.tenants t ON t.id = m.tenant_id
    WHERE t.deleted_at IS NULL
    ORDER BY t.name
  `;
  const tabsByUser = await loadAllMembershipAllowedTabs();
  const byUser: Record<string, MembershipTenant[]> = {};
  for (let i = 0; i < memRows.length; i++) {
    const row = memRows[i] as Record<string, unknown>;
    const userId = str(row.user_id);
    if (!userId) continue;
    if (!byUser[userId]) byUser[userId] = [];
    const tenantId = str(row.tenant_id);
    const userTabs = tabsByUser[userId] || {};
    byUser[userId].push({
      tenantId: tenantId,
      tenantName: str(row.tenant_name),
      tenantCompanyTag: str(row.company_tag),
      role: parseMembershipRole(row.role),
      allowedTabs: Object.prototype.hasOwnProperty.call(userTabs, tenantId) ? userTabs[tenantId] : null,
    });
  }
  const out: ListedUser[] = [];
  for (let i = 0; i < userRows.length; i++) {
    const user = mapUser(userRows[i] as Record<string, unknown>);
    if (!user) continue;
    out.push({
      id: user.id,
      username: user.username,
      active: user.active,
      isMaster: user.is_master,
      email: user.email,
      memberships: byUser[user.id] || [],
    });
  }
  return out;
}

export async function listUsernamesInTenant(tenantId: string): Promise<{ id: string; username: string }[]> {
  const id = str(tenantId);
  if (!id) return [];
  const sql = getSql();
  const rows = await sql`
    SELECT DISTINCT u.id, u.username
    FROM public.users u
    INNER JOIN public.memberships m ON m.user_id = u.id
    WHERE m.tenant_id = ${id}::uuid
    ORDER BY u.username
  `;
  const out: { id: string; username: string }[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i] as Record<string, unknown>;
    const userId = str(row.id);
    const username = str(row.username);
    if (!userId || !username) continue;
    out.push({ id: userId, username: username });
  }
  return out;
}

export async function countActiveMasters() {
  const sql = getSql();
  const rows = await sql`
    SELECT COUNT(*)::int as n
    FROM public.users
    WHERE is_master IS TRUE AND active IS TRUE
  `;
  return Number((rows && rows[0] && (rows[0] as { n?: number }).n) || 0);
}

export async function createUser(opts: {
  username: string;
  password: string;
  isMaster: boolean;
  tenantIds: string[];
  role?: string;
  allowedTabs?: string[] | null;
  email?: unknown;
}) {
  const username = str(opts.username);
  if (!username) throw clientError(400, "Username is required");
  if (!str(opts.password)) throw clientError(400, "Password is required");
  const email = opts.email === undefined ? null : normalizeUserEmail(opts.email);
  const existing = await findUserByUsername(username);
  if (existing) throw clientError(400, "Username already exists");
  const passwordHash = await hashPassword(opts.password);
  const sql = getSql();
  let rows: Record<string, unknown>[];
  try {
    if (email) {
      if (!sql || typeof sql.transaction !== "function") {
        throw new Error("sql.transaction is required");
      }
      const isMasterInt = opts.isMaster ? 1 : 0;
      const results = await sql.transaction([
        sql`SELECT pg_advisory_xact_lock(hashtext(('email:' || ${email}::text)))`,
        sql`
          /* user_email_create_commit */
          WITH taken AS (
            SELECT CASE
              WHEN EXISTS (
                SELECT 1
                FROM public.users other
                WHERE LOWER(BTRIM(other.email)) = ${email}::text
              ) THEN 1
              ELSE 0
            END AS collision_int
          ),
          ins AS (
            INSERT INTO public.users (username, password_hash, is_master, active, email)
            SELECT ${username}::text, ${passwordHash}::text, ${isMasterInt}::int = 1, TRUE, ${email}::text
            FROM taken
            WHERE taken.collision_int = 0
            RETURNING id
          )
          SELECT
            (SELECT collision_int FROM taken) AS collision_int,
            (SELECT id FROM ins) AS inserted_id
        `,
      ]);
      const commitRows = Array.isArray(results) ? results[results.length - 1] : results;
      const commitRow = firstRow(commitRows);
      if (commitRow && flagHit(commitRow.collision_int)) throw new UserEmailError(409, USER_EMAIL_IN_USE);
      const insertedId = commitRow && commitRow.inserted_id ? String(commitRow.inserted_id) : "";
      if (!insertedId) throw new Error("Failed to create user");
      const created = await findUserById(insertedId);
      if (!created) throw new Error("Failed to create user");
      await replaceMemberships(created.id, opts.tenantIds, opts.role, opts.allowedTabs);
      return created;
    } else {
      rows = (await sql`
        INSERT INTO public.users (username, password_hash, is_master, active, email)
        VALUES (${username}, ${passwordHash}, ${!!opts.isMaster}, TRUE, ${email})
        RETURNING *
      `) as Record<string, unknown>[];
    }
  } catch (e: any) {
    if (e instanceof UserEmailError) throw e;
    const msg = e && e.message ? String(e.message).toLowerCase() : "";
    if (msg.indexOf("duplicate") >= 0 || msg.indexOf("unique") >= 0) {
      if (email && msg.indexOf("email") >= 0) throw new UserEmailError(409, USER_EMAIL_IN_USE);
      throw clientError(400, "Username already exists");
    }
    throw e;
  }
  const user = mapUser((rows && rows[0]) as Record<string, unknown>);
  if (!user) throw new Error("Failed to create user");
  await replaceMemberships(user.id, opts.tenantIds, opts.role, opts.allowedTabs);
  return user;
}

/** Tenant end-user: never master, one or more memberships, persisted membership.role. */
export async function createEndUser(opts: {
  username: string;
  password: string;
  tenantId?: string;
  tenantIds?: string[];
  role?: string;
  allowedTabs?: string[] | null;
  email?: unknown;
}) {
  const tenantIds = await requireActiveTenantIds(
    collectTenantIds({ tenantId: opts.tenantId, tenantIds: opts.tenantIds })
  );
  if (tenantIds.length === 0) throw clientError(400, "At least one tenant is required");
  const rawRole = str(opts.role).toLowerCase();
  if (rawRole && !isMembershipRole(rawRole)) {
    throw clientError(400, "Invalid permission role");
  }
  const role = rawRole ? rawRole : DEFAULT_MEMBERSHIP_ROLE;
  return createUser({
    username: opts.username,
    password: opts.password,
    isMaster: false,
    tenantIds: tenantIds,
    role: role,
    allowedTabs: opts.allowedTabs,
    email: opts.email,
  });
}

function firstRow(rows: unknown): Record<string, unknown> | null {
  if (!Array.isArray(rows) || !rows[0] || typeof rows[0] !== "object") return null;
  return rows[0] as Record<string, unknown>;
}

function flagHit(value: unknown): boolean {
  if (value === true || value === "t" || value === "true" || value === "T") return true;
  const n = Number(value);
  return Number.isFinite(n) && n >= 1;
}

/** True when another row already holds this normalized address. No DDL. */
export async function otherUserOwnsEmail(userId: string, email: string | null) {
  const id = str(userId);
  const normalized = storedUserEmail(email);
  if (!id || !normalized) return false;
  const sql = getSql();
  const rows = await sql`
    SELECT 1
    FROM public.users
    WHERE id <> ${id}::uuid
      AND LOWER(BTRIM(email)) = ${normalized}::text
    LIMIT 1
  `;
  return !!(rows && rows[0]);
}

/** Ask Mike Admin / user master — write users.email (already on prod; no DDL). */
export async function setUserEmail(userId: string, email: unknown) {
  const user = await findUserById(userId);
  if (!user) throw clientError(404, "User not found");
  const normalized = normalizeUserEmail(email);
  const sql = getSql();
  if (!sql || typeof sql.transaction !== "function") {
    throw new Error("sql.transaction is required");
  }
  const queries = [
    sql`SELECT pg_advisory_xact_lock(${SELF_EMAIL_LOCK_NS}::int, hashtext(${user.id}::text))`,
  ];
  if (normalized) {
    queries.push(sql`SELECT pg_advisory_xact_lock(hashtext(('email:' || ${normalized}::text)))`);
  }
  queries.push(sql`
    /* user_email_admin_commit */
    WITH locked AS MATERIALIZED (
      SELECT
        id,
        NULLIF(LOWER(BTRIM(COALESCE(email, ''))), '') AS before_email
      FROM public.users
      WHERE id = ${user.id}::uuid
      FOR UPDATE
    ),
    taken AS (
      SELECT CASE
        WHEN ${normalized}::text IS NULL THEN 0
        WHEN (SELECT before_email FROM locked) IS NOT DISTINCT FROM ${normalized}::text THEN 0
        WHEN EXISTS (
          SELECT 1
          FROM public.users other
          WHERE other.id <> ${user.id}::uuid
            AND LOWER(BTRIM(other.email)) = ${normalized}::text
        ) THEN 1
        ELSE 0
      END AS collision_int
    ),
    upd AS (
      UPDATE public.users
      SET email = ${normalized}::text
      FROM taken
      WHERE public.users.id = ${user.id}::uuid
        AND taken.collision_int = 0
      RETURNING public.users.id
    )
    SELECT
      (SELECT COUNT(*)::int FROM locked) AS locked_n,
      (SELECT collision_int FROM taken) AS collision_int,
      (SELECT id FROM upd) AS updated_id
  `);
  const results = await sql.transaction(queries);
  const rows = Array.isArray(results) ? results[results.length - 1] : results;
  const row = firstRow(rows);
  if (!row || !flagHit(row.locked_n)) throw clientError(404, "User not found");
  if (flagHit(row.collision_int)) throw new UserEmailError(409, USER_EMAIL_IN_USE);
  if (!row.updated_id) throw new Error("Failed to save email");
  if (storedUserEmail(user.email) !== normalized) clearEmailSessionKeepCache(user.id);
  return findUserById(user.id);
}

/** Master-only email write. Non-master is 403. */
export async function resolveAdminUserEmailWrite(opts: { actorIsMaster: boolean; email: unknown }) {
  return decideUserEmailWrite({
    actorIsMaster: !!opts.actorIsMaster,
    email: opts.email,
  });
}

export async function setUserActive(userId: string, active: boolean) {
  const user = await findUserById(userId);
  if (!user) throw clientError(404, "User not found");
  if (!active && user.username.toLowerCase() === "master") {
    throw clientError(400, "The seeded master user cannot be deactivated");
  }
  if (!active && user.is_master) {
    const n = await countActiveMasters();
    if (n <= 1) throw clientError(400, "Cannot deactivate the last master user");
  }
  const sql = getSql();
  await sql`
    UPDATE public.users
    SET active = ${!!active}
    WHERE id = ${user.id}::uuid
  `;
  return findUserById(user.id);
}

export async function replaceMemberships(
  userId: string,
  tenantIds: string[],
  role?: string,
  allowedTabs?: string[] | null
) {
  const sql = getSql();
  const membershipRole = parseMembershipRole(role, DEFAULT_MEMBERSHIP_ROLE);
  const existing = await listMembershipTenants(userId);
  const plan = planMembershipReplace({
    existing: existing,
    nextTenantIds: tenantIds,
    newRole: membershipRole,
  });
  await sql`DELETE FROM public.memberships WHERE user_id = ${userId}::uuid`;
  for (let i = 0; i < plan.length; i++) {
    const item = plan[i];
    const tenant = await findActiveTenantById(item.tenantId);
    if (!tenant) continue;
    await sql`
      INSERT INTO public.memberships (user_id, tenant_id, role)
      VALUES (${userId}::uuid, ${tenant.id}::uuid, ${item.role})
    `;
    if (item.isNew && allowedTabs !== undefined) {
      await setMembershipAllowedTabs(userId, tenant.id, allowedTabs);
    }
  }
  await pruneMembershipAllowedTabs(userId);
}

export async function setEndUserMemberships(
  userId: string,
  tenantIds: string[],
  role?: string,
  allowedTabs?: string[] | null
) {
  const user = await findUserById(userId);
  if (!user) throw clientError(404, "User not found");
  assertManageableEndUser(user);
  const resolved = await requireActiveTenantIds(tenantIds);
  if (resolved.length === 0) throw clientError(400, "At least one tenant is required");
  await replaceMemberships(user.id, resolved, role, allowedTabs);
  return listMembershipTenants(user.id);
}

function assertManageableEndUser(user: AuthUserRow) {
  if (user.is_master || user.username.toLowerCase() === "master") {
    throw clientError(400, "Master users cannot be changed here");
  }
}

export async function setEndUserActive(userId: string, active: boolean) {
  const user = await findUserById(userId);
  if (!user) throw clientError(404, "User not found");
  assertManageableEndUser(user);
  return setUserActive(user.id, active);
}

export async function setEndUserPassword(userId: string, password: string) {
  const user = await findUserById(userId);
  if (!user) throw clientError(404, "User not found");
  assertManageableEndUser(user);
  if (!str(password)) throw clientError(400, "Password is required");
  const passwordHash = await hashPassword(password);
  const sql = getSql();
  await sql`
    UPDATE public.users
    SET password_hash = ${passwordHash}
    WHERE id = ${user.id}::uuid
  `;
  return user;
}

export async function setEndUserAllowedTabs(userId: string, tenantId: string, allowedTabs: string[] | null) {
  const user = await findUserById(userId);
  if (!user) throw clientError(404, "User not found");
  assertManageableEndUser(user);
  return setUserAllowedTabs(user.id, tenantId, allowedTabs);
}

/** Ask Mike Admin User master — password reset for any user, including masters. */
export async function setUserPassword(userId: string, password: string) {
  const user = await findUserById(userId);
  if (!user) throw clientError(404, "User not found");
  if (!str(password)) throw clientError(400, "Password is required");
  const passwordHash = await hashPassword(password);
  const sql = getSql();
  await sql`
    UPDATE public.users
    SET password_hash = ${passwordHash}
    WHERE id = ${user.id}::uuid
  `;
  return user;
}

export async function setUserMasterFlag(userId: string, isMaster: boolean) {
  const user = await findUserById(userId);
  if (!user) throw clientError(404, "User not found");
  if (!isMaster && user.username.toLowerCase() === "master") {
    throw clientError(400, "The seeded master user cannot lose master");
  }
  if (!isMaster && user.is_master) {
    const n = await countActiveMasters();
    if (n <= 1 && user.active) throw clientError(400, "Cannot remove the last master user");
  }
  const sql = getSql();
  await sql`
    UPDATE public.users
    SET is_master = ${!!isMaster}
    WHERE id = ${user.id}::uuid
  `;
  return findUserById(user.id);
}

export async function setUserAllowedTabs(userId: string, tenantId: string, allowedTabs: string[] | null) {
  const user = await findUserById(userId);
  if (!user) throw clientError(404, "User not found");
  const memberships = await listMembershipTenants(user.id);
  if (memberships.length === 0) throw clientError(400, "User has no tenant membership");
  const wanted = str(tenantId);
  let matched: MembershipTenant | null = null;
  if (wanted) {
    for (let i = 0; i < memberships.length; i++) {
      if (memberships[i].tenantId === wanted) {
        matched = memberships[i];
        break;
      }
    }
    if (!matched) throw clientError(400, "User is not a member of that tenant");
  } else if (memberships.length === 1) {
    matched = memberships[0];
  } else {
    throw clientError(400, "tenantId is required when the user has multiple memberships");
  }
  await setMembershipAllowedTabs(user.id, matched.tenantId, allowedTabs);
  return matched.tenantId;
}

export type MembershipWriteItem = {
  tenantId: string;
  role?: string;
  allowedTabs?: string[] | null;
};

/** Existing memberships whose tenant is inactive or missing. */
export async function listInactiveMembershipTenantIds(userId: string): Promise<string[]> {
  const id = str(userId);
  if (!id) return [];
  const sql = getSql();
  const keptRows = await sql`
    SELECT m.tenant_id::text AS tenant_id
    FROM public.memberships m
    LEFT JOIN public.tenants t ON t.id = m.tenant_id
    WHERE m.user_id = ${id}::uuid
      AND t.active IS NOT TRUE
      AND t.deleted_at IS NULL
  `;
  const keptInactive: Record<string, boolean> = {};
  const keptIds: string[] = [];
  for (let i = 0; i < keptRows.length; i++) {
    const tid = str((keptRows[i] as { tenant_id?: unknown }).tenant_id);
    if (tid && !keptInactive[tid]) {
      keptInactive[tid] = true;
      keptIds.push(tid);
    }
  }
  return keptIds;
}

/**
 * Ask Mike Admin membership write. Keeps existing roles when omitted,
 * applies per-tenant role + optional tab grants. No new tables.
 */
export async function replaceMembershipsDetailed(userId: string, items: MembershipWriteItem[]) {
  const user = await findUserById(userId);
  if (!user) throw clientError(404, "User not found");
  const sql = getSql();
  const existing = await listMembershipTenants(user.id);
  const existingById: Record<string, MembershipTenant> = {};
  for (let i = 0; i < existing.length; i++) existingById[existing[i].tenantId] = existing[i];
  // Existing memberships in tenants that are now inactive (or missing) are kept untouched:
  // not re-validated, not deleted, role and tab grants unchanged.
  // Soft-deleted tenants are not kept — Delete tenant already removed those rows.
  const keptIds = await listInactiveMembershipTenantIds(user.id);
  const keptInactive: Record<string, boolean> = {};
  for (let i = 0; i < keptIds.length; i++) keptInactive[keptIds[i]] = true;
  const resolved: { tenantId: string; role: MembershipRole; allowedTabs?: string[] | null }[] = [];
  for (let i = 0; i < items.length; i++) {
    if (keptInactive[str(items[i].tenantId)]) continue;
    const tenant = await findActiveTenantById(items[i].tenantId);
    if (!tenant) throw clientError(404, "Tenant not found or inactive");
    const prev = existingById[tenant.id];
    const rawRole = str(items[i].role).toLowerCase();
    if (rawRole && !isMembershipRole(rawRole)) throw clientError(400, "Invalid permission role");
    const role = rawRole
      ? parseMembershipRole(rawRole)
      : prev
        ? prev.role
        : DEFAULT_MEMBERSHIP_ROLE;
    resolved.push({
      tenantId: tenant.id,
      role: role,
      allowedTabs: items[i].allowedTabs,
    });
  }
  await sql`
    DELETE FROM public.memberships
    WHERE user_id = ${user.id}::uuid
      AND NOT (tenant_id::text = ANY(${keptIds}::text[]))
  `;
  for (let i = 0; i < resolved.length; i++) {
    const item = resolved[i];
    await sql`
      INSERT INTO public.memberships (user_id, tenant_id, role)
      VALUES (${user.id}::uuid, ${item.tenantId}::uuid, ${item.role})
    `;
    if (item.allowedTabs !== undefined) {
      await setMembershipAllowedTabs(user.id, item.tenantId, item.allowedTabs);
    }
  }
  await pruneMembershipAllowedTabs(user.id);
  return listMembershipTenants(user.id);
}
