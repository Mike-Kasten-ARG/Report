import { getCrmSql } from "./db";
import { CRM_MAILBOX_TABLE, type CrmMailboxProvider } from "./mailboxModel";
import { requireCrmTable, wrapCrmDb } from "./schemaErrors";

export type CrmMailboxConnection = {
  id: string;
  tenantId: string;
  userId: string;
  provider: CrmMailboxProvider;
  email: string;
  lastSyncAt: string;
  lastError: string;
};

async function queryRows(sql: any, text: string, params: unknown[] = []): Promise<Record<string, unknown>[]> {
  const result = typeof sql.query === "function" ? await sql.query(text, params) : await sql(text, params);
  if (Array.isArray(result)) return result as Record<string, unknown>[];
  if (result && Array.isArray(result.rows)) return result.rows as Record<string, unknown>[];
  return [];
}

async function ensureMailboxTable(sql: any) {
  await requireCrmTable(sql, "crm_mailbox_connection", "SELECT, INSERT, UPDATE, DELETE");
}

export async function listMailboxConnections(tenantId: string, userId: string): Promise<CrmMailboxConnection[]> {
  return wrapCrmDb(CRM_MAILBOX_TABLE, "SELECT, INSERT, UPDATE, DELETE", async function () {
    const sql = getCrmSql();
    await ensureMailboxTable(sql);
    const rows = await queryRows(
      sql,
      `SELECT id::text, provider, email, last_sync_at, last_error
       FROM ${CRM_MAILBOX_TABLE}
       WHERE tenant_id::text = $1 AND user_id = $2
       ORDER BY provider`,
      [tenantId, userId]
    );
    return rows.map(function (row) {
      return {
        id: String(row.id || ""),
        tenantId: tenantId,
        userId: userId,
        provider: String(row.provider || "") === "microsoft" ? "microsoft" : "google",
        email: String(row.email || ""),
        lastSyncAt: row.last_sync_at ? String(row.last_sync_at) : "",
        lastError: String(row.last_error || ""),
      };
    });
  });
}

export async function saveMailboxConnection(input: {
  tenantId: string;
  userId: string;
  provider: CrmMailboxProvider;
  email?: string;
  accessToken: string;
  refreshToken?: string;
  expiresAt?: string;
}): Promise<void> {
  return wrapCrmDb(CRM_MAILBOX_TABLE, "SELECT, INSERT, UPDATE, DELETE", async function () {
    const sql = getCrmSql();
    await ensureMailboxTable(sql);
    const existing = await queryRows(
      sql,
      `SELECT id::text FROM ${CRM_MAILBOX_TABLE} WHERE tenant_id::text = $1 AND user_id = $2 AND provider = $3 LIMIT 1`,
      [input.tenantId, input.userId, input.provider]
    );
    if (existing[0] && existing[0].id) {
      await queryRows(
        sql,
        `UPDATE ${CRM_MAILBOX_TABLE}
         SET email = $1, access_token = $2, refresh_token = COALESCE($3, refresh_token),
             expires_at = $4, last_error = NULL, updated_at = now()
         WHERE id::text = $5`,
        [input.email || "", input.accessToken, input.refreshToken || null, input.expiresAt || null, existing[0].id]
      );
      return;
    }
    await queryRows(
      sql,
      `INSERT INTO ${CRM_MAILBOX_TABLE}
         (tenant_id, user_id, provider, email, access_token, refresh_token, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        input.tenantId,
        input.userId,
        input.provider,
        input.email || "",
        input.accessToken,
        input.refreshToken || null,
        input.expiresAt || null,
      ]
    );
  });
}

export async function loadMailboxSecret(tenantId: string, userId: string, provider: CrmMailboxProvider): Promise<{
  accessToken: string;
  refreshToken: string;
  email: string;
} | null> {
  return wrapCrmDb(CRM_MAILBOX_TABLE, "SELECT, INSERT, UPDATE, DELETE", async function () {
    const sql = getCrmSql();
    await ensureMailboxTable(sql);
    const rows = await queryRows(
      sql,
      `SELECT email, access_token, refresh_token
       FROM ${CRM_MAILBOX_TABLE}
       WHERE tenant_id::text = $1 AND user_id = $2 AND provider = $3
       LIMIT 1`,
      [tenantId, userId, provider]
    );
    if (!rows[0] || !rows[0].access_token) return null;
    return {
      email: String(rows[0].email || ""),
      accessToken: String(rows[0].access_token || ""),
      refreshToken: String(rows[0].refresh_token || ""),
    };
  });
}

export async function markMailboxSync(tenantId: string, userId: string, provider: CrmMailboxProvider, error?: string) {
  return wrapCrmDb(CRM_MAILBOX_TABLE, "SELECT, INSERT, UPDATE, DELETE", async function () {
    const sql = getCrmSql();
    await ensureMailboxTable(sql);
    await queryRows(
      sql,
      `UPDATE ${CRM_MAILBOX_TABLE}
       SET last_sync_at = now(), last_error = $4, updated_at = now()
       WHERE tenant_id::text = $1 AND user_id = $2 AND provider = $3`,
      [tenantId, userId, provider, error || null]
    );
  });
}
