import { expect, test } from "@playwright/test";

const origin = "http://127.0.0.1:4179";

test("Explorar busca perfis, posts e fontes sem carregar mídia ou vazar resultados restritos", async ({ page, context }) => {
  const externalRequests: string[] = [];
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origin || url.protocol === "data:" || url.protocol === "blob:") return route.continue();
    externalRequests.push(url.href);
    return route.abort();
  });
  await context.routeWebSocket("**/*", (route) => {
    if (new URL(route.url()).host === "127.0.0.1:4179") route.connectToServer();
    else route.close();
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(origin + "/login");
  await page.getByRole("button", { name: "Entrar como membro" }).click();
  await expect(page).toHaveURL(origin + "/app");
  await page.evaluate(() => {
    const auth = JSON.parse(localStorage.getItem("nullysh-auth")!);
    auth.state.users.push({ id: "synthetic-person", name: "Pessoa Fictícia", username: "pessoa_teste", email: "public-test-fixture@example.test" });
    localStorage.setItem("nullysh-auth", JSON.stringify(auth));
    const fixture = [
      { id: "post_explore_found", content: "Editor de áudio https://example.test/editor", authorId: "synthetic-author", authorName: "Criador teste" },
      { id: "post_explore_vip", content: "Conteúdo VIP https://notvisible.test/vip", vipOnly: true },
      { id: "post_explore_blocked", content: "Conteúdo bloqueado https://notvisible.test/blocked", authorId: "synthetic-blocked" },
      ...Array.from({ length: 25 }, (_, i) => ({ id: "post_explore_" + i, content: "Publicação sintética " + i })),
    ];
    localStorage.setItem("nullysh-forum", JSON.stringify({
      version: 6,
      state: {
        posts: fixture.map((p) => ({
          authorId: "synthetic-author", authorName: "Pessoa teste", authorAvatar: "T",
          createdAt: "2026-01-01T00:00:00.000Z", likes: 0, comments: 0,
          type: "discussion", vipOnly: false, likedBy: [], dislikedBy: [], savedBy: [],
          imageUrl: "https://no-prefetch.test/example.png", ...p,
        })),
        comments: [], messages: [], reposts: [],
      },
    }));
    localStorage.setItem("nullysh-blocks", JSON.stringify({
      version: 0,
      state: { blocks: [{ blockerId: auth.state.currentUserId, blockedId: "synthetic-blocked", createdAt: "2026-01-01T00:00:00.000Z" }] },
    }));
  });

  await page.goto(origin + "/app/populares");
  await expect(page.getByRole("heading", { name: "Explorar" })).toBeVisible();
  await page.getByRole("button", { name: "Posts", exact: true }).click();
  const posts = page.getByRole("region", { name: "Resultados: Posts" });
  await expect(posts.getByRole("listitem")).toHaveCount(20);
  await posts.getByRole("button", { name: "Ver mais resultados" }).click();
  await expect(posts.getByRole("listitem")).toHaveCount(26);
  const query = page.getByRole("searchbox", { name: "Buscar no fórum" });
  await query.fill("audio");
  await expect(posts.getByRole("link", { name: /Editor de áudio/ })).toHaveAttribute("href", "/app?post=post_explore_found");

  await page.getByRole("button", { name: "Ferramentas", exact: true }).click();
  await expect(page.getByRole("link", { name: /Publicado por Criador teste/ })).toContainText("Editor de áudio");
  await expect(page.getByRole("link", { name: "Abrir example.test em nova aba" })).toHaveAttribute("href", "https://example.test/editor");
  await query.clear();
  await expect(page.getByRole("region", { name: "Resultados: Ferramentas" }).getByRole("listitem")).toHaveCount(1);

  await page.getByRole("button", { name: "Pessoas", exact: true }).click();
  await query.fill("@pessoa_teste");
  await expect(page.getByRole("link", { name: /@pessoa_teste/ })).toHaveAttribute("href", "/app/u/synthetic-person");

  expect(externalRequests.filter((url) => /example\.test|no-prefetch\.test|notvisible\.test/.test(url))).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});



