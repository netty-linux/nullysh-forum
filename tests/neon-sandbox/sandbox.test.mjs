import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { clearNotificationHistory, interactWithPost, markNotificationsRead, openSandbox, publishPost, readFeed, readNotificationDestination, readNotifications } from "./sandbox.mjs";

import { readDiscoveryPosts } from "../../src/lib/server/neon/feed.mjs";

const origin = "http://localhost:3102";

test("a política PostgreSQL limita o feed por tipo de perfil e não vaza entre sessões", async () => {
  const { pool, close } = await openSandbox({ origin, databaseUrl: process.env.NEON_SANDBOX_DATABASE_URL });
  try {
    await pool.query(`INSERT INTO sandbox_feed.profiles VALUES
      ('member', 'member', true), ('vip', 'vip', true), ('admin', 'admin', true),
      ('suspended', 'admin', false), ('fixture-author', 'member', true) ON CONFLICT (id) DO NOTHING`);
    for (const [viewer, expected] of [
      ["member", ["public"]],
      ["vip", ["public", "vip"]],
      ["admin", ["community", "public", "vip"]],
      ["suspended", []],
      ["fixture-author", ["community", "public", "vip"]],
      ["unknown", []],
      ["", []],
    ]) {
      assert.deepEqual((await readFeed(pool, viewer)).filter(post => post.entryId === post.id).map(post => post.id).filter(id => ["community", "public", "vip"].includes(id)), expected, viewer);
      assert.deepEqual((await readDiscoveryPosts(pool, viewer)).map(post => post.id), expected.includes("public") ? ["public"] : [], viewer);
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SET LOCAL ROLE nullysh_sandbox_reader");
      await assert.rejects(client.query("UPDATE sandbox_feed.posts SET vip_only = false"), { code: "42501" });
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  } finally {
    await close();
  }
});

test("Better Auth prepara o Google com PKCE e destino /app", async () => {
  const { auth, close } = await openSandbox({
    origin, google: { clientId: "fixture.apps.googleusercontent.com", clientSecret: "fixture-client-secret" },
  });
  try {
    const response = await auth.handler(new Request(origin + "/api/auth/sign-in/social", {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ provider: "google", callbackURL: "/app" }),
    }));
    assert.equal(response.status, 200);
    const destination = new URL((await response.json()).url);
    assert.equal(destination.origin, "https://accounts.google.com");
    assert.equal(destination.searchParams.get("redirect_uri"), origin + "/api/auth/callback/google");
    assert.equal(destination.searchParams.get("code_challenge_method"), "S256");
    assert.ok(destination.searchParams.get("state"));
    assert.equal(await auth.api.getSession({ headers: new Headers() }), null);
  } finally {
    await close();
  }
});

test("a prévia rejeita conexões com outros bancos antes de iniciar", async () => {
  await assert.rejects(openSandbox({
    origin, databaseUrl: "postgres://test@example.supabase.co/postgres?sslmode=verify-full",
  }), /banco Neon dedicado/);
});

