import { expect, test } from "@playwright/test";

test("login mostra a nova composição e permite entrar pelo teclado", async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("/login");
  await expect(page.getByRole("link", { name: "Nullysh Forum — início" })).toHaveAttribute("href", "/");
  await expect(page.getByRole("link", { name: "Voltar ao início" })).toHaveAttribute("href", "/");
  const composition = page.locator("[data-access-composition]");
  await expect(composition.locator("svg:has(feTurbulence)")).toBeVisible();
  await expect(composition.getByRole("region", { name: "Escolher perfil de teste" }))
    .toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(page.getByRole("radio", { name: "Membro" })).toBeChecked();
  const name = page.getByRole("textbox", { name: /Nome de teste/ });
  await page.getByRole("radio", { name: "Membro" }).focus();
  await page.keyboard.press("Tab");
  await expect(name).toBeFocused();
  await expect(name).toHaveCSS("outline-style", "none");
  const nameField = name.locator("..");
  await expect(nameField).not.toHaveCSS("box-shadow", "none");
  await expect(nameField).not.toHaveCSS("border-radius", "0px");
  await expect(name).toHaveCSS("background-color", "rgb(248, 246, 241)");
  await expect(page.getByRole("button", { name: "Entrar como membro" })).toBeEnabled();
  await page.screenshot({ path: info.outputPath("nullysh-acesso-desktop.png") });
  await name.fill("Perfil sintético de teste");
  await name.press("Enter");
  await expect(page).toHaveURL(/\/app$/);
});

test("cadastro usa a mesma composição, cabe em 320px e permite escolher admin local", async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto("/register");
  await expect(page.locator("[data-access-mode]")).toHaveAttribute("data-access-mode", "register");
  await expect(page.getByRole("heading", { name: "Escolher perfil de teste" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await expect(page.getByRole("button", { name: "Entrar como membro" })).toBeEnabled();
  await page.screenshot({ path: info.outputPath("nullysh-acesso-mobile.png"), fullPage: true });
  await page.getByRole("radio", { name: "Admin" }).check();
  await page.getByRole("button", { name: "Entrar como admin" }).click();
  await expect(page).toHaveURL(/\/app$/);
});

test("um atributo externo no body não gera aviso de hidratação", async ({ page }) => {
  const attribute = "__processed_808fb45c-b585-42e3-a51d-461f1e89aa7b__";
  const warnings: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && message.text().includes("A tree hydrated")) {
      warnings.push(message.text());
    }
  });

  await page.addInitScript((name) => {
    const observer = new MutationObserver(() => {
      if (!document.body) return;
      document.body.setAttribute(name, "true");
      observer.disconnect();
    });

    if (document.body) document.body.setAttribute(name, "true");
    else observer.observe(document, { childList: true, subtree: true });
  }, attribute);

  await page.goto("/login");
  await expect(page.locator("body")).toHaveAttribute(attribute, "true");
  await expect(page.getByRole("button", { name: "Entrar como membro" })).toBeEnabled();
  expect(warnings).toEqual([]);
});
