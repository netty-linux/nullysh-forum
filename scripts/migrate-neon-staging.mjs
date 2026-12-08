import { readFile } from "node:fs/promises";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import pg from "pg";

const url = new URL(process.env.NEON_STAGING_MIGRATION_URL ?? "");
if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname.endsWith(".neon.tech") ||
    url.pathname !== "/nullysh_forum_staging" || url.searchParams.get("sslmode") !== "verify-full") {
  throw new Error("Use the dedicated Neon staging database with sslmode=verify-full");
}
const secret = process.env.NEON_STAGING_AUTH_SECRET;
if (!secret || secret.length < 32) throw new Error("Configure the staging auth secret before migrating");
const pool = new pg.Pool({ connectionString: url.href, max: 1, connectionTimeoutMillis: 5000 });
try {
  const auth = betterAuth({ database: pool, secret, baseURL: "https://staging.invalid" });
  await (await getMigrations(auth.options)).runMigrations();
  await pool.query(await readFile(new URL("../src/lib/server/neon/feed.sql", import.meta.url), "utf8"));
  console.log("Neon staging migrations applied.");
} finally {
  await pool.end();
}
