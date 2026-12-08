import { expect, test } from "@playwright/test";

const origin = "http://127.0.0.1:4179";
const path = "/audit-fixture-image-";
const pixel = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEklEQVR4nGNQarL5jw8zjAwFAHl7d8GmHYGfAAAAAElFTkSuQmCC",
  "base64",
);

test("carrega fotos só perto da tela, sem mover o feed nem baixar uma foto VIP bloqueada", async ({ context, page }) => {
  const requested: string[] = [];
  let releaseFirst!: () => void;
  const first = new Promise<void>((resolve) => { releaseFirst = resolve; });
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (!url.pathname.startsWith(path)) return route.continue();
    requested.push(url.pathname);
    if (url.pathname === path + "1.png") await first;
    return route.fulfill({ body: pixel, contentType: "image/png" });
  });
  await context.routeWebSocket("**/*", (route) => {
    if (new URL(route.url()).origin === "ws://127.0.0.1:4179") route.connectToServer();
    else route.close();
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  await page.getByRole("button", { name: "Entrar como membro" }).click();
  await expect(page).toHaveURL(/\/app$/);
  await page.evaluate(({ origin, path }) => {
    const key = "nullysh-forum";
    const data = JSON.parse(localStorage.getItem(key) ?? '{"version":6,"state":{}}');
    data.state.posts = Array.from({ length: 20 }, (_, i) => ({
      id: "audit-media-" + i, authorId: "audit-creator", authorName: "Criador fictício", authorAvatar: "C",
      content: "Foto de teste " + i, imageUrl: origin + path + i + ".png", vipOnly: i === 0,
      createdAt: new Date(Date.UTC(2025, 10, 1, 20 - i)).toISOString(),
      type: "discussion", likes: 0, comments: 0, likedBy: [], dislikedBy: [], savedBy: [],
    }));
    localStorage.setItem(key, JSON.stringify(data));
  }, { origin, path });
  await page.reload({ waitUntil: "domcontentloaded" });

  const frame = (i: number) => page.locator("#post-audit-media-" + i + " [data-media-frame]");
  try {
    await expect(frame(0)).toHaveText(/Mídia exclusiva VIP/);
    await expect(frame(1)).toBeVisible();
    await expect.poll(() => requested.includes(path + "1.png")).toBe(true);
    const before = await frame(1).boundingBox();
    expect(before?.height).toBeGreaterThan(120);
    expect(requested).not.toContain(path + "0.png");
    expect(requested).not.toContain(path + "19.png");
    expect(new Set(requested).size).toBeLessThan(8);
    console.log("[media-perf]", new Set(requested).size, "de 20 fotos solicitadas antes de rolar para o fim");
    releaseFirst();

    await expect.poll(() => frame(1).locator("canvas").evaluate((node) => {
      const canvas = node as HTMLCanvasElement;
      return Array.from(canvas.getContext("2d")!.getImageData(0, 0, 1, 1).data);
    })).toEqual([34, 130, 60, 255]);
    expect((await frame(1).boundingBox())?.height).toBe(before?.height);
    await page.setViewportSize({ width: 430, height: 844 });
    await expect(frame(1).locator("canvas")).toBeVisible();
    expect(requested.filter((url) => url === path + "1.png")).toHaveLength(1);
    await frame(19).scrollIntoViewIfNeeded();
    await expect.poll(() => requested.includes(path + "19.png")).toBe(true);
    expect(requested).not.toContain(path + "0.png");
  } finally {
    releaseFirst();
  }
});
