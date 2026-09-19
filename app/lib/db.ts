import { neon } from "@neondatabase/serverless";

export { parseYearMonth } from "./parseYearMonth";

export function getSql() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set");
  }
  return neon(url);
}
