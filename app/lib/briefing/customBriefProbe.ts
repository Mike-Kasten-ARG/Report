import { getSql } from "../db";
import { isMissingColumn } from "./customBriefShared";

let columnsReadyCache: boolean | null = null;

export function resetCustomBriefColumnsCache() {
  columnsReadyCache = null;
}

export async function customBriefColumnsReady(): Promise<boolean> {
  if (columnsReadyCache != null) return columnsReadyCache;
  const sql = getSql();
  try {
    await sql`
      SELECT custom_brief_enabled, custom_brief_prompt_ids, custom_brief_user_id
      FROM public.morning_brief_settings
      LIMIT 0
    `;
    columnsReadyCache = true;
    return true;
  } catch (e: unknown) {
    if (isMissingColumn(e)) {
      columnsReadyCache = false;
      return false;
    }
    throw e;
  }
}