for (const width of [390, 1280]) {
  test("Explorar mostra grade real, filtra e volta sem perder o estado em " + width + " px", async ({ page, context }, info) => {
    await page.setViewportSize({ width, height: 850 });
    const rejected: string[] = [];
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin === origin || url.protocol === "data:" || url.protocol === "blob:") return route.continue();
      if (new URL(route.request().frame().url()).pathname === "/app/populares") rejected.push(url.href);
      return route.abort();
    });
    await context.routeWebSocket("**/*", route => {
      if (new URL(route.url()).host === "127.0.0.1:4179") route.connectToServer();
      else route.close();
    });
    await page.goto("/login");
    await page.getByRole("button", { name: "Entrar como membro" }).click();
    await expect(page).toHaveURL(/\/app$/);
    await page.evaluate(() => {
      const imageUrl = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEklEQVR4nGNQarL5jw8zjAwFAHl7d8GmHYGfAAAAAElFTkSuQmCC";
      const source = [
        { id: "photo_pt", title: "Atlas visual", content: "Hoje fiz uma descoberta muito boa sobre design.", imageUrl },
        { id: "photo_en", title: "Design systems", content: "Today you can build working examples with this guide.", imageUrl },
        { id: "photo_old", title: "Estudo anterior", content: "Hoje estou muito feliz com esse projeto.", imageUrl, old: true },
        { id: "text_pt", title: "Conversa aberta", content: "Hoje vamos falar sobre o meu trabalho." },
        { id: "gif_en", title: "GIF ilustrativo", content: "This is working and you can share it.", gifUrl: "https://unrequested.test/animation.gif" },
        { id: "secret", title: "Galeria VIP não autorizada", content: "Não deve aparecer.", imageUrl: "https://unrequested.test/vip.png", vipOnly: true },
        { id: "community", title: "Comunidade fechada", content: "Não deve aparecer.", imageUrl, communityId: "private-community" },
        ...Array.from({ length: 23 }, (_, i) => ({
          id: "filler_" + i,
          title: "Conversa " + i,
          content: "Rascunho comunitário numerado para testar a paginação da busca.",
          old: true,
        })),
      ];
      localStorage.setItem("nullysh-forum", JSON.stringify({ version: 6, state: {
        posts: source.map(({ old, id, ...p }, index) => ({
          id: "post_" + id, type: "discussion", vipOnly: false,
          authorId: id.startsWith("photo_") ? "explore-fixture-" + id : "explore-fixture", authorName: "Criadora de teste", authorAvatar: "C",
          createdAt: new Date(Date.now() - (old ? 40 * 864e5 : 36e5) - index * 1000).toISOString(),
          likes: 2, comments: 0, likedBy: ["fixture-a", "fixture-b"], savedBy: [], dislikedBy: [], ...p,
        })), comments: [], messages: [], reposts: [],
      } }));
    });
    await page.goto("/app/populares");
    const gallery = page.getByRole("list", { name: "Galeria de fotos" });
    await expect(gallery.getByRole("listitem")).toHaveCount(2);
    await expect.poll(() => gallery.locator("img").first().evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(8);
    expect(await gallery.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length)).toBe(width < 700 ? 2 : 3);
    await expect(page.getByText("Galeria VIP não autorizada")).toHaveCount(0);
    await expect(page.getByText("Comunidade fechada")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.screenshot({ path: info.outputPath("explorar-" + width + ".png") });
    await page.getByRole("button", { name: "Filtros", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Filtros" });
    await dialog.getByLabel("Tipo de mídia").selectOption("photo");
    await dialog.getByLabel("Idioma").selectOption("pt");
    await dialog.getByLabel("Período").selectOption("week");
    await dialog.getByLabel("Ordenar por").selectOption("recent");
    await dialog.getByRole("button", { name: "Aplicar filtros" }).click();
    await expect(page.getByRole("button", { name: /^Filtros/ })).toBeFocused();
    const results = page.getByRole("region", { name: "Resultados: Tudo" });
    await expect(results.getByRole("listitem")).toHaveCount(1);
    await expect(results.getByRole("link", { name: /Atlas visual/ })).toHaveAttribute("href", "/app?post=post_photo_pt");
    await page.getByRole("searchbox").fill("atlas");
    await results.getByRole("link", { name: /Atlas visual/ }).click();
    await expect(page).toHaveURL(/post=post_photo_pt/);
    await page.goBack();
    await expect(page.getByRole("searchbox")).toHaveValue("atlas");
    await expect(page.getByRole("group", { name: "Filtros ativos" }).getByRole("button")).toHaveCount(4);
    await page.getByRole("button", { name: "Remover filtro: Português" }).click();
    await expect(page.getByRole("group", { name: "Filtros ativos" }).getByRole("button")).toHaveCount(3);
    const searchbox = page.getByRole("searchbox");
    await page.getByRole("button", { name: /^Filtros/ }).click();
    await dialog.getByRole("button", { name: "Limpar" }).click();
    await dialog.getByRole("button", { name: "Aplicar filtros" }).click();
    await searchbox.fill("conversa");
    await page.getByRole("button", { name: "Posts", exact: true }).click();
    const textResults = page.getByRole("region", { name: "Resultados: Posts" });
    await textResults.getByRole("button", { name: "Ver mais resultados" }).click();
    const last = textResults.getByRole("listitem").last().getByRole("link");
    await last.scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => scrollY);
    expect(before).toBeGreaterThan(300);
    await last.click();
    await expect(page).toHaveURL(/post=post_filler_/);
    await page.goBack();
    await expect(textResults.getByRole("listitem")).toHaveCount(24);
    await expect.poll(() => page.evaluate((y) => Math.abs(scrollY - y), before)).toBeLessThan(35);
    expect(rejected.filter((url) => url.includes("unrequested.test"))).toEqual([]);
  });
}
