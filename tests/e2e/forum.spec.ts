import { expect, test, type Page } from "@playwright/test";

const local = "http://127.0.0.1:4179";
const localSocket = "ws://127.0.0.1:4179";
const timeline = "#feed-composer";
const island = "[data-post-island]";
const draftText = "Rascunho exclusivamente local";
const postText = "Publicação sintética do teste local";

test.beforeEach(async ({ context }) => {
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    return url.origin === local || url.protocol === "data:" || url.protocol === "blob:"
      ? route.continue()
      : route.abort();
  });
  await context.routeWebSocket("**/*", (route) => {
    const url = new URL(route.url());
    if (url.origin === localSocket) route.connectToServer();
    else route.close();
  });
});

async function loginLocal(page: Page) {
  await page.goto(local + "/login");
  const localProfile = page.getByRole("button", { name: "Entrar como membro" });
  await expect(localProfile).toBeVisible();
  await localProfile.click();
  await expect(page).toHaveURL(local + "/app");
  await expect(page.getByRole("region", { name: "Postagens do feed" })).toBeVisible();
  if ((page.viewportSize()?.width ?? 1280) >= 768) await expect(page.locator(timeline)).toBeVisible();
}

test("abre o perfil local e mantém o rascunho entre reloads", async ({ page }) => {
  await loginLocal(page);
  const input = page.locator(timeline).locator("textarea");
  await input.fill(draftText);
  await expect(page.locator(island).getByText("Rascunho salvo", { exact: true })).toBeVisible();
  await page.reload();
  await expect(input).toHaveValue(draftText);
  await expect(page.locator(island)).toHaveAttribute("data-post-island", "idle");
});

test("publicação, confirmação, curtida e link canônico funcionam sem backend", async ({ page }) => {
  await loginLocal(page);
  const composer = page.locator(timeline);
  await composer.locator("textarea").fill(postText);
  await composer.getByRole("button", { name: "Publicar", exact: true }).click();
  await expect(page.getByRole("progressbar", { name: "Enviando postagem" })).toBeVisible();
  await expect(page.locator('[data-post-island="done"]')).toBeVisible();
  const preview = page.locator('[data-post-island="preview"]');
  await expect(preview.getByText(postText, { exact: true })).toBeVisible();
  const link = preview.getByRole("link", { name: "Abrir post" });
  const href = await link.getAttribute("href");
  expect(href).toMatch(/^\/app\?post=/);
  const postId = new URL(href!, local).searchParams.get("post");
  expect(postId).toBeTruthy();
  await link.click();
  await expect(page).toHaveURL(local + href);
  const original = page.locator('[id="post-' + postId + '"]');
  await expect(original.getByText(postText, { exact: true })).toBeVisible();
  await original.getByRole("button", { name: "Curtir", exact: true }).click();
  await expect(original.getByRole("button", { name: "Remover curtida" })).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(original.getByRole("button", { name: "Remover curtida" })).toHaveAttribute("aria-pressed", "true");
  await expect(composer.locator("textarea")).toHaveValue("");
});

