import { test, expect } from "@playwright/test";

test("ask: preview, edit, file, then Build now once", async ({ page }, info) => {
  // Phone and desktop share one BFF, so each picks its own project: the second Build now on one project would rightly say "Already running".
  const project = info.project.name === "phone" ? "harbor" : "quill";
  await page.goto("/ask");
  await page.getByTestId("idea-text").fill("Lantern crashes when I share a list");
  await page.getByTestId("preview").click();
  await expect(page.getByTestId("project")).toHaveValue("lantern");
  await expect(page.getByTestId("type")).toHaveValue("bug");
  await expect(page.getByTestId("title")).toHaveValue("Lantern crashes when I share a list");
  await expect(page.getByTestId("done-when")).not.toHaveValue("");

  await page.getByTestId("project").selectOption(project);
  await page.getByTestId("type").selectOption("improvement");
  await page.getByTestId("title").fill("Share a list without a crash");
  await page.getByTestId("why").fill("Sharing breaks the app");
  await page.getByTestId("done-when").fill("Sharing works");
  await page.screenshot({ path: `e2e-screenshots/ask-preview-${info.project.name}.png` });

  await page.getByTestId("file-it").click();
  await expect(page.getByTestId("card-id")).toHaveText(/^T-\d+$/);
  await expect(page.getByTestId("created")).toContainText(project);
  await expect(page.getByTestId("card-link")).toHaveAttribute("href", /^https:\/\//);

  await page.getByTestId("build-now").click();
  await expect(page.getByTestId("started")).toContainText("Started");
  await expect(page.getByTestId("watch-link")).toHaveAttribute("href", `/watch?project=${project}`);
  await page.screenshot({ path: `e2e-screenshots/ask-done-${info.project.name}.png` });
});

test("ask: home links to Ask", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("nav-ask").click();
  await expect(page).toHaveURL(/\/ask$/);
  await expect(page.getByTestId("preview")).toBeDisabled();
});
