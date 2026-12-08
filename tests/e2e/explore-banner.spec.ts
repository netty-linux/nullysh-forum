import { expect, test } from "@playwright/test";

test("Explorar renders the illustrated banner without hiding search or overflowing", async ({ page }, info) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Entrar como membro" }).click();
  await expect(page).toHaveURL(/\/app$/);
  const character = page.waitForResponse((r) => r.url().endsWith("/images/brusha/figure-explore-climb.svg"));
  await page.goto("/app/populares");
  expect((await character).ok()).toBeTruthy();
  const title = page.getByRole("heading", { name: "Explorar", exact: true });
  const banner = title.locator("xpath=ancestor::header");
  const art = banner.locator("[data-explore-art]");
  const compass = banner.locator("[data-explore-heading-icon]");
  await expect(compass).toHaveAttribute("aria-hidden", "true");
  await expect(compass).toHaveCSS("width", "21px");
  await expect(art.locator("[data-explore-cliff]")).toBeVisible();
  await expect(art.locator("[data-explore-symbiosis]")).toBeVisible();
  await expect(art.locator("[data-explore-lunar-surface]")).toHaveCount(0);
  const search = page.getByRole("searchbox");
  await expect(art).toHaveAttribute("aria-hidden", "true");
  for (const theme of ["light", "dark"]) {
    await page.evaluate((value) => {
      localStorage.setItem("nullysh-forum-theme", value);
      dispatchEvent(new StorageEvent("storage", { key: "nullysh-forum-theme", newValue: value }));
    }, theme);
    await expect(page.locator("html")).toHaveAttribute("data-forum-theme", theme);
    for (const width of [320, 390, 960, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(title).toBeVisible();
      await expect(art).toBeVisible();
      const [bannerBox, titleBox, artBox, searchBox] = await Promise.all([
        banner.boundingBox(), title.boundingBox(), art.boundingBox(), search.boundingBox(),
      ]);
      expect(bannerBox).toBeTruthy();
      expect(titleBox!.x).toBeLessThan(artBox!.x);
      expect(artBox!.x + artBox!.width).toBeLessThanOrEqual(bannerBox!.x + bannerBox!.width);
      expect(searchBox!.y).toBeGreaterThan(bannerBox!.y + bannerBox!.height);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      if (width === 320 || width === 960) {
        await banner.screenshot({ path: info.outputPath(`banner-${theme}-${width}.png`) });
      }
    }
  }
});
