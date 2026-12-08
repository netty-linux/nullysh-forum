import { expect, test, type Page } from "@playwright/test";

const local = "http://127.0.0.1:4179";
const localSocket = "ws://127.0.0.1:4179";

test.beforeEach(async ({ context }) => {
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin === local && /^\/quote-gif-\d+-\d+\.gif$/.test(url.pathname)) {
      const [width, height] = url.pathname.slice(11, -4).split("-").map(Number);
      // A real GIF (one solid pixel on a larger logical canvas).
      const gif = Buffer.from("R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==", "base64");
      gif.writeUInt16LE(width, 6);
      gif.writeUInt16LE(height, 8);
      return route.fulfill({ body: gif, contentType: "image/gif" });
    }
    return url.origin === local || ["data:", "blob:"].includes(url.protocol) ? route.continue() : route.abort();
  });
  await context.routeWebSocket("**/*", (route) => {
    if (new URL(route.url()).origin === localSocket) route.connectToServer();
    else route.close();
  });
});

async function seed(page: Page) {
  await page.goto(local + "/login");
  await page.getByRole("button", { name: "Entrar como membro" }).click();
  await expect(page).toHaveURL(local + "/app");
  await page.evaluate((origin) => {
    const createdAt = new Date().toISOString();
    const base = {
      authorId: "quote-original-author",
      authorName: "Autora de origem",
      authorAvatar: "A",
      content: "Tópico original para testar citações",
      createdAt,
      likes: 0,
      comments: 3,
      type: "discussion",
      likedBy: [],
      savedBy: [],
      vipOnly: false,
    };
    const parent = {
      id: "quote-parent",
      postId: "post_quote_fixture",
      authorId: "quote-reply-author",
      authorName: "Autor da resposta",
      authorAvatar: "R",
      content: "Texto original exibido só como referência.",
      createdAt,
    };
    const comments = [parent, ...[[300, 100], [120, 360], [32, 20]].map(([w, h], i) => ({
      ...parent,
      id: "quote-gif-" + i,
      content: "",
      parentId: parent.id,
      gifUrl: origin + "/quote-gif-" + w + "-" + h + ".gif",
    }))];
    localStorage.setItem("nullysh-forum", JSON.stringify({version: 6, state: {
      posts: [
        { ...base, id: parent.postId },
        { ...base, id: "post_quote_vip", content: "Tópico restrito", vipOnly: true },
        { ...base, id: "post_quote_to_vip", content: "Referência que não pode mostrar crédito",
          quotedComment: { postId: "post_quote_vip", commentId: "quote-vip" } },
      ],
      comments: [...comments, { ...parent, id: "quote-vip", postId: "post_quote_vip" }],
      messages: [], reposts: [],
    }}));
  }, local);
  await page.reload();
  const post = page.locator("#post-post_quote_fixture");
  await expect(post).toBeVisible();
  return post;
}

test("uma resposta vira discussão com crédito, link e rascunho persistente", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const post = await seed(page);
  await expect(page.locator("#post-post_quote_to_vip [data-comment-quote]")).toHaveText("Resposta original indisponível.");
  await post.getByRole("button", { name: /^Comentar/ }).click();
  const thread = page.getByRole("dialog", { name: "Comentários" });
  await thread.locator("#comment-quote-parent").getByRole("button", { name: "Criar discussão com esta resposta" }).click();
  const draft = page.getByRole("dialog", { name: "Nova discussão" });
  await expect(draft.getByText("Resposta de Autor da resposta na discussão iniciada por Autora de origem")).toBeVisible();
  await expect(draft.getByText("Texto original exibido só como referência.")).toBeVisible();
  const body = draft.getByRole("textbox", { name: "Escreva sua postagem" });
  await body.fill("Uma discussão nova com minhas próprias palavras.");
  await expect(page.locator("[data-post-island]").getByText("Rascunho salvo", { exact: true })).toBeVisible();
  await page.reload();
  await page.locator("[data-post-island]").getByText("Rascunho salvo", { exact: true }).click();
  await expect(body).toHaveValue("Uma discussão nova com minhas próprias palavras.");
  await draft.getByRole("button", { name: "Publicar", exact: true }).click();
  const created = page.getByRole("article").filter({ hasText: "Uma discussão nova com minhas próprias palavras." });
  const link = created.getByRole("link", { name: "Ver resposta original" });
  await expect(link).toHaveAttribute("href", "/app?post=post_quote_fixture&comment=quote-parent");
  await expect(created.getByText("Texto original exibido só como referência.")).toBeVisible();
  await expect.poll(() => page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem("nullysh-forum") ?? "{}").state;
    const post = state?.posts.find((item: { content: string }) => item.content === "Uma discussão nova com minhas próprias palavras.");
    return post?.quotedComment;
  })).toEqual({ postId: "post_quote_fixture", commentId: "quote-parent" });
  await page.reload();
  await expect(link).toBeVisible();
  await link.click();
  await expect(page.getByRole("dialog", { name: "Comentários" }).locator("#comment-quote-parent")).toBeVisible();
});

test("GIF de comentário respeita orientação e não amplia mídia pequena", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const post = await seed(page);
  await post.getByRole("button", { name: /^Comentar/ }).click();
  const gifs = page.getByRole("dialog", { name: "Comentários" }).getByRole("img", { name: "GIF do comentário" });
  for (const [i, ratio] of [[0, 3], [1, 1 / 3], [2, 1.6]]) {
    const gif = gifs.nth(i);
    await gif.scrollIntoViewIfNeeded();
    await expect.poll(() => gif.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    const box = (await gif.boundingBox())!;
    expect(box.width).toBeLessThanOrEqual(224);
    expect(box.height).toBeLessThanOrEqual(145);
    expect(box.width / box.height).toBeCloseTo(ratio, 1);
    if (i === 2) {
      expect(box.width).toBe(32);
      expect(box.height).toBe(20);
    }
  }
});
