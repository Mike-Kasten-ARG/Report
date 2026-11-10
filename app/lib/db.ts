import { neon } from "@neondatabase/serverless";
import { registerPgDateParser } from "./pgDate";

export { parseYearMonth } from "./parseYearMonth";

export function getSql() {
  registerPgDateParser();
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set");
  }
  return neon(url);
}
