import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, id: string, ...args: unknown[]) {
      return id === "webgl2" ? null : Reflect.apply(original, this, [id, ...args]);
    } as typeof original;
  });
});

test("o Venom da home acompanha o mouse e abre o login mesmo sem WebGL", async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  const button = page.getByRole("button", { name: "Entrar no fórum", exact: true });
  const svg = page.locator("[data-venom-svg]");
  await expect(svg).toHaveCount(1);
  await button.scrollIntoViewIfNeeded();
  await expect.poll(() => button.evaluate(el => getComputedStyle(el).pointerEvents)).not.toBe("none");
  await expect.poll(() => button.evaluate(el => getComputedStyle(el.closest(".lm-enter")!).opacity)).toBe("1");
  const b = (await button.boundingBox())!;
  await page.mouse.move(b.x + b.width * .7, b.y - 23, { steps: 5 });
  await expect(svg).toHaveAttribute("data-reaching", "");
  const middle = svg.locator("path").nth(1);
  const first = await middle.getAttribute("d");
  expect(first).not.toMatch(/NaN|Infinity/);
  await page.mouse.move(b.x + b.width + 32, b.y + b.height * .8);
  await expect.poll(() => middle.getAttribute("d")).not.toBe(first);
  await page.screenshot({ path: info.outputPath("venom-home-hover.png"), caret: "initial" });
  await button.click();
  await expect(page).toHaveURL(/\/login$/);
});

test("o efeito respeita movimento reduzido e pode ser ativado explicitamente", async ({ page }) => {
  await page.goto("/");
  const toggle = page.getByRole("button", { name: "Animar botão" });
  await expect(toggle).toBeVisible();
  await expect(page.locator("[data-venom-svg]")).toHaveCount(0);
  await toggle.click();
  await expect(page.locator("[data-venom-svg]")).toHaveCount(1);
  await page.getByRole("button", { name: "Desativar efeito" }).click();
  await expect(page.locator("[data-venom-svg]")).toHaveCount(0);
  await page.getByRole("button", { name: "Entrar no fórum", exact: true }).press("Enter");
  await expect(page).toHaveURL(/\/login$/);
});