test("publicação é pública, vinculada ao autor e idempotente; contas suspensas não publicam", async () => {
  const { pool, close } = await openSandbox({ origin, databaseUrl: process.env.NEON_SANDBOX_DATABASE_URL });
  const viewer = { id: "test-publisher-" + randomUUID(), name: "Autor Sintético" };
  const suspended = { id: "test-suspended-" + randomUUID(), name: "Conta Suspensa" };
  const key = randomUUID();
  try {
    await pool.query(
      "INSERT INTO sandbox_feed.profiles (id, role, active) VALUES ($1, 'member', true), ($2, 'admin', false)",
      [viewer.id, suspended.id],
    );
    const text = "Publicação de integração · dados fictícios";
    const created = await publishPost(pool, viewer, { text: " " + text + " ", key });
    assert.equal(created.status, 201);
    assert.deepEqual(await publishPost(pool, viewer, { text, key }), created);
    const { rows } = await pool.query(
      "SELECT author_id, vip_only, community_id FROM sandbox_feed.posts WHERE id = $1",
      [created.id],
    );
    assert.deepEqual(rows, [{ author_id: viewer.id, vip_only: false, community_id: null }]);
    const feed = await readFeed(pool, viewer.id);
    const published = feed.find(post => post.id === created.id);
    assert.equal(published?.title, text);
    assert.equal(published?.authorName, viewer.name);
    assert.equal((await readFeed(pool, "")).some(post => post.id === created.id), false);
    assert.equal((await publishPost(pool, suspended, { text, key })).status, 403);
    assert.equal((await publishPost(pool, { id: "unknown", name: "Visitante" }, { text, key })).status, 403);
    assert.equal((await publishPost(pool, viewer, { text: "a".repeat(201), key })).status, 400);
    assert.equal((await publishPost(pool, viewer, { text: "  ", key })).status, 400);

    const client = await pool.connect();
    try {
      const insert = "INSERT INTO sandbox_feed.posts (id, author_id, title, author_name) VALUES ($1, $2, 'Teste', 'Autor')";
      for (const [actor, author] of [[viewer.id, "fixture-author"], [suspended.id, suspended.id]]) {
        await client.query("BEGIN");
        try {
          await client.query("SET LOCAL ROLE nullysh_sandbox_writer");
          await client.query("SELECT set_config('sandbox_feed.viewer', $1, true)", [actor]);
          await assert.rejects(client.query(insert, [randomUUID(), author]), { code: "42501" });
        } finally {
          await client.query("ROLLBACK");
        }
      }
    } finally {
      client.release();
    }
  } finally {
    try {
      await pool.query("DELETE FROM sandbox_feed.posts WHERE author_id IN ($1, $2)", [viewer.id, suspended.id]);
      await pool.query("DELETE FROM sandbox_feed.profiles WHERE id IN ($1, $2)", [viewer.id, suspended.id]);
    } finally {
      await close();
    }
  }
});
test("interações respeitam a visibilidade do post e a conta da sessão", async () => {
  const { pool, close } = await openSandbox({ origin, databaseUrl: process.env.NEON_SANDBOX_DATABASE_URL });
  const viewer = { id: "test-interaction-" + randomUUID(), name: "Pessoa Sintética" };
  const other = { id: "test-interaction-" + randomUUID(), name: "Outra Pessoa" };
  const suspended = { id: "test-interaction-" + randomUUID(), name: "Conta Suspensa" };
  const key = randomUUID();
  const text = "Comentário sintético de integração";
  try {
    await pool.query(
      "INSERT INTO sandbox_feed.profiles (id, role, active) VALUES ($1, 'member', true), ($2, 'vip', true), ($3, 'admin', false)",
      [viewer.id, other.id, suspended.id],
    );
    for (const id of ["vip", "community", "missing"]) {
      assert.equal((await interactWithPost(pool, viewer, id, "like", { liked: true })).status, 404);
      assert.equal((await interactWithPost(pool, viewer, id, "comment", { text, key })).status, 404);
    }
    assert.equal((await interactWithPost(pool, suspended, "public", "like", { liked: true })).status, 404);
    assert.equal((await interactWithPost(pool, suspended, "public", "comment", { text, key })).status, 404);
    assert.equal((await interactWithPost(pool, other, "vip", "like", { liked: true })).status, 200);
    const vipComment = await interactWithPost(pool, other, "vip", "comment", { text, key });
    assert.equal(vipComment.status, 201);
    assert.equal((await readFeed(pool, viewer.id)).some(post => post.id === "vip"), false);

    for (let attempt = 0; attempt < 2; attempt++) {
      assert.equal((await interactWithPost(pool, viewer, "public", "like", { liked: true })).status, 200);
    }
    const comment = await interactWithPost(pool, viewer, "public", "comment", { text, key });
    assert.equal(comment.status, 201);
    assert.deepEqual(await interactWithPost(pool, viewer, "public", "comment", { text, key }), comment);
    const own = (await readFeed(pool, viewer.id)).find(post => post.id === "public");
    assert.equal(own.liked, true);
    assert.equal(own.comments.filter(item => item.id === comment.id).length, 1);
    assert.equal(own.comments.find(item => item.id === comment.id).authorName, viewer.name);
    assert.equal((await interactWithPost(pool, other, "public", "like", { liked: false })).status, 200);
    assert.equal((await readFeed(pool, viewer.id)).find(post => post.id === "public").liked, true);
    assert.equal((await interactWithPost(pool, viewer, "public", "like", { liked: false })).status, 200);
    assert.equal((await readFeed(pool, viewer.id)).find(post => post.id === "public").liked, false);
    assert.equal((await interactWithPost(pool, viewer, "public", "comment", { text: " ", key })).status, 400);
  } finally {
    try {
      const fixtureIds = [[viewer.id, other.id, suspended.id]];
      await pool.query("DELETE FROM sandbox_feed.likes WHERE actor_id = ANY($1)", fixtureIds);
      await pool.query("DELETE FROM sandbox_feed.comments WHERE actor_id = ANY($1)", fixtureIds);
      await pool.query("DELETE FROM sandbox_feed.profiles WHERE id = ANY($1)", fixtureIds);
    } finally {
      await close();
    }
  }
});
test("reposts aparecem apenas para quem pode ver o original", async () => {
  const { pool, close } = await openSandbox({ origin, databaseUrl: process.env.NEON_SANDBOX_DATABASE_URL });
  const member = { id: "test-repost-" + randomUUID(), name: "Membro Sintético" };
  const vip = { id: "test-repost-" + randomUUID(), name: "VIP Sintético" };
  const admin = { id: "test-repost-" + randomUUID(), name: "Admin Sintético" };
  const suspended = { id: "test-repost-" + randomUUID(), name: "Conta Suspensa" };
  const fixtureIds = [[member.id, vip.id, admin.id, suspended.id]];
  const repost = (viewer, id, reposted = true) => interactWithPost(pool, viewer, id, "repost", { reposted });
  try {
    await pool.query(
      "INSERT INTO sandbox_feed.profiles (id, role, active) VALUES ($1, 'member', true), ($2, 'vip', true), ($3, 'admin', true), ($4, 'admin', false)",
      fixtureIds[0],
    );
    for (const id of ["vip", "community", "missing"]) {
      assert.equal((await repost(member, id)).status, 404);
    }
    assert.equal((await repost(suspended, "public")).status, 404);
    assert.equal((await repost({ id: "unknown", name: "Visitante" }, "public")).status, 404);
    assert.equal((await repost(vip, "vip")).status, 200);
    assert.equal((await repost(admin, "community")).status, 200);
    assert.equal((await repost(member, "public")).status, 200);
    assert.equal((await repost(member, "public")).status, 200);

    const memberFeed = await readFeed(pool, member.id);
    const publicRepost = memberFeed.filter(post => post.id === "public" && post.repostedBy === member.name);
    assert.equal(publicRepost.length, 1);
    assert.match(publicRepost[0].entryId, /^repost:/);
    assert.equal(publicRepost[0].title, "Publicação pública de teste");
    assert.equal(publicRepost[0].reposted, true);
    assert.equal(memberFeed.some(post => ["vip", "community"].includes(post.id)), false);
    assert.equal((await readFeed(pool, vip.id)).some(post => post.id === "vip" && post.repostedBy === vip.name), true);
    assert.equal((await readFeed(pool, vip.id)).some(post => post.id === "community"), false);
    assert.equal((await readFeed(pool, admin.id)).some(post => post.id === "community" && post.repostedBy === admin.name), true);
    assert.equal((await readFeed(pool, suspended.id)).length, 0);

    assert.equal((await repost(vip, "public", false)).status, 200);
    assert.equal((await readFeed(pool, vip.id)).some(post => post.entryId === publicRepost[0].entryId), true);
    assert.equal((await repost(member, "public", false)).status, 200);
    assert.equal((await readFeed(pool, vip.id)).some(post => post.entryId === publicRepost[0].entryId), false);
    assert.equal((await readFeed(pool, member.id)).some(post => post.entryId === "public"), true);
  } finally {
    try {
      await pool.query("DELETE FROM sandbox_feed.reposts WHERE actor_id = ANY($1)", fixtureIds);
      await pool.query("DELETE FROM sandbox_feed.profiles WHERE id = ANY($1)", fixtureIds);
    } finally {
      await close();
    }
  }
});
test("salvos são privados e revalidam a visibilidade do post original", async () => {
  const { pool, close } = await openSandbox({ origin, databaseUrl: process.env.NEON_SANDBOX_DATABASE_URL });
  const member = { id: "test-save-" + randomUUID(), name: "Membro Sintético" };
  const vip = { id: "test-save-" + randomUUID(), name: "VIP Sintético" };
  const admin = { id: "test-save-" + randomUUID(), name: "Admin Sintético" };
  const actors = [[member.id, vip.id, admin.id]];
  const save = (viewer, postId, saved = true) => interactWithPost(pool, viewer, postId, "save", { saved });
  const readSaved = (viewer) => readFeed(pool, viewer.id, true);
  try {
    await pool.query(
      "INSERT INTO sandbox_feed.profiles (id, role) VALUES ($1, 'member'), ($2, 'vip'), ($3, 'admin')", actors[0],
    );
    assert.equal((await save(member, "vip")).status, 404);
    assert.equal((await save(member, "community")).status, 404);
    assert.equal((await save(member, "public")).status, 200);
    assert.equal((await save(member, "public")).status, 200);
    assert.equal((await interactWithPost(pool, member, "public", "repost", { reposted: true })).status, 200);
    assert.deepEqual((await readSaved(member)).map(post => post.entryId), ["public"]);
    assert.equal((await readSaved(member))[0].saved, true);
    assert.equal((await readFeed(pool, vip.id)).find(post => post.entryId === "public").saved, false);
    assert.deepEqual(await readSaved(admin), []);
    assert.equal((await save(admin, "public", false)).status, 200);
    assert.deepEqual((await readSaved(member)).map(post => post.id), ["public"]);

    assert.equal((await save(vip, "vip")).status, 200);
    assert.deepEqual((await readSaved(vip)).map(post => post.id), ["vip"]);
    await pool.query("UPDATE sandbox_feed.profiles SET role = 'member' WHERE id = $1", [vip.id]);
    assert.deepEqual(await readSaved(vip), []);
    await pool.query("UPDATE sandbox_feed.profiles SET role = 'vip' WHERE id = $1", [vip.id]);
    assert.deepEqual((await readSaved(vip)).map(post => post.id), ["vip"]);
    await pool.query("UPDATE sandbox_feed.profiles SET active = false WHERE id = $1", [vip.id]);
    assert.deepEqual(await readSaved(vip), []);
    assert.equal((await save(vip, "public")).status, 404);

    assert.equal((await save(member, "public", false)).status, 200);
    assert.deepEqual(await readSaved(member), []);
    assert.equal((await readFeed(pool, member.id)).find(post => post.entryId === "public").saved, false);
  } finally {
    try {
      await pool.query("DELETE FROM sandbox_feed.saved_posts WHERE actor_id = ANY($1)", actors);
      await pool.query("DELETE FROM sandbox_feed.reposts WHERE actor_id = ANY($1)", actors);
      await pool.query("DELETE FROM sandbox_feed.profiles WHERE id = ANY($1)", actors);
    } finally {
      await close();
    }
  }
});

