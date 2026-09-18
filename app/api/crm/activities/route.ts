/**
 * Alias of /api/crm/activity for mobile quick-log / Today.
 * Same GET + POST contract. Do not CREATE tables here.
 */

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export { GET, POST } from "../activity/route";
