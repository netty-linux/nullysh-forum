import { expect, test } from "@playwright/test";

test.beforeEach(async ({ context, page }) => {
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    return url.origin === "http://127.0.0.1:4179" || url.protocol === "data:" || url.protocol === "blob:"
      ? route.continue() : route.abort();
  });
  await context.routeWebSocket("**/*", (route) => {
    if (new URL(route.url()).host === "127.0.0.1:4179") route.connectToServer();
    else route.close();
  });
  await page.goto("/login");
  await page.getByRole("button", { name: "Entrar como membro" }).click();
  await expect(page).toHaveURL(/\/app$/);
});

test("Configurações: abre as seis categorias, grava e remove bio, encerra a sessão local", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/app/settings");
  await expect(page.getByRole("heading", { name: "Configurações", exact: true })).toBeFocused();
  const routes = {
    "Conta": "conta",
    "Segurança": "seguranca",
    "Privacidade e proteção": "privacidade",
    "Notificações": "notificacoes",
    "Preferências e acessibilidade": "preferencias",
    "Seus dados e ajuda": "dados",
  };
  for (const [title, path] of Object.entries(routes)) {
    const link = page.getByRole("main").getByRole("link", { name: new RegExp("^" + title) });
    await expect(link).toHaveAttribute("href", "/app/settings/" + path);
    await link.click();
    await expect(page.getByRole("heading", { name: title, exact: true, level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await page.getByRole("link", { name: "Voltar para Configurações", exact: true }).click();
  }
  await page.screenshot({ path: info.outputPath("configuracoes-mobile.png") });
  await page.getByRole("main").getByRole("link", { name: /^Conta/ }).click();
  await page.getByRole("link", { name: /^Bio/ }).click();
  await page.getByLabel("Sua bio").fill("Bio fictícia no teste local");
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Alteração salva." })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Sua bio")).toHaveValue("Bio fictícia no teste local");
  await page.getByLabel("Sua bio").fill("");
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Alteração salva." })).toBeVisible();
  await page.goto("/app/settings/seguranca");
  await page.getByRole("button", { name: "Sair deste navegador" }).click();
  await expect(page).toHaveURL(/\/login$/);
});



test("Configurações: preferências chegam ao dock, feed e idiomas da busca", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
  await page.goto("/app/settings/preferencias");
  await page.getByLabel("Tema", { exact: true }).selectOption("system");
  await expect(page.locator("html")).toHaveAttribute("data-forum-theme", "light");
  await page.getByRole("switch", { name: "Reduzir movimento", exact: true }).check();
  await expect(page.locator("html")).toHaveAttribute("data-forum-reduced-motion", "");
  await expect(page.locator("[data-forum-dock]")).toHaveAttribute("data-dock-motion", "off");
  await page.getByRole("switch", { name: "Reproduzir GIFs automaticamente", exact: true }).uncheck();
  await page.getByLabel("Aba inicial do feed").selectOption("following");
  await page.getByRole("checkbox", { name: "Inglês", exact: true }).check();
  await page.reload();
  await expect(page.getByLabel("Tema", { exact: true })).toHaveValue("system");
  await expect(page.getByRole("switch", { name: "Reproduzir GIFs automaticamente", exact: true })).not.toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Inglês", exact: true })).toBeChecked();
  await page.goto("/app");
  await expect(page.getByRole("button", { name: "Seguindo", exact: true })).toHaveAttribute("aria-pressed", "true");

  await page.evaluate(() => {
    const make = (id: string, content: string) => ({
      id: "post_" + id, content, authorId: "audit-language-person", authorName: "Criadora de teste",
      authorAvatar: "C", type: "discussion", likes: 0, comments: 0, vipOnly: false,
      createdAt: new Date().toISOString(), likedBy: [], dislikedBy: [], savedBy: [],
    });
    localStorage.setItem("nullysh-forum", JSON.stringify({ version: 6, state: { posts: [
      make("preference_en", "This article shows how you can build with CSS."),
      make("preference_pt", "Hoje eu fiz um guia muito legal sobre CSS."),
    ], comments: [], reposts: [], messages: [] } }));
  });
  await page.goto("/app/populares");
  await page.getByRole("button", { name: "Filtros", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Filtros" });
  await dialog.getByLabel("Idioma").selectOption("mine");
  await dialog.getByRole("button", { name: "Aplicar filtros" }).click();
  const results = page.getByRole("region", { name: "Resultados: Tudo" });
  await expect(results.getByRole("link", { name: /This article/ })).toBeVisible();
  await expect(results.getByRole("link", { name: /Hoje eu fiz/ })).toHaveCount(0);
});