test("Seguindo isola contas e aplica a visibilidade do original também nos reposts", async () => {
  const { pool, close } = await openSandbox({ origin, databaseUrl: process.env.NEON_SANDBOX_DATABASE_URL });
  const member = { id: randomUUID(), name: "Membro de teste" };
  const other = { id: randomUUID(), name: "Outro membro" };
  const author = { id: randomUUID(), name: "Autor de teste" };
  const publicId = randomUUID();
  const privateId = randomUUID();
  const ownId = randomUUID();
  const ids = [member.id, other.id, author.id];
  const follow = (viewer, postId, followed) => interactWithPost(pool, viewer, postId, "follow", { followed });
  const following = (viewer) => readFeed(pool, viewer.id, false, true);
  try {
    await pool.query("INSERT INTO sandbox_feed.profiles VALUES ($1, 'member', true), ($2, 'member', true), ($3, 'vip', true)", ids);
    await pool.query(
      "INSERT INTO sandbox_feed.posts (id, author_id, title, vip_only) VALUES ($1, $4, 'Público', false), ($2, $4, 'VIP', true), ($3, $5, 'Próprio', false)",
      [publicId, privateId, ownId, author.id, member.id],
    );
    assert.equal((await follow(member, privateId, true)).status, 404);
    assert.equal((await follow(member, ownId, true)).status, 400);
    for (let attempt = 0; attempt < 2; attempt++) {
      assert.equal((await follow(member, publicId, true)).status, 200);
    }
    assert.equal((await interactWithPost(pool, author, "public", "repost", { reposted: true })).status, 200);
    assert.equal((await interactWithPost(pool, author, privateId, "repost", { reposted: true })).status, 200);
    const posts = await following(member);
    assert.deepEqual(posts.map(post => post.id), ["public", publicId]);
    assert.equal(posts[0].repostedBy, author.name);
    assert.equal(posts[1].authorFollowed, true);
    assert.deepEqual(await following(other), []);
    await pool.query("UPDATE sandbox_feed.posts SET vip_only = true WHERE id = $1", [publicId]);
    assert.deepEqual((await following(member)).map(post => post.id), ["public"]);
    await pool.query("UPDATE sandbox_feed.posts SET vip_only = false WHERE id = $1", [publicId]);
    assert.equal((await follow(member, publicId, false)).status, 200);
    assert.deepEqual(await following(member), []);
  } finally {
    try {
      await pool.query("DELETE FROM sandbox_feed.reposts WHERE actor_id = $1", [author.id]);
      await pool.query("DELETE FROM sandbox_feed.posts WHERE id = ANY($1)", [[publicId, privateId, ownId]]);
      await pool.query("DELETE FROM sandbox_feed.profiles WHERE id = ANY($1)", [ids]);
    } finally {
      await close();
    }
  }
});

