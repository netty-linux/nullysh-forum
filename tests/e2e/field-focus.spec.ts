import { expect, test, type Locator, type Page } from "@playwright/test";

async function expectTabFocus(page: Page, field: Locator) {
  await expect(field).toBeVisible();
  for (let index = 0; index < 64; index++) {
    await page.keyboard.press("Tab");
    if (await field.evaluate((element) => element === document.activeElement)) break;
  }
  await expect(field).toBeFocused();
  await expect(field).toHaveCSS("outline-style", "none");
  await expect(field).toHaveCSS("box-shadow", "none");

  const wrapper = field.locator("..");
  await expect(wrapper).not.toHaveCSS("border-radius", "0px");
  await expect(wrapper).not.toHaveCSS("box-shadow", "none");
  await page.keyboard.press("Tab");
  await expect(wrapper).toHaveCSS("box-shadow", "none");
}

for (const theme of ["light", "dark"] as const) {
  test(`campos conservam o foco por teclado no tema ${theme}`, async ({ baseURL, context, page }) => {
    const origin = new URL(baseURL!).origin;
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url());
      return url.origin === origin || url.protocol === "data:" || url.protocol === "blob:"
        ? route.continue() : route.abort();
    });
    await context.routeWebSocket("**/*", (route) => {
      if (new URL(route.url()).host === new URL(origin).host) route.connectToServer();
      else route.close();
    });
    await page.addInitScript((value) => localStorage.setItem("nullysh-forum-theme", value), theme);
    await page.goto("/login");
    await expectTabFocus(page, page.getByPlaceholder("Ex.: Netty"));
    await page.getByRole("button", { name: "Entrar como membro" }).click();
    await expect(page).toHaveURL(/\/app$/);

    await page.goto("/app/populares");
    await expect(page.locator("html")).toHaveAttribute("data-forum-theme", theme);
    await expectTabFocus(page, page.getByRole("searchbox", { name: "Buscar no fórum" }));

    await page.goto("/app/settings/conta/bio");
    await expectTabFocus(page, page.getByLabel("Sua bio"));

    await page.goto("/app/settings/conta/email");
    await expectTabFocus(page, page.getByLabel("Novo e-mail"));

    await page.goto("/app");
    await page.getByRole("button", { name: "Nova postagem" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Adicionar GIF" }).click();
    await expectTabFocus(page, dialog.getByPlaceholder("Buscar GIF…"));
  });
}
