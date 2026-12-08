import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const origin = "http://127.0.0.1:4179";

test("baixa apenas os dados do perfil local e mostra só as próprias denúncias", async ({ page, context }) => {
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    return url.origin === origin || ["data:", "blob:"].includes(url.protocol) ? route.continue() : route.abort();
  });
  await context.routeWebSocket("**/*", (route) => {
    if (new URL(route.url()).origin === "ws://127.0.0.1:4179") route.connectToServer();
    else route.close();
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  await page.getByRole("button", { name: "Entrar como membro" }).click();
  await expect(page).toHaveURL(/\/app$/);
  const demoAuthor = await page.evaluate(() => {
    const auth = JSON.parse(localStorage.getItem("nullysh-auth")!);
    const userId = auth.state.currentUserId as string;
    const user = auth.state.users.find((item: { id: string }) => item.id === userId);
    const createdAt = new Date().toISOString();
    const base = {
      authorAvatar: "T", type: "discussion", likes: 0, dislikes: 0, comments: 0, likedBy: [],
      dislikedBy: [], savedBy: [], createdAt, vipOnly: false,
    };
    localStorage.setItem("nullysh-forum", JSON.stringify({ version: 6, state: {
      posts: [
        { ...base, id: "post_archive_mine", authorId: userId, authorName: user.name, content: "Meu teste de exportação" },
        { ...base, id: "post_archive_other", authorId: "archive-other", authorName: "Outro membro", content: "CONTEÚDO DO OUTRO MEMBRO" },
      ],
      comments: [], messages: [], reposts: [],
    } }));
    localStorage.setItem("nullysh-reports", JSON.stringify({ version: 0, state: { reports: [{
      id: "report_other", postId: "some_other_post", reporterId: "archive-other", reporterName: "Outro membro",
      reason: "hate", note: "NOTA PRIVADA DA OUTRA CONTA", createdAt, status: "open",
    }] } }));
    return user.name as string;
  });
  await page.reload();
  const target = page.locator("#post-post_archive_other");
  await target.getByRole("button", { name: "Opções do post" }).click();
  await target.getByRole("menuitem", { name: "Denunciar" }).click();
  const modal = page.getByRole("dialog", { name: "Denunciar postagem" });
  await modal.getByRole("button", { name: "Registrar denúncia" }).click();
  await expect(page.getByRole("heading", { name: "Denúncia registrada neste navegador" })).toBeVisible();
  await expect(page.getByText("Ele não foi enviado", { exact: false })).toBeVisible();

  await page.goto("/app/settings/dados");
  const history = page.getByRole("region", { name: "Minhas denúncias locais" });
  await expect(history.getByRole("listitem")).toHaveCount(1);
  await expect(history).toContainText("Spam ou golpes");
  await expect(history).not.toContainText("Discurso de ódio");
  const requested = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar dados locais" }).click();
  const download = await requested;
  expect(download.suggestedFilename()).toMatch(/^nullysh-dados-locais-\d{4}-\d{2}-\d{2}\.json$/);
  const text = await readFile(await download.path(), "utf8");
  const archive = JSON.parse(text);
  expect(archive.profile.name).toBe(demoAuthor);
  expect(archive.posts).toHaveLength(1);
  expect(archive.posts[0].content).toBe("Meu teste de exportação");
  expect(archive.reports.map((row: { reason: string }) => row.reason)).toEqual(["spam"]);
  expect(text).not.toMatch(/CONTEÚDO DO OUTRO MEMBRO|NOTA PRIVADA|"password"|"email"|archive_other/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

