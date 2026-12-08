import { expect, test } from "@playwright/test";

const local = "http://127.0.0.1:4179";

test.use({ viewport: { width: 390, height: 844 } });

test("preferências mudam tema, movimento e reprodução do GIF; categorias não apagam histórico", async ({ context, page }) => {
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    return url.origin === local || url.protocol === "data:" || url.protocol === "blob:"
      ? route.continue() : route.abort();
  });
  await context.routeWebSocket("**/*", (route) => {
    if (new URL(route.url()).origin === "ws://127.0.0.1:4179") route.connectToServer();
    else route.close();
  });
  await page.goto("/login");
  await page.getByRole("button", { name: "Entrar como membro" }).click();
  await expect(page).toHaveURL(local + "/app");
  await expect.poll(() => page.evaluate(() =>
    Boolean(JSON.parse(localStorage.getItem("nullysh-auth") ?? "{}").state?.currentUserId)
  )).toBe(true);

  await page.evaluate(() => {
    const userId = JSON.parse(localStorage.getItem("nullysh-auth") ?? "{}").state.currentUserId;
    const base = { userId, body: "Notificação sintética", href: "/app", read: false, createdAt: new Date().toISOString() };
    const items = [
      { ...base, id: "preferences-like", type: "like", title: "Nova curtida sintética" },
      { ...base, id: "preferences-comment", type: "comment", title: "Nova resposta sintética" },
    ];
    localStorage.setItem("nullysh-notifications", JSON.stringify({ version: 1, state: { items } }));
    const data = JSON.parse(localStorage.getItem("nullysh-forum") ?? '{"version":6,"state":{}}');
    data.state.posts = [{
      id: "preferences-gif", authorId: userId, authorName: "Perfil sintético", authorAvatar: "P",
      content: "Um post com GIF controlável", createdAt: new Date().toISOString(), likes: 0, comments: 0,
      type: "discussion", likedBy: [], dislikes: 0, dislikedBy: [], savedBy: [], vipOnly: false,
      gifUrl: "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
    }];
    data.state.comments = [];
    data.state.messages = [];
    data.state.reposts = [];
    localStorage.setItem("nullysh-forum", JSON.stringify(data));
  });
  await page.goto("/app/settings/preferencias");
  const theme = page.getByRole("combobox", { name: "Tema" });
  await theme.selectOption("light");
  await expect(page.locator("html")).toHaveAttribute("data-forum-theme", "light");
  await page.emulateMedia({ colorScheme: "dark" });
  await theme.selectOption("system");
  await expect(page.locator("html")).toHaveAttribute("data-forum-theme", "dark");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("html")).toHaveAttribute("data-forum-theme", "light");
  await page.getByRole("switch", { name: "Reduzir movimento" }).check();
  await expect(page.locator("html")).toHaveAttribute("data-forum-reduced-motion", "");
  await page.getByRole("switch", { name: "Reproduzir GIFs automaticamente" }).uncheck();
  await page.reload();
  await expect(theme).toHaveValue("system");
  await expect(page.getByRole("switch", { name: "Reproduzir GIFs automaticamente" })).not.toBeChecked();

  await page.goto("/app");
  const post = page.locator("#post-preferences-gif");
  await expect(post.getByRole("button", { name: "Reproduzir GIF" })).toBeVisible();
  await expect(post.locator("img[src^='data:image/gif']")).toHaveCount(0);
  await post.getByRole("button", { name: "Reproduzir GIF" }).click();
  await expect(post.locator("img[src^='data:image/gif']")).toBeVisible();
  await post.getByRole("button", { name: "Pausar GIF" }).click();
  await expect(post.locator("img[src^='data:image/gif']")).toHaveCount(0);

  await page.goto("/app/settings/notificacoes");
  await expect(page.getByRole("button", { name: "Notificações, 2 não lidas", exact: true })).toBeVisible();
  const switchLikes = page.getByRole("switch", { name: "Curtidas" });
  await switchLikes.uncheck();
  const bell = page.getByRole("button", { name: "Notificações, 1 não lida", exact: true });
  await bell.click();
  const dialog = page.getByRole("dialog", { name: "Notificações" });
  await expect(dialog.getByRole("button", { name: /Nova resposta sintética/ })).toBeVisible();
  await expect(dialog.getByRole("button", { name: /Nova curtida sintética/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await switchLikes.check();
  await page.getByRole("button", { name: "Notificações, 2 não lidas", exact: true }).click();
  await expect(dialog.getByRole("button", { name: /Nova curtida sintética/ })).toBeVisible();
});
