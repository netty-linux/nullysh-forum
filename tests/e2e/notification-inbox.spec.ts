import { expect, test } from "@playwright/test";

const local = process.env.NULLYSH_NOTIFICATION_TEST_ORIGIN ?? "http://127.0.0.1:4179";

test.use({ viewport: { width: 390, height: 844 } });

test("agrupa por data, filtra e abre o post canônico", async ({ context, page }, info) => {
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    return url.origin === local || url.protocol === "data:" || url.protocol === "blob:"
      ? route.continue()
      : route.abort();
  });
  await context.routeWebSocket("**/*", (route) => {
    if (new URL(route.url()).host === new URL(local).host) route.connectToServer();
    else route.close();
  });

  await page.goto("/login");
  await page.getByRole("button", { name: "Entrar como membro" }).click();
  await expect(page).toHaveURL(local + "/app");
  await expect.poll(() => page.evaluate(() =>
    Boolean(JSON.parse(localStorage.getItem("nullysh-auth") ?? "{}").state?.currentUserId)
  )).toBe(true);

  await page.evaluate(() => {
    const auth = JSON.parse(localStorage.getItem("nullysh-auth") ?? "{}");
    const userId = auth.state.currentUserId;
    const friend = "fixture-notification-friend";
    const fan = "fixture-notification-fan";
    auth.state.users.push({ id: friend, name: "Pessoa seguida", username: "pessoa_seguida", email: "fixture-friend@example.test" });
    auth.state.users.push({ id: fan, name: "Pessoa nova", username: "pessoa_nova", email: "fixture-fan@example.test" });
    localStorage.setItem("nullysh-auth", JSON.stringify(auth));
    localStorage.setItem("nullysh-social", JSON.stringify({ version: 2, state: {
      follows: [{ followerId: userId, followingId: friend, createdAt: new Date().toISOString() }], stories: [],
    } }));
    const href = "/app?post=post-synthetic-notification";
    const base = { userId, type: "like", title: "Nova curtida", body: "Curtida sintética", href, read: false };
    const items = [
      { ...base, id: "ntf-test-like-1", createdAt: new Date(Date.now() - 1000).toISOString() },
      { ...base, id: "ntf-test-like-2", createdAt: new Date(Date.now() - 2000).toISOString() },
      { ...base, id: "ntf-test-already-read", read: true, createdAt: new Date(Date.now() - 3000).toISOString() },
      {
        ...base, id: "ntf-test-reply", type: "comment", title: "💬 Nova resposta", body: "Resposta sintética com texto de usuário ✨",
        href: href + "&comment=comment-synthetic-notification", createdAt: "2025-11-02T01:00:00Z",
      },
      { ...base, id: "ntf-follow", read: true, type: "follow", actorId: fan, actorName: "Pessoa nova", title: "Novo seguidor", body: "Pessoa nova começou a seguir você", href: "/app/u/" + fan, createdAt: new Date(Date.now() - 3 * 86400000).toISOString() },
      { ...base, id: "ntf-followed-comment", read: true, type: "comment", actorId: friend, actorName: "Pessoa seguida", title: "Novo comentário", body: "Pessoa seguida comentou sobre UI", href: href + "&comment=another", createdAt: new Date(Date.now() - 12 * 86400000).toISOString() },
    ];
    localStorage.setItem("nullysh-notifications", JSON.stringify({ version: 1, state: { items } }));

    const data = JSON.parse(localStorage.getItem("nullysh-forum") ?? '{"version":6,"state":{}}');
    data.state.posts = [{
      id: "post-synthetic-notification", authorId: userId, authorName: "Perfil sintético", authorAvatar: "P",
      content: "Post sintético da notificação", createdAt: new Date().toISOString(), likes: 0, comments: 0,
      type: "discussion", likedBy: [], dislikes: 0, dislikedBy: [], savedBy: [], vipOnly: false, imageUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEklEQVR4nGNQarL5jw8zjAwFAHl7d8GmHYGfAAAAAElFTkSuQmCC",
    }];
    data.state.comments = [];
    data.state.messages = [];
    data.state.reposts = [];
    localStorage.setItem("nullysh-forum", JSON.stringify(data));
  });
  await page.reload();

  const bell = page.getByRole("button", { name: "Notificações, 3 não lidas" });
  await bell.click();
  const dialog = page.getByRole("dialog", { name: "Notificações" });
  await expect(dialog.getByRole("heading", { level: 3 }).first()).toHaveText("Hoje");
  const replyRow = dialog.getByRole("button", { name: /Nova resposta/ });
  await expect(replyRow).toBeVisible();
  await expect(replyRow.locator('[data-notification-symbol="comment"] svg')).toHaveCount(1);
  await expect(replyRow).not.toContainText("💬");
  await expect(replyRow).toContainText("texto de usuário ✨");
  await expect.poll(async () => (await dialog.boundingBox())?.width).toBe(366);
  expect((await dialog.boundingBox())!.y).toBeLessThan(80);
  await expect(dialog.getByRole("heading", { name: "Esta semana" })).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "Este mês" })).toBeVisible();
  await expect(replyRow.locator("img")).toHaveAttribute("src", /^data:image\/png/);
  await dialog.screenshot({ path: info.outputPath("notifications-mobile.png"), animations: "disabled" });
  await dialog.getByRole("button", { name: "Pessoas que você segue" }).click();
  await expect(dialog.getByText("Pessoa seguida", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Pessoa nova", { exact: true })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Comentários", exact: true }).click();
  await expect(replyRow).toBeVisible();
  await dialog.getByRole("button", { name: "Seguidores", exact: true }).click();
  const followBack = dialog.getByRole("button", { name: "Seguir também: Pessoa nova" });
  await expect(followBack).toBeVisible();
  await followBack.click();
  await expect(followBack).toHaveCount(0);
  await dialog.getByRole("button", { name: "Pessoas que você segue" }).click();
  await expect(dialog.getByText("Pessoa nova", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Todas", exact: true }).click();
  await expect(dialog.getByRole("button", { name: /3 curtidas na sua postagem/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(bell).toBeFocused();

  await bell.click();
  await dialog.getByRole("button", { name: "Não lidas", exact: true }).click();
  const grouped = dialog.getByRole("button", { name: /2 curtidas na sua postagem/ });
  await expect(grouped).toBeVisible();
  await grouped.click();
  await expect(page).toHaveURL(local + "/app?post=post-synthetic-notification");
  await expect(page.getByText("Post sintético da notificação", { exact: true })).toBeVisible();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "Notificações, 1 não lida" })).toBeVisible();
});