test("notificações são privadas, idempotentes e acompanham as permissões", async () => {
  const { pool, close } = await openSandbox({ origin, databaseUrl: process.env.NEON_SANDBOX_DATABASE_URL });
  const recipient = { id: randomUUID(), name: "Autor de teste" };
  const actor = { id: randomUUID(), name: "Membro de teste" };
  const outsider = { id: randomUUID(), name: "Outra conta" };
  const post = randomUUID();
  const key = randomUUID();
  const ids = [recipient.id, actor.id, outsider.id];
  const interact = (viewer, action, body) => interactWithPost(pool, viewer, post, action, body);
  const notices = async (viewer) => (await readNotifications(pool, viewer.id)).notifications;
  const kinds = async (viewer) => (await notices(viewer)).map(notice => notice.kind).sort();
  try {
    await pool.query("INSERT INTO sandbox_feed.profiles (id, role) SELECT id, 'member' FROM unnest($1::text[]) AS id", [ids]);
    await pool.query("INSERT INTO sandbox_feed.posts (id, author_id, title) VALUES ($1, $2, 'Notificações de teste')", [post, recipient.id]);
    for (let attempt = 0; attempt < 2; attempt++) {
      assert.equal((await interact(actor, "follow", { followed: true })).status, 200);
      assert.equal((await interact(actor, "like", { liked: true })).status, 200);
      assert.equal((await interact(actor, "comment", { text: "Comentário fictício", key })).status, 201);
    }
    assert.equal((await interact(recipient, "like", { liked: true })).status, 200);
    assert.deepEqual(await kinds(recipient), ["comment", "follow", "like"]);
    for (const filter of ["follow", "like", "comment", "unread"]) {
      const { notifications, unreadCount } = await readNotifications(pool, recipient.id, filter);
      assert.deepEqual(notifications.map(notice => notice.kind).sort(), filter === "unread" ? ["comment", "follow", "like"] : [filter]);
      assert.equal(unreadCount, 3);
      assert.deepEqual(await readNotifications(pool, outsider.id, filter), { notifications: [], unreadCount: 0 });
    }
    assert.deepEqual(await notices(actor), []);
    assert.deepEqual(await notices(outsider), []);

    assert.equal(await markNotificationsRead(pool, outsider.id), 0);
    assert.equal((await readNotifications(pool, recipient.id)).unreadCount, 3);
    const originalNotices = await notices(recipient);
    const like = originalNotices.find(notice => notice.kind === "like");
    const follow = originalNotices.find(notice => notice.kind === "follow");
    assert.deepEqual(await readNotificationDestination(pool, recipient.id, like.id), { postId: post });
    assert.deepEqual(await readNotificationDestination(pool, recipient.id, follow.id), { authorId: actor.id, profileName: follow.actorName });
    assert.equal(await readNotificationDestination(pool, outsider.id, like.id), null);
    assert.equal(await markNotificationsRead(pool, outsider.id, like.id), 0);
    assert.equal(await markNotificationsRead(pool, recipient.id, like.id), 1);
    assert.deepEqual((await notices(recipient)).filter(notice => notice.read).map(notice => notice.id), [like.id]);
    assert.equal(await markNotificationsRead(pool, recipient.id), 2);
    assert.equal(await markNotificationsRead(pool, recipient.id), 0);
    assert.equal((await readNotifications(pool, recipient.id)).unreadCount, 0);
    assert.ok((await notices(recipient)).every(notice => notice.read));
    assert.deepEqual(await readNotifications(pool, recipient.id, "unread"), { notifications: [], unreadCount: 0 });
    assert.equal((await interact(actor, "comment", { text: "Novo comentário", key: randomUUID() })).status, 201);
    assert.equal((await readNotifications(pool, recipient.id)).unreadCount, 1);

    // O destinatário original pode perder acesso se a autoria for transferida
    // e o post passar a exigir uma permissão que a conta não tem.
    await pool.query("UPDATE sandbox_feed.posts SET author_id = $2, vip_only = true WHERE id = $1", [post, outsider.id]);
    assert.deepEqual(await kinds(recipient), ["follow"]);
    assert.equal(await readNotificationDestination(pool, recipient.id, like.id), null);
    assert.deepEqual(await readFeed(pool, recipient.id, false, false, { postId: post }), []);
    assert.deepEqual(await readNotifications(pool, recipient.id, "comment"), { notifications: [], unreadCount: 0 });
    assert.equal((await readNotifications(pool, recipient.id)).unreadCount, 0);
    assert.equal(await markNotificationsRead(pool, recipient.id), 0);
    assert.equal((await interact(actor, "comment", { text: "Sem acesso", key: randomUUID() })).status, 404);
    assert.deepEqual(await notices(outsider), []);

    await pool.query("UPDATE sandbox_feed.posts SET author_id = $2, vip_only = false WHERE id = $1", [post, recipient.id]);
    assert.equal((await interact(actor, "like", { liked: false })).status, 200);
    assert.equal((await interact(actor, "follow", { followed: false })).status, 200);
    assert.deepEqual(await kinds(recipient), ["comment", "comment"]);
    assert.equal((await readNotifications(pool, recipient.id)).unreadCount, 1);
    // Uma curtida posterior à troca de autoria pertence à outra conta.
    await pool.query("UPDATE sandbox_feed.posts SET author_id = $2, vip_only = true WHERE id = $1", [post, outsider.id]);
    assert.equal((await interact(outsider, "follow", { followed: true })).status, 400);
    await pool.query("UPDATE sandbox_feed.posts SET vip_only = false WHERE id = $1", [post]);
    assert.equal((await interact(actor, "like", { liked: true })).status, 200);
    await pool.query("UPDATE sandbox_feed.posts SET vip_only = true WHERE id = $1", [post]);
    assert.deepEqual(await kinds(outsider), ["like"]);
    assert.deepEqual(await notices(recipient), []);
    assert.equal(await clearNotificationHistory(pool, recipient.id), 2);
    assert.equal(await clearNotificationHistory(pool, recipient.id), 0);
    assert.deepEqual(await kinds(outsider), ["like"]);
    await pool.query("UPDATE sandbox_feed.posts SET author_id = $2, vip_only = false WHERE id = $1", [post, recipient.id]);
    assert.deepEqual(await readNotifications(pool, recipient.id), { notifications: [], unreadCount: 0 });
    assert.equal((await interact(actor, "comment", { text: "Depois da limpeza", key: randomUUID() })).status, 201);
    assert.equal((await readNotifications(pool, recipient.id)).unreadCount, 1);
    await pool.query("UPDATE sandbox_feed.profiles SET active = false WHERE id = $1", [recipient.id]);
    assert.equal(await clearNotificationHistory(pool, recipient.id), 0);
    assert.deepEqual(await notices(recipient), []);
    await pool.query("DELETE FROM sandbox_feed.posts WHERE id = $1", [post]);
    await pool.query("UPDATE sandbox_feed.profiles SET active = true WHERE id = $1", [recipient.id]);
    assert.deepEqual(await notices(recipient), []);
  } finally {
    try {
      await pool.query("DELETE FROM sandbox_feed.posts WHERE id = $1", [post]);
      await pool.query("DELETE FROM sandbox_feed.profiles WHERE id = ANY($1)", [ids]);
    } finally {
      await close();
    }
  }
});