test("o editor do dock mantém o foco e o devolve ao fechar", async ({ page }) => {
  await loginLocal(page);
  const trigger = page.getByRole("button", { name: "Nova postagem" });
  await trigger.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(page.locator(timeline).getByRole("button", { name: /localiza|música/i })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: /localiza|música/i })).toHaveCount(0);
  const input = dialog.locator("textarea");
  await expect(input).toBeFocused();
  await expect(input).toHaveCSS("outline-style", "none");
  await expect(input).toHaveCSS("box-shadow", "none");
  const field = dialog.locator(".composer-field");
  await expect(field).not.toHaveCSS("box-shadow", "none");
  await expect(field).not.toHaveCSS("border-radius", "0px");
  for (const key of ["Tab", "Shift+Tab"]) {
    for (let i = 0; i < 18; i++) {
      await page.keyboard.press(key);
      expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    }
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("feed rende só o lote inicial e o link encontra um post mais antigo", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await loginLocal(page);
  const oldestId = "post_audit_0";
  await page.evaluate(() => {
    const key = "nullysh-forum";
    const persisted = JSON.parse(localStorage.getItem(key) ?? '{"version":6,"state":{}}');
    const age = (i: number) => new Date(Date.UTC(2025, 10, 1) + i * 3600000).toISOString();
    persisted.state = {
      posts: Array.from({ length: 120 }, (_, i) => ({
        id: "post_audit_" + i,
        authorId: "synthetic-author",
        authorName: "Ficha sintética",
        authorAvatar: "S",
        content: "Entrada de auditoria " + i,
        createdAt: age(i),
        likes: 0,
        comments: 3,
        type: "discussion",
        likedBy: [],
        dislikes: 0,
        dislikedBy: [],
        savedBy: [],
        vipOnly: false,
      })),
      comments: Array.from({ length: 360 }, (_, i) => ({
        id: "synthetic-comment-" + i, postId: "post_audit_" + Math.floor(i / 3),
        authorId: "synthetic-author", authorName: "Ficha sintética", authorAvatar: "S",
        content: "Comentário sintético " + i, createdAt: age(Math.floor(i / 3)), likes: 0, likedBy: [],
      })),
      messages: [],
      reposts: [{
        id: "synthetic-repost",
        userId: "synthetic-reposter",
        userName: "Perfil sintético",
        postId: "post_audit_119",
        createdAt: age(120),
      }],
    };
    localStorage.setItem(key, JSON.stringify(persisted));
  });
  await page.reload();
  const entries = page.locator("[data-feed-entry]");
  await expect(entries).toHaveCount(20);
  await expect(page.locator('[id="post-' + oldestId + '"]')).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  const firstBatchDom = await page.evaluate(() => document.getElementsByTagName("*").length);
  console.log("[feed-perf] 120 posts + 1 repost, 390x844: " + await entries.count() + " cards; " + firstBatchDom + " elementos DOM");
  expect(firstBatchDom).toBeLessThan(1300);
  const ids = await entries.evaluateAll((els) => els.map((el) => el.id));
  expect(ids.every(Boolean)).toBe(true);
  expect(new Set(ids).size).toBe(ids.length);
  await page.getByRole("button", { name: "Carregar mais posts" }).click();
  await expect(entries).toHaveCount(40);
  await expect(page.locator('[id="post-' + oldestId + '"]')).toHaveCount(0);

  const remembered = entries.nth(29);
  await remembered.evaluate((el) => el.scrollIntoView({ block: "start" }));
  await page.evaluate(() => window.scrollBy(0, -90));
  const rememberedId = await remembered.getAttribute("id");
  const offset = await remembered.evaluate((el) => el.getBoundingClientRect().top);
  await page.getByRole("link", { name: "Perfil", exact: true }).click();
  await expect(page).toHaveURL(local + "/app/profile");
  await page.goBack();
  await expect(entries).toHaveCount(40);
  await expect.poll(async () => Math.abs(await page.locator("[id=" + JSON.stringify(rememberedId) + "]").evaluate((el) => el.getBoundingClientRect().top) - offset)).toBeLessThan(20);

  await page.goto(local + "/app?post=" + oldestId);
  await expect(page.locator('[id="post-' + oldestId + '"]')).toBeVisible();
  await expect(entries).toHaveCount(20);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
});

