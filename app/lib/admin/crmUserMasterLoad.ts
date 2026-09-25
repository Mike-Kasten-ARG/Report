import { CRM_USER_ROLES } from "../auth/crmRoles";
import { nteCompanyTagForBook } from "../auth/crmRoles";
import {
  describeMappingBook,
  planUserMappings,
  type CrmSalesmanMapping,
  type InformSlsmanOpt,
} from "../auth/crmSalesmanAdmin";
import {
  loadAvailableInformSlsman,
  loadTenantCrmSalesmanRows,
  replaceUserCrmSalesman,
} from "../auth/crmSalesmanAdminStore";
import { userVisibleOnCrmTenant } from "../auth/crmUserAccess";
import {
  backfillCrmUserAccess,
  ensureCrmUserAccessSchema,
  loadCrmUserAccessEnabled,
  loadCrmUserAccessForTenant,
  upsertCrmUserAccess,
} from "../auth/crmUserAccessStore";
import { isForcedDemoUsername } from "../demo/forceFlag";
import { loadTenantProductFlags } from "../auth/productAccessStore";
import { findActiveTenantById, findUserById, listActiveTenants, listUsersWithMemberships, type ListedUser } from "../auth/users";
import { bookFromMappings, crmAccessOnForRow, filterCrmUsersForTenant, serializeCrmUserMasterRow } from "./crmUserMaster";
import { serializeTenants } from "./userMasterLoad";

export function crmUserMasterCatalog() {
  return {
    crmRoles: CRM_USER_ROLES,
  };
}

export async function ensureCrmUserMasterReady() {
  const schema = await ensureCrmUserAccessSchema();
  const backfill = schema ? await backfillCrmUserAccess() : { inserted: 0, skippedExisting: 0, demoBookInserted: 0 };
  return { schema: schema, backfill: backfill };
}

function mappingsForUser(mappings: CrmSalesmanMapping[], userId: string) {
  const mine: CrmSalesmanMapping[] = [];
  for (let i = 0; i < mappings.length; i++) {
    if (mappings[i].userId === userId) mine.push(mappings[i]);
  }
  return mine;
}

export async function loadCrmUserMasterList(tenantId: string) {
  const tid = String(tenantId || "").trim();
  if (!tid) throw new Error("tenantId is required");
  const tenant = await findActiveTenantById(tid);
  if (!tenant) throw new Error("Tenant not found");
  await ensureCrmUserMasterReady();
  const [allUsers, mappings, grants, flags, available] = await Promise.all([
    listUsersWithMemberships(),
    loadTenantCrmSalesmanRows(tenant.id),
    loadCrmUserAccessForTenant(tenant.id),
    loadTenantProductFlags(tenant.id),
    loadAvailableInformSlsman(
      nteCompanyTagForBook({ companyTag: tenant.company_tag, tenantId: tenant.id }) || tenant.company_tag
    ),
  ]);
  const visible = filterCrmUsersForTenant(allUsers, tenant.id);
  const users = visible.map(function (user) {
    const mine = mappingsForUser(mappings, user.id);
    const book = bookFromMappings(mine);
    const forceDemo = isForcedDemoUsername(user.username);
    const stored = Object.prototype.hasOwnProperty.call(grants, user.id) ? grants[user.id] : null;
    const granted = crmAccessOnForRow({
      enabled: stored,
      tenantCrm: flags.crm,
      isMaster: user.isMaster,
      forceDemo: forceDemo,
    });
    return serializeCrmUserMasterRow({
      id: user.id,
      username: user.username,
      active: user.active,
      isMaster: user.isMaster,
      forceDemo: forceDemo,
      enabled: stored == null ? granted : stored,
      granted: granted,
      book: book.book,
      role: book.role,
      slsmanCodes: book.slsmanCodes,
      mappings: mine,
    });
  });
  const tenants = await listActiveTenants();
  return {
    tenant: { id: tenant.id, name: tenant.name, companyTag: tenant.company_tag },
    tenants: serializeTenants(tenants),
    tenantCrm: flags.crm,
    users: users,
    availableSlsman: available,
    ...crmUserMasterCatalog(),
  };
}

