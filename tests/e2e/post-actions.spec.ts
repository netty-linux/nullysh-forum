import { expect, test, type Page } from "@playwright/test";

const local = "http://127.0.0.1:4179";
const localSocket = "ws://127.0.0.1:4179";
const postId = "post_audit_actions_4";

test.beforeEach(async ({ context }) => {
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    return url.origin === local || ["data:", "blob:"].includes(url.protocol) ? route.continue() : route.abort();
  });
  await context.routeWebSocket("**/*", (route) => {
    if (new URL(route.url()).origin === localSocket) route.connectToServer();
    else route.close();
  });
});

async function seedPosts(page: Page, withImage = false) {
  await page.goto(local + "/login");
  await page.getByRole("button", { name: "Entrar como membro" }).click();
  await expect(page).toHaveURL(local + "/app");
  await page.evaluate(({id, withImage}) => {
    const key = "nullysh-forum";
    const data = JSON.parse(localStorage.getItem(key) ?? '{"version":6,"state":{}}');
    const createdAt = new Date(Date.UTC(2025, 10, 1)).toISOString();
    data.state = {
      posts: Array.from({ length: 16 }, (_, i) => ({
        id: "post_audit_actions_" + i,
        authorId: "synthetic-actions-author",
        authorName: "Pessoa de teste",
        authorAvatar: "P",
        imageUrl: withImage && "post_audit_actions_" + i === id ? "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEklEQVR4nGNQarL5jw8zjAwFAHl7d8GmHYGfAAAAAElFTkSuQmCC" : null,
        content: "Entrada sintética para os controles do fórum. ".repeat(4),
        createdAt,
        likes: 0,
        comments: 0,
        type: "discussion",
        likedBy: [],
        savedBy: [],
        vipOnly: false,
      })),
      comments: [{
        id: "synthetic-actions-comment",
        postId: id,
        authorId: "synthetic-actions-author",
        authorName: "Pessoa de teste",
        authorAvatar: "P",
        content: "Comentário sintético",
        createdAt,
        likes: 0,
        likedBy: [],
      }],
      messages: [],
      reposts: [],
    };
    localStorage.setItem(key, JSON.stringify(data));
  }, { id: postId, withImage });
  await page.reload();
  const entry = page.locator("#post-" + postId);
  await expect(entry).toBeVisible();
  return entry;
}

test("menu navega por teclado e copia o link original", async ({ page, context }) => {
  await context.addInitScript(() => {
    let lastCopied = "";
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
      writeText: async (value: string) => { lastCopied = value; },
      readText: async () => lastCopied,
    } });
  });
  const entry = await seedPosts(page);
  const options = entry.getByRole("button", { name: "Opções do post" });
  await options.focus();
  await page.keyboard.press("Enter");
  const copy = entry.getByRole("menuitem", { name: "Copiar link" });
  await expect(copy).toBeFocused();
  await page.keyboard.press("End");
  await expect(entry.getByRole("menuitem", { name: "Denunciar" })).toBeFocused();
  await page.keyboard.press("Home");
  await expect(copy).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(copy).not.toBeFocused();
  await page.keyboard.press("Escape");
  await expect(options).toBeFocused();
  await expect(entry.getByRole("menu")).toHaveCount(0);
  await page.keyboard.press("ArrowDown");
  await expect(copy).toBeFocused();
  await page.keyboard.press("Enter");
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(local + "/app?post=" + postId);
});

