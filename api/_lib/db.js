import { neon } from "@neondatabase/serverless";
let sql;
export function db() {
  if (!process.env.DATABASE_URL) { const e = new Error("DATABASE_URL belum dipasang di Vercel."); e.status = 503; throw e; }
  if (!sql) sql = neon(process.env.DATABASE_URL);
  return sql;
}