export async function loadCrmUserMasterDetail(userId: string, tenantId: string) {
  const uid = String(userId || "").trim();
  const tid = String(tenantId || "").trim();
  if (!uid) throw new Error("userId is required");
  if (!tid) throw new Error("tenantId is required");
  const [listed, tenant] = await Promise.all([
    listUsersWithMemberships(),
    findActiveTenantById(tid),
  ]);
  if (!tenant) throw new Error("Tenant not found");
  let user: ListedUser | null = null;
  for (let i = 0; i < listed.length; i++) {
    if (listed[i].id === uid) {
      user = listed[i];
      break;
    }
  }
  if (!user) throw new Error("User not found");
  if (!userVisibleOnCrmTenant(user, tenant.id)) {
    throw new Error("User is not on this tenant");
  }
  await ensureCrmUserMasterReady();
  const [mappings, grant, flags, available] = await Promise.all([
    loadTenantCrmSalesmanRows(tenant.id),
    loadCrmUserAccessEnabled(user.id, tenant.id),
    loadTenantProductFlags(tenant.id),
    loadAvailableInformSlsman(
      nteCompanyTagForBook({ companyTag: tenant.company_tag, tenantId: tenant.id }) || tenant.company_tag
    ),
  ]);
  const mine = mappingsForUser(mappings, user.id);
  const book = bookFromMappings(mine);
  const forceDemo = isForcedDemoUsername(user.username);
  const granted = crmAccessOnForRow({
    enabled: grant,
    tenantCrm: flags.crm,
    isMaster: user.isMaster,
    forceDemo: forceDemo,
  });
  return {
    tenant: { id: tenant.id, name: tenant.name, companyTag: tenant.company_tag },
    tenantCrm: flags.crm,
    availableSlsman: available,
    user: serializeCrmUserMasterRow({
      id: user.id,
      username: user.username,
      active: user.active,
      isMaster: user.isMaster,
      forceDemo: forceDemo,
      enabled: grant == null ? granted : grant,
      granted: granted,
      book: book.book,
      role: book.role,
      slsmanCodes: book.slsmanCodes,
      mappings: mine,
    }),
    book: describeMappingBook(mine),
    ...crmUserMasterCatalog(),
  };
}

export async function saveCrmUserMaster(opts: {
  userId: string;
  tenantId: string;
  enabled?: unknown;
  role?: unknown;
  slsmanCodes?: unknown;
}) {
  const uid = String(opts.userId || "").trim();
  const tid = String(opts.tenantId || "").trim();
  if (!uid || !tid) throw new Error("userId and tenantId are required");
  const existing = await findUserById(uid);
  if (!existing) throw new Error("User not found");
  const tenant = await findActiveTenantById(tid);
  if (!tenant) throw new Error("Tenant not found");
  const listed = await listUsersWithMemberships();
  let found: ListedUser | null = null;
  for (let i = 0; i < listed.length; i++) {
    if (listed[i].id === uid) {
      found = listed[i];
      break;
    }
  }
  if (!found || !userVisibleOnCrmTenant(found, tid)) {
    throw new Error("User is not on this tenant");
  }
  await ensureCrmUserMasterReady();
  if (typeof opts.enabled === "boolean") {
    await upsertCrmUserAccess({ userId: uid, tenantId: tid, enabled: opts.enabled });
  }
  let book = null as Awaited<ReturnType<typeof replaceUserCrmSalesman>> | null;
  if (opts.role != null) {
    const codes = Array.isArray(opts.slsmanCodes) ? opts.slsmanCodes : [];
    const role = String(opts.role || "").trim();
    const skipEmptySalesperson = role === "salesperson" && !codes.length;
    if (!skipEmptySalesperson) {
      book = await saveUserCrmBook({
        userId: uid,
        tenantId: tid,
        role: opts.role,
        slsmanCodes: opts.slsmanCodes,
      });
    }
  }
  const detail = await loadCrmUserMasterDetail(uid, tid);
  return { ok: true, savedBook: book, ...detail };
}

export async function saveUserCrmBook(opts: {
  userId: string;
  tenantId: string;
  role: unknown;
  slsmanCodes?: unknown;
}) {
  const tenant = await findActiveTenantById(opts.tenantId);
  const companyTag =
    nteCompanyTagForBook({
      companyTag: tenant ? tenant.company_tag : null,
      tenantId: opts.tenantId,
    }) ||
    (tenant ? tenant.company_tag : "") ||
    "";
  const available = await loadAvailableInformSlsman(companyTag);
  const availableKeys: string[] = [];
  if (!available.length) {
    const rows = await loadTenantCrmSalesmanRows(opts.tenantId);
    for (let i = 0; i < rows.length; i++) availableKeys.push(rows[i].slsman);
  }
  for (let i = 0; i < available.length; i++) availableKeys.push(available[i].slsman);
  const planned = planUserMappings({
    role: opts.role,
    slsmanCodes: opts.slsmanCodes,
    availableSlsman: availableKeys,
  });
  if (!planned.ok) throw new Error(planned.error);
  return replaceUserCrmSalesman({
    userId: opts.userId,
    tenantId: opts.tenantId,
    rows: planned.rows,
  });
}

export type { InformSlsmanOpt };
