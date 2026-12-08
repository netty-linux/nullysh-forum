import { expect, test } from "@playwright/test";

const origin = "http://127.0.0.1:4179";

test("Seguindo ordena por data e ocultar uma recomendação não muda o histórico", async ({ context, page }) => {
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    return url.origin === origin || url.protocol === "data:" || url.protocol === "blob:"
      ? route.continue() : route.abort();
  });
  await context.routeWebSocket("**/*", (route) => {
    if (new URL(route.url()).origin === "ws://127.0.0.1:4179") route.connectToServer();
    else route.close();
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(origin + "/login");
  await page.getByRole("button", { name: "Entrar como membro" }).click();
  await expect(page).toHaveURL(origin + "/app");
  await page.waitForFunction(() => Boolean(JSON.parse(localStorage.getItem("nullysh-auth") ?? "null")?.state?.currentUserId));
  await page.evaluate(() => {
    const userId = JSON.parse(localStorage.getItem("nullysh-auth") ?? "null").state.currentUserId;
    const fixture = [
      { id: "first-discovery", authorId: "followed-fixture", createdAt: "2026-01-01T00:00:00.000Z", likes: 9000 },
      { id: "new-discovery", authorId: "followed-fixture", createdAt: "2026-01-02T00:00:00.000Z", likes: 6 },
      { id: "unfollowed-discovery", authorId: "other-fixture", createdAt: "2026-01-03T00:00:00.000Z", likes: 2 },
    ].map((post) => ({
      ...post, authorName: post.authorId === "followed-fixture" ? "Perfil seguido" : "Outra pessoa",
      authorAvatar: "F", content: "Descoberta fictícia " + post.id, comments: 0,
      type: "discussion", likedBy: [], dislikedBy: [], savedBy: [], vipOnly: false,
    }));
    localStorage.setItem("nullysh-forum", JSON.stringify({
      version: 6, state: { posts: fixture, comments: [], messages: [], reposts: [] },
    }));
    localStorage.setItem("nullysh-social", JSON.stringify({
      version: 2, state: { follows: [{ followerId: userId, followingId: "followed-fixture", createdAt: fixture[0].createdAt }], stories: [] },
    }));
  });
  await page.reload();
  const cards = page.locator("[data-feed-entry]");
  const target = page.locator("#post-first-discovery");
  const following = page.getByRole("button", { name: "Seguindo", exact: true });
  const forYou = page.getByRole("button", { name: "Para você", exact: true });
  await expect(cards).toHaveCount(3);
  await expect(target).toBeVisible();
  await following.click();
  await expect(cards).toHaveCount(2);
  await expect(cards.first()).toHaveAttribute("id", "post-new-discovery");
  await forYou.click();

  async function hideRecommendation() {
    await target.getByRole("button", { name: "Opções do post", exact: true }).click();
    await target.getByRole("menuitem", { name: "Não me interessa", exact: true }).click();
    await expect(target).toHaveCount(0);
  }
  await hideRecommendation();
  await page.getByRole("button", { name: "Desfazer", exact: true }).click();
  await expect(target).toBeVisible();
  await hideRecommendation();
  await page.reload();
  await expect(cards).toHaveCount(2);
  await expect(target).toHaveCount(0);
  await following.click();
  await expect(cards.first()).toHaveAttribute("id", "post-new-discovery");
  await expect(target).toBeVisible();
  await page.goto(origin + "/app?post=first-discovery");
  await expect(target).toBeVisible();
});
