// lib/db.js — Neon PostgreSQL connection pool singleton
// Reads DATABASE_URL from environment variable
// Strips channel_binding=require because pg npm driver does not support it

const { Pool } = require("pg");

let _pool = null;

function getPool() {
  if (_pool) return _pool;

  let url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL environment variable is not set");

  // Strip channel_binding=require — pg npm driver does not support it
  url = url.replace(/[&?]channel_binding=require(&|$)/, (m, g1) => g1 ? "?" + g1 : "");

  _pool = new Pool({
    connectionString: url,
    ssl: { rejectUnauthorized: false },
    max: 5,
    idleTimeoutMillis: 15000,
    connectionTimeoutMillis: 8000,
  });

  return _pool;
}

async function query(sql, params) {
  const pool = getPool();
  const client = await pool.connect();
  try {
    return await client.query(sql, params || []);
  } finally {
    client.release();
  }
}

module.exports = { getPool, query };