test("perfis têm identificador único e preferências separadas por conta", async () => {
  const { pool, close } = await openSandbox({ origin });
  try {
    await pool.query("INSERT INTO sandbox_feed.profiles (id, role) VALUES ('profile-a', 'member'), ('profile-b', 'member')");
    await pool.query("UPDATE sandbox_feed.profiles SET display_name = $2, username = $3, preferences = $4 WHERE id = $1",
      ["profile-a", "Conta A", "conta_a", JSON.stringify({ defaultFeed: "following" })]);

    const { rows } = await pool.query("SELECT id, username, preferences FROM sandbox_feed.profiles WHERE id IN ('profile-a', 'profile-b') ORDER BY id");
    assert.deepEqual(rows, [
      { id: "profile-a", username: "conta_a", preferences: { defaultFeed: "following" } },
      { id: "profile-b", username: null, preferences: {} },
    ]);
    await assert.rejects(pool.query("UPDATE sandbox_feed.profiles SET username = $2 WHERE id = $1", ["profile-b", "conta_a"]), { code: "23505" });
  } finally {
    await close();
  }
});

test("bloqueio restringe o feed nos dois sentidos e silêncio preserva links diretos", async () => {
  const { pool, close } = await openSandbox({ origin });
  try {
    await pool.query("INSERT INTO sandbox_feed.profiles (id, role) VALUES ('privacy-reader', 'member')");
    await pool.query("INSERT INTO sandbox_feed.posts (id, author_id, title) VALUES ('reply-preview', 'privacy-reader', 'Teste do leitor')");
    await pool.query("INSERT INTO sandbox_feed.privacy_edges VALUES ('privacy-reader', 'fixture-author', 'mute')");
    assert.equal((await readFeed(pool, "privacy-reader")).some(({ id }) => id === "public"), false);
    assert.equal((await readFeed(pool, "privacy-reader", false, false, { postId: "public" })).length, 1);
    await pool.query("INSERT INTO sandbox_feed.privacy_edges VALUES ('privacy-reader', 'fixture-author', 'block')");
    assert.equal((await readFeed(pool, "privacy-reader", false, false, { postId: "public" })).length, 0);
    assert.equal((await readFeed(pool, "fixture-author", false, false, { postId: "reply-preview" })).length, 0);
  } finally {
    await close();
  }
});

