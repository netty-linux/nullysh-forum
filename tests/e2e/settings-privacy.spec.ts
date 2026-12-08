import { expect, test } from "@playwright/test";

const origin = "http://127.0.0.1:4179";
const privacy = "/app/settings/privacidade";

test("privacidade local bloqueia e silencia contas, sem confundir silenciamento com bloqueio", async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    return url.origin === origin || ["data:", "blob:"].includes(url.protocol) ? route.continue() : route.abort();
  });
  await context.routeWebSocket("**/*", (route) => {
    if (new URL(route.url()).origin === "ws://127.0.0.1:4179") route.connectToServer();
    else route.close();
  });

  await page.goto("/login");
  await page.getByRole("button", { name: "Entrar como membro" }).click();
  await expect(page).toHaveURL(origin + "/app");
  await page.waitForFunction(() => Boolean(JSON.parse(localStorage.getItem("nullysh-auth") ?? "null")?.state?.currentUserId));
  await page.evaluate(() => {
    const auth = JSON.parse(localStorage.getItem("nullysh-auth")!);
    const id = auth.state.currentUserId;
    const targetId = "privacy-fixture";
    const createdAt = "2026-01-03T00:00:00.000Z";
    auth.state.users.push({ id: targetId, name: "Pessoa de Teste", username: "perfil_privacidade", email: "segredo-privacidade@example.test", role: "member", avatar: "P", createdAt });
    localStorage.setItem("nullysh-auth", JSON.stringify(auth));
    localStorage.setItem("nullysh-forum", JSON.stringify({ version: 6, state: { posts: [{
      id: "privacy-fixture-post", authorId: targetId, authorName: "Pessoa de Teste", authorAvatar: "P",
      content: "Publicação sobre privacidade do perfil.", createdAt, type: "discussion", vipOnly: false,
      likes: 0, comments: 0, likedBy: [], dislikedBy: [], savedBy: [],
    }], comments: [], messages: [], reposts: [] } }));
    localStorage.setItem("nullysh-social", JSON.stringify({ version: 2, state: {
      follows: [{ followerId: id, followingId: targetId, createdAt }, { followerId: targetId, followingId: id, createdAt }],
      stories: [],
    } }));
    localStorage.setItem("nullysh-feed-preferences", JSON.stringify({ version: 0, state: {
      mutedTopics: { [id]: [{ key: "tag:motion", label: "#motion" }] },
    } }));
  });
  await page.goto(privacy);
  const input = page.getByRole("textbox", { name: "Nome ou @ da conta" });
  await input.fill("segredo-privacidade@example.test");
  await expect(page.getByText("Nenhuma conta encontrada.")).toBeVisible();
  await input.fill("@perfil_privacidade");
  await page.getByRole("button", { name: "Silenciar Pessoa de Teste" }).click();
  await expect(page.getByRole("list", { name: "Suas contas silenciadas" })).toContainText("Pessoa de Teste");
  await page.getByRole("button", { name: "Voltar a ver #motion" }).click();
  await expect(page.getByText("Você não silenciou nenhum tema.")).toBeVisible();
  await page.goto("/app");
  await expect(page.locator("#post-privacy-fixture-post")).toHaveCount(0);
  await page.getByRole("button", { name: "Seguindo", exact: true }).click();
  await expect(page.locator("#post-privacy-fixture-post")).toHaveCount(0);
  await page.goto("/app/populares");
  await expect(page.getByText("Publicação sobre privacidade do perfil.")).toHaveCount(0);
  await page.goto("/app?post=privacy-fixture-post");
  await expect(page.locator("#post-privacy-fixture-post")).toBeVisible();
  await page.goto(privacy);
  await page.getByRole("button", { name: "Voltar a ver Pessoa de Teste" }).click();
  await expect(page.getByText("Você não silenciou nenhuma conta.")).toBeVisible();
  await page.goto("/app");
  await expect(page.locator("#post-privacy-fixture-post")).toBeVisible();

  await page.goto(privacy);
  await input.fill("perfil_privacidade");
  await page.getByRole("button", { name: "Bloquear Pessoa de Teste" }).click();
  await page.getByRole("dialog", { name: "Bloquear Pessoa de Teste?" }).getByRole("button", { name: "Bloquear conta", exact: true }).click();
  await expect(page.getByRole("list", { name: "Suas contas bloqueadas" })).toContainText("Pessoa de Teste");
  await page.goto("/app?post=privacy-fixture-post");
  await expect(page.locator("#post-privacy-fixture-post")).toHaveCount(0);
  await page.goto(privacy);
  await page.getByRole("button", { name: "Desbloquear Pessoa de Teste" }).click();
  await expect(page.getByText("Você não bloqueou nenhuma conta.")).toBeVisible();
  await page.goto("/app?post=privacy-fixture-post");
  await expect(page.locator("#post-privacy-fixture-post")).toBeVisible();
  await page.goto("/app");
  await page.getByRole("button", { name: "Seguindo", exact: true }).click();
  await expect(page.getByText("Siga quem você quer acompanhar")).toBeVisible();
});

