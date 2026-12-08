import { readFile } from "node:fs/promises";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import pg from "pg";

const target = process.argv[2];
const targets = {
  staging: {
    database: "nullysh_forum_staging",
    urlKey: "NEON_STAGING_MIGRATION_URL",
    secretKey: "NEON_STAGING_AUTH_SECRET",
  },
  production: {
    database: "nullysh_forum_production",
    urlKey: "NEON_PRODUCTION_MIGRATION_URL",
    secretKey: "NEON_PRODUCTION_AUTH_SECRET",
  },
};

if (target !== "staging" && target !== "production") {
  throw new Error("Select staging or production explicitly");
}

const { database, urlKey, secretKey } = targets[target];
const url = URL.parse(process.env[urlKey] ?? "");
if (!url || !["postgres:", "postgresql:"].includes(url.protocol) ||
    !url.hostname.endsWith(".neon.tech") || url.pathname !== `/${database}` ||
    url.searchParams.get("sslmode") !== "verify-full") {
  throw new Error(`Configure ${urlKey} for ${database} with sslmode=verify-full`);
}

const secret = process.env[secretKey];
if (!secret || secret.length < 32) {
  throw new Error(`Configure ${secretKey} before migrating`);
}

const pool = new pg.Pool({ connectionString: url.href, max: 1, connectionTimeoutMillis: 5000 });
try {
  const { rows: [connection] } = await pool.query("SELECT current_database() AS database");
  if (connection.database !== database) throw new Error("Connected to an unexpected database");
  const auth = betterAuth({ database: pool, secret, baseURL: "https://migration.invalid" });
  await (await getMigrations(auth.options)).runMigrations();
  await pool.query(await readFile(new URL("../src/lib/server/neon/feed.sql", import.meta.url), "utf8"));
  await pool.query(await readFile(new URL("../src/lib/server/neon/profile.sql", import.meta.url), "utf8"));
  await pool.query(await readFile(new URL("../src/lib/server/neon/profile-privacy.sql", import.meta.url), "utf8"));
  await pool.query(await readFile(new URL("../src/lib/server/neon/post-media.sql", import.meta.url), "utf8"));
  console.log(`Neon migrations applied to ${database}.`);
} finally {
  await pool.end();
}
