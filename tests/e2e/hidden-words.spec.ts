import { expect, test } from "@playwright/test";

const origin = "http://127.0.0.1:4179";

test("palavras ocultas filtram as duas abas e links diretos pedem confirmação", async ({ page, context }) => {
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
    const id = JSON.parse(localStorage.getItem("nullysh-auth") ?? "null").state.currentUserId;
    const createdAt = "2026-01-03T00:00:00.000Z";
    const base = {
      authorId: "hw-fixture-author", authorName: "Perfil fictício", authorAvatar: "A", createdAt,
      type: "discussion", comments: 0, likes: 0, likedBy: [], dislikedBy: [], savedBy: [], vipOnly: false,
    };
    localStorage.setItem("nullysh-forum", JSON.stringify({
      version: 6,
      state: {
        posts: [
          { ...base, id: "hw-visible", content: "Cafeteria da cidade" },
          { ...base, id: "hw-muted", title: "Café da cidade", content: "Guia da semana" },
        ],
        comments: [], messages: [], reposts: [],
      },
    }));
    localStorage.setItem("nullysh-social", JSON.stringify({
      version: 2, state: { follows: [{ followerId: id, followingId: base.authorId, createdAt }], stories: [] },
    }));
  });

  await page.goto("/app/settings/seguranca");
  const words = page.getByRole("region", { name: "Palavras ocultas" });
  await words.getByLabel("Palavra ou frase").fill("CAFE");
  await words.getByRole("button", { name: "Ocultar termo" }).click();
  await expect(words.getByRole("status")).toContainText("1 de 40 termos");

  await page.goto("/app");
  await expect(page.locator("#post-hw-visible")).toBeVisible();
  await expect(page.locator("#post-hw-muted")).toHaveCount(0);
  await page.getByRole("button", { name: "Seguindo", exact: true }).click();
  await expect(page.locator("#post-hw-visible")).toBeVisible();
  await expect(page.locator("#post-hw-muted")).toHaveCount(0);

  await page.goto("/app?post=hw-muted");
  const placeholder = page.getByText("Publicação oculta por uma palavra ou frase da sua lista.");
  await expect(placeholder).toBeVisible();
  await expect(page.getByText("Guia da semana")).toHaveCount(0);
  await page.getByRole("button", { name: "Ver mesmo assim" }).click();
  await expect(page.getByText("Guia da semana")).toBeVisible();
  await page.reload();
  await expect(placeholder).toBeVisible();

  await page.goto("/app/settings/seguranca");
  await words.getByRole("button", { name: "Remover termo CAFE" }).click();
  await expect(words.getByRole("status")).toContainText("0 de 40 termos");
  await page.goto("/app");
  await expect(page.locator("#post-hw-muted")).toBeVisible();
});