test("mobile preserva posição e foco ao fechar comentários e permite desfazer repost", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const entry = await seedPosts(page);
  const options = entry.getByRole("button", { name: "Opções do post" });
  const comment = entry.getByRole("button", { name: /^Comentar/ });
  const like = entry.getByRole("button", { name: "Curtir", exact: true });
  const repost = entry.getByRole("button", { name: "Repostar", exact: true });
  for (const button of [options, comment, like, repost]) {
    await expect(button).toBeVisible();
    await expect.poll(async () => {
      const box = await button.boundingBox();
      return box ? Math.min(box.width, box.height) : 0;
    }).toBeGreaterThanOrEqual(43.9);
  }
  await comment.scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => scrollY);
  await comment.click();
  const dialog = page.getByRole("dialog", { name: "Comentários" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Comentário sintético")).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "Comentários" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(comment).toBeFocused();
  expect(Math.abs((await page.evaluate(() => scrollY)) - before)).toBeLessThan(3);
  await repost.click();
  const actions = page.getByRole("menu", { name: "Ações de repost" });
  await actions.getByRole("menuitem", { name: "Repostar", exact: true }).click();
  const undo = entry.getByRole("button", { name: "Opções de repost" });
  await expect(undo).toBeVisible();
  const original = page.locator('[data-feed-kind="repost"]').getByRole("link", { name: "Original", exact: true });
  await expect(original).toHaveAttribute("href", "/app?post=" + postId);
  await undo.click();
  await actions.getByRole("menuitem", { name: "Desfazer repost", exact: true }).click();
  await expect(repost).toBeVisible();
});

test("desktop mantém a conversa no card sem abrir uma janela", async ({ page }) => {
  const entry = await seedPosts(page);
  const comment = entry.getByRole("button", { name: /^Comentar/ });
  await comment.click();
  await expect(entry.getByRole("region", { name: "Comentários" }).getByText("Comentário sintético")).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Comentários" })).toHaveCount(0);
});

test("reposta com opinião sem acionar o repost simples", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const entry = await seedPosts(page, true);
  const repost = entry.getByRole("button", { name: "Repostar", exact: true });
  await repost.focus();
  await page.keyboard.press("ArrowDown");
  const actions = page.getByRole("menu", { name: "Ações de repost" });
  await expect(actions.getByRole("menuitem", { name: "Repostar", exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(repost).toBeFocused();
  await repost.click();
  await actions.getByRole("menuitem", { name: "Repostar com comentário" }).click();
  const composer = page.getByRole("dialog");
  const opinion = "Minha opinião fictícia sobre a publicação.";
  await composer.locator("textarea").fill(opinion);
  await expect(composer.locator('a[href="/app?post=' + postId + '"]')).toBeVisible();
  await composer.getByRole("button", { name: "Publicar", exact: true }).click();
  const quoted = page.locator("[data-feed-entry]").filter({ hasText: opinion });
  await expect(quoted).toHaveCount(1);
  const preview = quoted.locator("[data-quoted-post-preview]");
  await page.mouse.move(0, 0);
  const quoteSurface = quoted.locator("[data-comment-quote]");
  for (const theme of ["light", "dark"]) {
    await page.evaluate((value) => {
      localStorage.setItem("nullysh-forum-theme", value);
      dispatchEvent(new StorageEvent("storage", { key: "nullysh-forum-theme", newValue: value }));
    }, theme);
    await expect(page.locator("html")).toHaveAttribute("data-forum-theme", theme);
    await expect(quoteSurface).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(preview).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  }
  await preview.focus();
  await expect(preview).toBeFocused();
  await expect(preview.getByText("Pessoa de teste", { exact: true })).toBeVisible();
  await expect(preview.getByText(/Entrada sintética/)).toBeVisible();
  const image = preview.locator("canvas");
  await preview.locator("[data-media-frame]").scrollIntoViewIfNeeded();
  await expect.poll(() => image.evaluate((node) => Array.from((node as HTMLCanvasElement).getContext("2d")!.getImageData(0, 0, 1, 1).data))).toEqual([34, 130, 60, 255]);
  await expect(quoted.locator('a[href="/app?post=' + postId + '"]')).toBeVisible();
  await expect(page.locator('[data-feed-kind="repost"]')).toHaveCount(0);
  await page.reload();
  await expect(quoted).toBeVisible();
  await expect(quoted.locator('a[href="/app?post=' + postId + '"]')).toBeVisible();
  await page.evaluate((id) => {
    const key = "nullysh-forum";
    const data = JSON.parse(localStorage.getItem(key) ?? "null");
    const original = data.state.posts.find((candidate: { id: string }) => candidate.id === id);
    original.vipOnly = true;
    localStorage.setItem(key, JSON.stringify(data));
  }, postId);
  await page.reload();
  await expect(quoted.locator("[data-quoted-post-preview]")).toHaveCount(0);
  await expect(quoted.getByText("Publicação original indisponível.")).toBeVisible();

});
