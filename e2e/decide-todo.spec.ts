import { test, expect } from "./fixtures";

const demo = `http://localhost:${process.env.E2E_DEMO_PORT ?? "8792"}/demo`;
type Row = { id: string; status: string; kind?: string; askedAt: string };

test("decide: a to-do shows steps, a link, where a key goes and I did it / Later / Can't, with no input", async ({ page }, info) => {
  const list = async (): Promise<Row[]> => ((await (await page.request.get(`${demo}/api/decisions`)).json()) as { decisions: Row[] }).decisions;
  await page.goto(`${demo}/`);
  await page.waitForLoadState("networkidle");
  const waiting = (await list()).filter((d) => d.status === "waiting").sort((a, b) => a.askedAt.localeCompare(b.askedAt));
  const todo = waiting.find((d) => d.kind === "todo");
  expect(todo).toBeTruthy();
  for (const d of waiting.slice(0, waiting.indexOf(todo!))) await page.request.post(`${demo}/api/decisions/${d.id}/later`, { data: {} });
  await page.goto(`${demo}/decide`);
  await expect(page.getByTestId("todo")).toBeVisible();
  await expect(page.getByTestId("todo-steps").locator("li").first()).toBeVisible();
  await expect(page.getByTestId("todo-link")).toHaveAttribute("href", /^https?:\/\//);
  await expect(page.getByTestId("todo-done")).toHaveText("I did it");
  await expect(page.getByTestId("todo-later")).toBeVisible();
  await expect(page.getByTestId("todo-cant")).toBeVisible();
  await expect(page.locator("input")).toHaveCount(0);
  await page.screenshot({ path: `e2e-screenshots/decide-todo-${info.project.name}.png` });
  await page.getByTestId("todo-done").click();
  await expect(page.getByTestId("undo-bar")).toContainText("Marked done");
});
