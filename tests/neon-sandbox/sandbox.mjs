import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import pg from "pg";

export async function openSandbox({ origin, databaseUrl, google, maxConnections = 1, secret = randomBytes(32).toString("hex") }) {
  let engine;
  let socket;
  let databaseOptions = { connectionString: databaseUrl, max: maxConnections };

  if (databaseUrl) {
    const url = new URL(databaseUrl);
    if (!["postgres:", "postgresql:"].includes(url.protocol) ||
        !url.hostname.endsWith(".neon.tech") || url.pathname !== "/nullysh_sandbox" ||
        url.searchParams.get("sslmode") !== "verify-full") {
      throw new Error("Use apenas um banco Neon dedicado chamado nullysh_sandbox com sslmode=verify-full.");
    }
  } else {
    engine = await PGlite.create();
    socket = new PGLiteSocketServer({ db: engine, host: "127.0.0.1", port: 0 });
    await socket.start();
    databaseOptions = {
      host: "127.0.0.1", port: Number(socket.getServerConn().split(":").at(-1)),
      user: "postgres", database: "postgres", max: 1,
    };
  }

  const pool = new pg.Pool(databaseOptions);
  const close = async () => {
    await pool.end();
    await socket?.stop();
    await engine?.close();
  };

  try {
    const auth = betterAuth({
      database: pool,
      baseURL: origin,
      secret,
      advanced: { cookiePrefix: "nullysh-sandbox" },
      account: { accountLinking: { enabled: false } },
      socialProviders: google ? { google } : {},
    });
    const migration = await getMigrations(auth.options);
    await migration.runMigrations();
    await pool.query(await readFile(new URL("../../src/lib/server/neon/feed.sql", import.meta.url), "utf8"));
    await pool.query(await readFile(new URL("../../src/lib/server/neon/profile.sql", import.meta.url), "utf8"));
    await pool.query(await readFile(new URL("../../src/lib/server/neon/profile-privacy.sql", import.meta.url), "utf8"));
    await pool.query(await readFile(new URL("../../src/lib/server/neon/post-media.sql", import.meta.url), "utf8"));
    await pool.query(await readFile(new URL("./feed.sql", import.meta.url), "utf8"));
    return { auth, pool, close };
  } catch (error) {
    await close();
    throw error;
  }
}

export { readFeed, readNotifications, readNotificationDestination, markNotificationsRead, clearNotificationHistory, publishPost, interactWithPost } from "../../src/lib/server/neon/feed.mjs";