test("anexos aprovados pertencem ao autor, seguem bloqueios e não podem ser reaproveitados por outra conta", async () => {
  const { withViewer } = await import("../../src/lib/server/neon/feed.mjs");
  const { pool, close } = await openSandbox({ origin });
  const owner = { id: "media-owner", name: "Autor sintético" };
  const reader = { id: "media-reader", name: "Leitor sintético" };
  const imageId = randomUUID();
  const gifId = randomUUID();
  const visibleMedia = (actor, id) => withViewer(pool, actor, "SET LOCAL ROLE nullysh_sandbox_reader", async client =>
    (await client.query("SELECT id FROM sandbox_feed.post_media WHERE id = $1", [id])).rows);
  try {
    await pool.query("INSERT INTO sandbox_feed.profiles (id,role) VALUES ($1,'member'),($2,'member')", [owner.id,reader.id]);
    await pool.query("INSERT INTO sandbox_feed.post_media (id,owner_id,mime,bytes,sha256) VALUES ($1,$2,'image/png',$3,$4)", [imageId,owner.id,Buffer.from("synthetic approved fixture"),"a".repeat(64)]);
    await pool.query("INSERT INTO sandbox_feed.post_media (id,owner_id,mime,gif_url) VALUES ($1,$2,'catalog/giphy',$3)", [gifId,owner.id,"https://media2.giphy.com/media/synthetic/200w.webp"]);
    assert.equal((await visibleMedia(owner.id,imageId)).length,1);
    assert.equal((await visibleMedia(reader.id,imageId)).length,0);
    assert.equal((await publishPost(pool,reader,{text:"Tentativa alheia",key:randomUUID(),attachmentId:imageId})).status,403);
    assert.equal((await publishPost(pool,owner,{text:"Não aprovado",key:randomUUID(),attachmentId:randomUUID()})).status,403);
    const post = await publishPost(pool,owner,{text:"Imagem sintética",key:randomUUID(),attachmentId:imageId});
    assert.equal(post.status,201);
    assert.equal((await visibleMedia(reader.id,imageId)).length,1);
    assert.equal((await readFeed(pool,reader.id)).find(item=>item.id===post.id).imageUrl,"/api/moderation/media/"+imageId);
    assert.equal((await publishPost(pool,owner,{text:"Reuso",key:randomUUID(),attachmentId:imageId})).status,409);
    const gif = await publishPost(pool,owner,{text:"",key:randomUUID(),attachmentId:gifId});
    assert.equal(gif.status,201);
    assert.equal((await readFeed(pool,reader.id)).find(item=>item.id===gif.id).gifUrl,"https://media2.giphy.com/media/synthetic/200w.webp");
    const otherPost = await publishPost(pool, reader, { text: "Outra conta", key: randomUUID() });
    assert.equal(otherPost.status, 201);
    const authorTimeline = await readFeed(pool, reader.id, false, false, { authorId: owner.id });
    assert.deepEqual(new Set(authorTimeline.map(item => item.id)), new Set([post.id, gif.id]));
    assert.ok(authorTimeline.every(item => item.authorId === owner.id && item.createdAt instanceof Date));
    assert.equal(authorTimeline.find(item => item.id === gif.id)?.gifUrl, "https://media2.giphy.com/media/synthetic/200w.webp");
    await pool.query("INSERT INTO sandbox_feed.privacy_edges(actor_id,target_id,kind) VALUES ($1,$2,'block')",[reader.id,owner.id]);
    assert.equal((await visibleMedia(reader.id,imageId)).length,0);
    assert.equal((await readFeed(pool,reader.id)).some(item=>item.id===post.id),false);
    assert.deepEqual(await readFeed(pool, reader.id, false, false, { authorId: owner.id }), []);
    await pool.query("UPDATE sandbox_feed.profiles SET active=false WHERE id=$1",[owner.id]);
    assert.equal((await visibleMedia(owner.id,imageId)).length,0);
    for(let i=0;i<6;i++) assert.equal((await pool.query("SELECT sandbox_feed.consume_media_allowance($1) AS allowed",[reader.id])).rows[0].allowed,true);
    assert.equal((await pool.query("SELECT sandbox_feed.consume_media_allowance($1) AS allowed",[reader.id])).rows[0].allowed,false);
    await assert.rejects(pool.query("INSERT INTO sandbox_feed.post_media(id,owner_id,mime) VALUES ($1,$2,'image/png')",[randomUUID(),reader.id]),{code:"23514"});
  } finally { await close(); }
});
