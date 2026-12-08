import { expect, test, type Locator } from "@playwright/test";

const baseURL = "http://127.0.0.1:4179";

test("explica uma recomendação real e limita preferências ao Para você", async ({ page, context }) => {
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    return url.origin === baseURL || ["data:", "blob:"].includes(url.protocol) ? route.continue() : route.abort();
  });
  await context.routeWebSocket("**/*", (route) => {
    if (new URL(route.url()).origin === "ws://127.0.0.1:4179") route.connectToServer();
    else route.close();
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  await page.getByRole("button", { name: "Entrar como membro" }).click();
  await expect(page).toHaveURL(baseURL + "/app");
  await page.waitForFunction(() => Boolean(JSON.parse(localStorage.getItem("nullysh-auth") ?? "null")?.state?.currentUserId));
  await page.evaluate(() => {
    const id = JSON.parse(localStorage.getItem("nullysh-auth") ?? "null").state.currentUserId;
    const fixture = [
      ["rec-followed-latest", "rec-followed", "Pesquisador fictício", "2026-01-03T00:00:00.000Z", "Guia de movimentos #motion"],
      ["rec-followed-older", "rec-followed", "Pesquisador fictício", "2026-01-01T00:00:00.000Z", "Outra descoberta #ceramica"],
      ["rec-unfamiliar", "rec-stranger", "Perfil novo fictício", "2026-01-02T00:00:00.000Z", "Demonstração de animação #Motion"],
    ].map(([id, authorId, authorName, createdAt, content]) => ({
      id, authorId, authorName, createdAt, content, authorAvatar: "A", comments: 0,
      type: "discussion", likes: 0, likedBy: [], dislikedBy: [], savedBy: [], vipOnly: false,
    }));
    localStorage.setItem("nullysh-forum", JSON.stringify({
      version: 6, state: { posts: fixture, comments: [], messages: [], reposts: [] },
    }));
    localStorage.setItem("nullysh-social", JSON.stringify({
      version: 2, state: {
        follows: [{ followerId: id, followingId: "rec-followed", createdAt: fixture[0].createdAt }], stories: [],
      },
    }));
  });
  await page.reload();

  const followed = page.locator("#post-rec-followed-latest");
  const older = page.locator("#post-rec-followed-older");
  const unfamiliar = page.locator("#post-rec-unfamiliar");
  const forYou = page.getByRole("button", { name: "Para você", exact: true });
  const following = page.getByRole("button", { name: "Seguindo", exact: true });
  await expect(followed).toBeVisible();
  await expect(unfamiliar).toBeVisible();

  const options = (item: Locator) => item.getByRole("button", { name: "Opções do post", exact: true });
  const menu = () => page.getByRole("menu");
  await options(followed).click();
  await menu().getByRole("menuitem", { name: "Por que apareceu?" }).click();
  const explanation = page.getByRole("dialog", { name: "Por que apareceu?" });
  await expect(explanation).toBeVisible();
  await expect(explanation.getByText(/você segue/i)).toBeVisible();
  await expect(explanation.getByText(/tema:.*motion/i)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(explanation).toHaveCount(0);
  await expect(options(followed)).toBeFocused();

  await options(unfamiliar).click();
  await menu().getByRole("menuitem", { name: "Menos disso", exact: true }).click();
  await expect(page.getByRole("button", { name: "Desfazer", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Desfazer", exact: true }).click();

  await options(unfamiliar).click();
  await menu().getByRole("menuitem", { name: /Silenciar tema/ }).click();
  await expect(unfamiliar).toHaveCount(0);
  await expect(followed).toHaveCount(0);
  await expect(older).toBeVisible();
  await page.reload();
  await expect(older).toBeVisible();
  await expect(followed).toHaveCount(0);
  await expect(unfamiliar).toHaveCount(0);

  await following.click();
  const chronological = page.locator("[data-feed-entry]");
  await expect(chronological).toHaveCount(2);
  await expect(chronological.first()).toHaveAttribute("id", "post-rec-followed-latest");
  await options(followed).click();
  await expect(menu().getByRole("menuitem", { name: "Por que apareceu?" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await forYou.click();
  const muted = page.getByText(/^Temas silenciados/);
  await expect(muted).toBeVisible();
  await muted.click();
  await page.getByRole("button", { name: /^Voltar a ver #motion$/i }).click();
  await expect(unfamiliar).toBeVisible();

  await page.goto("/app?post=rec-unfamiliar");
  await expect(unfamiliar).toBeVisible();
});
