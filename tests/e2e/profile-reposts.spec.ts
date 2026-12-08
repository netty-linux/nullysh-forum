import { expect, test } from "@playwright/test";

const origin = "http://127.0.0.1:4179";

test("separa publicações, discussões citadas e reposts nos perfis sem misturar os autores", async ({ page, context }) => {
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    return url.origin === origin || ["data:", "blob:"].includes(url.protocol) ? route.continue() : route.abort();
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
    const key = "nullysh-auth";
    const auth = JSON.parse(localStorage.getItem(key) ?? "null");
    const viewer = auth.state.currentUserId as string;
    const owner = "synthetic-profile-reposts-owner";
    const blocked = "synthetic-profile-reposts-blocked";
    const author = auth.state.users.find((u: { id: string }) => u.id === viewer);
    auth.state.users.push({ ...author, id: owner, name: "Autora de teste", email: "owner-profile@example.test", username: "proprietaria_teste", avatarUrl: null, bannerUrl: null, role: "member", isVip: false });
    localStorage.setItem(key, JSON.stringify(auth));
    const day = (n: number) => new Date(Date.UTC(2025, 10, n)).toISOString();
    const post = (
      id: string, authorId: string, content: string, n: number, quotedComment?: { postId: string; commentId?: string },
    ) => ({
      id, authorId, content, quotedComment, authorName: authorId === owner ? "Autora de teste" : "Pessoa fictícia",
      authorAvatar: "F", createdAt: day(n), likes: 0, comments: 0,
      type: "discussion", likedBy: [], dislikedBy: [], savedBy: [], vipOnly: false,
    });
    localStorage.setItem("nullysh-forum", JSON.stringify({
      version: 6,
      state: {
        posts: [
          post("activity-owner-original", owner, "Artigo da outra autora", 2),
          post("activity-other-original", "activity-third-person", "Texto de uma terceira pessoa", 6),
          post("activity-blocked-entry", blocked, "Entrada de perfil bloqueado", 1),
          post("activity-my-original", viewer, "Minha publicação original", 3),
          post("activity-my-discussion", viewer, "Minha discussão iniciada por uma resposta", 5, {
            postId: "activity-owner-original", commentId: "activity-original-comment",
          }),
          post("activity-my-opinion", viewer, "Minha opinião em repost", 9, { postId: "activity-owner-original" }),
          post("activity-owner-opinion", owner, "Opinião de outra autora em repost", 8, { postId: "activity-my-original" }),
        ],
        comments: [{
          id: "activity-original-comment", postId: "activity-owner-original", authorId: owner,
          authorName: "Autora de teste", authorAvatar: "F", content: "Resposta de origem",
          createdAt: day(4), likes: 0, likedBy: [],
        }],
        messages: [],
        reposts: [
          { id: "activity-mine-plain", postId: "activity-other-original", userId: viewer, userName: "Pessoa fictícia", createdAt: day(10) },
          { id: "activity-owner-plain", postId: "activity-my-original", userId: owner, userName: "Autora de teste", createdAt: day(7) },
          { id: "activity-mine-blocked", postId: "activity-blocked-entry", userId: viewer, userName: "Pessoa fictícia", createdAt: day(11) },
          { id: "activity-mine-duplicate", postId: "activity-other-original", userId: viewer, userName: "Pessoa fictícia", createdAt: day(7) },
        ],
      },
    }));
    localStorage.setItem("nullysh-blocks", JSON.stringify({
      version: 0,
      state: { blocks: [{ blockerId: viewer, blockedId: blocked, createdAt: day(1) }] },
    }));
  });

  await page.goto(origin + "/app/profile");
  const authored = page.getByRole("tab", { name: "Publicações", exact: true });
  const reposts = page.getByRole("tab", { name: "Reposts", exact: true });
  const authoredPanel = page.getByRole("tabpanel", { name: "Publicações", exact: true });
  const repostPanel = page.getByRole("tabpanel", { name: "Reposts", exact: true });
  const entry = "[data-feed-entry]";
  await expect(authored).toHaveAttribute("aria-selected", "true");
  await expect(authoredPanel.locator(entry)).toHaveCount(2);
  await expect(authoredPanel.locator(entry).first()).toHaveAttribute("data-feed-entry", "activity-my-discussion");
  await expect(page.locator("#post-activity-my-opinion")).toHaveCount(0);
  await authored.press("ArrowRight");
  await expect(reposts).toBeFocused();
  await expect(reposts).toHaveAttribute("aria-selected", "true");
  await expect(repostPanel.locator(entry)).toHaveCount(2);
  await expect(repostPanel.locator(entry).first()).toHaveAttribute("data-feed-entry", "activity-other-original");
  await expect(repostPanel.locator(entry).last()).toHaveAttribute("data-feed-entry", "activity-my-opinion");
  await expect(repostPanel.locator(entry).first().getByRole("link", { name: "Original", exact: true })).toHaveAttribute("href", "/app?post=activity-other-original");
  await expect(page.locator("#post-activity-my-original")).toHaveCount(0);

  await page.goto(origin + "/app/u/synthetic-profile-reposts-owner");
  await expect(authoredPanel.locator(entry)).toHaveCount(1);
  await expect(authoredPanel.locator(entry).first()).toHaveAttribute("data-feed-entry", "activity-owner-original");
  await reposts.click();
  await expect(repostPanel.locator(entry)).toHaveCount(2);
  await expect(repostPanel.locator(entry).first()).toHaveAttribute("data-feed-entry", "activity-owner-opinion");
  await expect(repostPanel.locator(entry).last()).toHaveAttribute("data-feed-entry", "activity-my-original");
  await page.getByRole("tab", { name: "Sobre", exact: true }).click();
  await expect(page.getByRole("tabpanel", { name: "Sobre", exact: true })).toBeVisible();
  await expect(page.locator(entry)).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
});