test("a foto local antiga migra sem desaparecer após reload", async ({ page }) => {
  await loginLocal(page);
  const id = "post_audit_legacy_photo";
  const photo = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEklEQVR4nGNQarL5jw8zjAwFAHl7d8GmHYGfAAAAAElFTkSuQmCC";
  await page.evaluate(({ id, photo }) => {
    const data = JSON.parse(localStorage.getItem("nullysh-forum") ?? '{"version":6,"state":{"posts":[],"comments":[],"messages":[],"reposts":[]}}');
    data.state.posts.unshift({
      id, authorId: "synthetic-author", authorName: "Ficha sintética", authorAvatar: "S",
      content: "Foto sintética anterior à migração", imageUrl: photo,
      createdAt: new Date().toISOString(), type: "discussion", likes: 0, comments: 0,
      dislikes: 0, likedBy: [], dislikedBy: [], savedBy: [], vipOnly: false,
    });
    localStorage.setItem("nullysh-forum", JSON.stringify(data));
  }, { id, photo });
  const image = page.locator('[id="post-' + id + '"]').getByRole("img", { name: "Mídia do post" });
  async function assertPhotoPainted() {
    await expect(image).toBeVisible();
    // Non-VIP media is intentionally painted to a canvas, not an <img>.
    await expect.poll(() => image.locator("canvas").evaluate((el) => {
      const canvas = el as HTMLCanvasElement;
      const context = canvas.getContext("2d");
      return context ? Array.from(context.getImageData(0, 0, 1, 1).data) : [];
    })).toEqual([34, 130, 60, 255]);
  }
  await page.reload();
  await assertPhotoPainted();
  await expect.poll(() => page.evaluate((id) => {
    const data = JSON.parse(localStorage.getItem("nullysh-forum") ?? "");
    return data.state.posts.find((post: { id: string }) => post.id === id)?.imageUrl;
  }, id)).toBe("idb:forum-post:v1:" + encodeURIComponent(id));
  await page.reload();
  await assertPhotoPainted();
});


test("mobile deixa o conteúdo na frente e retoma o rascunho pelo dock", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await loginLocal(page);
  await expect(page.locator(timeline)).toHaveCount(0);
  const trigger = page.getByRole("button", { name: "Nova postagem", exact: true });
  await trigger.click();
  const dialog = page.getByRole("dialog");
  const input = dialog.locator("textarea");
  await expect(input).toBeEditable();
  await input.fill("Rascunho mobile exclusivo");
  await expect(page.locator(island).getByText("Rascunho salvo", { exact: true })).toBeAttached();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await page.reload();
  await expect(page.locator(island).getByRole("button", { name: "Rascunho salvo" })).toBeVisible();
  await page.locator(island).getByRole("button", { name: "Rascunho salvo" }).click();
  await expect(input).toHaveValue("Rascunho mobile exclusivo");
});


for (const surface of ["feed", "dock"] as const) {
  test("não publica uma foto sem moderação pelo " + surface + " e mantém o rascunho", async ({ page }) => {
    if (surface === "dock") await page.setViewportSize({ width: 390, height: 844 });
    await loginLocal(page);
    if (surface === "dock") await page.getByRole("button", { name: "Nova postagem" }).click();
    const composer = surface === "dock" ? page.getByRole("dialog", { name: /Postando sobre/ }) : page.locator(timeline);
    const body = "Tentativa com foto de teste " + surface;
    await composer.locator("textarea").fill(body);
    await composer.locator('input[type="file"]').setInputFiles({
      name: "synthetic.png",
      mimeType: "image/png",
      buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEklEQVR4nGNQarL5jw8zjAwFAHl7d8GmHYGfAAAAAElFTkSuQmCC", "base64"),
    });
    await page.getByRole("button", { name: "Aplicar recorte" }).click();
    await expect(composer.getByRole("button", { name: "Remover imagem" })).toBeVisible();
    await composer.getByRole("button", { name: "Publicar", exact: true }).click();
    await expect(composer.getByRole("alert")).toContainText("Fotos não podem ser publicadas sem moderação ativa");
    await expect(composer.locator("textarea")).toHaveValue(body);
    await expect(composer.getByRole("button", { name: "Remover imagem" })).toBeVisible();
    await expect(page.locator('[data-post-island="done"], [data-post-island="preview"]')).toHaveCount(0);
    expect(await page.evaluate((content) => {
      const saved = JSON.parse(localStorage.getItem("nullysh-forum") ?? "{}");
      return saved.state?.posts?.some((post: { content: string }) => post.content === content) ?? false;
    }, body)).toBe(false);
    await composer.getByRole("button", { name: "Remover imagem" }).click();
    await composer.getByRole("button", { name: "Publicar", exact: true }).click();
    await expect(page.locator('[id^="post-"]').getByText(body, { exact: true })).toBeVisible();
  });
}
