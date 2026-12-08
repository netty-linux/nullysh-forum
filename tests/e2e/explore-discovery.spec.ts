import { expect, test } from "@playwright/test";

test("Explorar abre em alta e filtra novos talentos por tema sem limitar a busca", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  await page.getByRole("button", { name: "Entrar como membro" }).click();
  await expect(page).toHaveURL(/\/app$/);
  await page.evaluate(() => {
    const at = (hours: number) => new Date(Date.now() - hours * 36e5).toISOString();
    const make = (id: string, title: string, authorId: string, content: string, likedBy: string[] = [], hours = 3) => ({
      id: "post_" + id, title, authorId, content, likedBy, likes: likedBy.length, authorName: "Criador " + authorId,
      authorAvatar: "C", createdAt: at(hours), type: "discussion", vipOnly: false, comments: 0, dislikedBy: [], savedBy: [],
    });
    localStorage.setItem("nullysh-forum", JSON.stringify({ version: 6, state: {
      posts: [
        make("dev_trend", "Biblioteca em alta", "ana", "Biblioteca de testes úteis #Dev", ["fixture-a", "fixture-b"]),
        make("dev_same_author", "Segunda da Ana", "ana", "Outra publicação de testes #Dev", ["fixture-a", "fixture-b"], 6),
        make("design_trend", "Paleta compartilhada", "bia", "Aqui temos uma paleta #Design", ["fixture-a", "fixture-b"]),
        make("dev_talent", "Primeiro projeto de Caio", "caio", "Projeto de ferramentas locais #DEV"),
        make("design_talent", "Estudo visual de Duda", "duda", "Projeto de uma nova identidade #Design"),
        make("random_post", "Post avulso", "eva", "Pesquisável"),
      ],
      messages: [], comments: [], reposts: [],
    } }));
  });
  await page.goto("/app/populares");
  await expect(page.getByRole("heading", { name: "Em alta", exact: true })).toBeVisible();
  const high = page.getByRole("list", { name: "Conversas em alta" });
  const talents = page.getByRole("region", { name: "Novos talentos" });
  await expect(high.getByRole("listitem")).toHaveCount(2);
  await expect(high.getByText("Segunda da Ana")).toHaveCount(0);
  await expect(talents.getByRole("listitem")).toHaveCount(2);
  await expect(page.getByText("Post avulso")).toHaveCount(0);
  await page.getByRole("button", { name: "#Dev", exact: true }).click();
  await expect(page.getByRole("button", { name: "#Dev", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(high.getByRole("listitem")).toHaveCount(1);
  await expect(high.getByText("Biblioteca em alta")).toBeVisible();
  await expect(talents.getByText("Primeiro projeto de Caio")).toBeVisible();
  await expect(talents.getByText("Estudo visual de Duda")).toHaveCount(0);
  await page.evaluate(() => {
    localStorage.setItem("nullysh-forum-theme", "light");
    dispatchEvent(new StorageEvent("storage", { key: "nullysh-forum-theme", newValue: "light" }));
  });
  await expect(page.locator("html")).toHaveAttribute("data-forum-theme", "light");
  const explore = page.getByRole("region", { name: "Resultados: Tudo" });
  await expect(explore.getByRole("heading", { name: "Conversas em alta" })).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("explorar-em-alta-mobile.png"), animations: "disabled" });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.screenshot({ path: info.outputPath("explorar-em-alta-desktop.png") });
  await page.getByRole("searchbox").fill("pesquisavel");
  await expect(page.getByRole("link", { name: /Post avulso/ })).toBeVisible();
  await page.getByRole("searchbox").clear();
  await expect(page.getByRole("button", { name: "#Dev", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "#IA", exact: true }).click();
  await expect(page.getByText("Ainda não há publicações em alta neste tema.")).toBeVisible();
  await expect(talents.getByText("Ainda não há novos criadores neste tema.")).toBeVisible();
});