test.describe("painel compacto vazio", () => {
  test.use({ viewport: { width: 1280, height: 800 }, colorScheme: "light" });

  test("fica junto ao sino, com estado vazio curto e botão de fechar", async ({ page, context }, info) => {
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url());
      return url.origin === local || url.protocol === "data:" || url.protocol === "blob:" ? route.continue() : route.abort();
    });
    await page.goto("/login");
    await page.getByRole("button", { name: "Entrar como membro" }).click();
    await expect(page).toHaveURL(local + "/app");
    await page.evaluate(() => localStorage.setItem("nullysh-forum-theme", "light"));
    await page.reload();
    const bell = page.getByRole("button", { name: "Notificações", exact: true });
    await page.goto("/app/populares");
    await expect(page.getByRole("heading", { name: "Explorar", exact: true })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-forum-theme", "light");
    await expect(bell).toBeVisible();
    const backgroundPatch = { x: 24, y: 320, width: 120, height: 65 };
    const background = await page.screenshot({ clip: backgroundPatch, animations: "disabled" });
    await bell.click();
    const dialog = page.getByRole("dialog", { name: "Notificações" });
    await expect(dialog.getByText("Nenhuma notificação ainda")).toBeVisible();
    expect(await dialog.evaluate((node) => getComputedStyle(node, "::backdrop").backgroundColor)).toBe("rgba(0, 0, 0, 0)");
    await expect.poll(async () => (await page.screenshot({ clip: backgroundPatch, animations: "disabled" })).equals(background)).toBe(true);
    const filters = dialog.getByRole("group", { name: "Filtrar notificações" });
    expect(await filters.evaluate((node) => getComputedStyle(node).scrollbarWidth)).toBe("none");
    const activeFilter = filters.getByRole("button", { name: "Todas", exact: true });
    await expect(activeFilter).toHaveAttribute("aria-pressed", "true");
    expect(await activeFilter.evaluate((node) => getComputedStyle(node, "::after").height)).toBe("2px");
    await expect(activeFilter).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await page.setViewportSize({ width: 320, height: 780 });
    expect(await filters.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(dialog.getByText("Curtidas, comentários e novos seguidores aparecem aqui.")).toBeVisible();
    const bounds = (await dialog.boundingBox())!;
    expect(bounds.width).toBe(384);
    expect(bounds.height).toBeLessThan(190);
    expect(bounds.x).toBeGreaterThan(850);
    await dialog.screenshot({ path: info.outputPath("notifications-desktop-empty.png") });
    await dialog.getByRole("button", { name: "Fechar notificações" }).click();
    await expect(dialog).toBeHidden();
    await expect(bell).toBeFocused();
  });
});
