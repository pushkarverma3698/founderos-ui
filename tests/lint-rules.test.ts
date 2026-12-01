import { describe, expect, it } from "vitest";
import { ESLint } from "eslint";

const eslint = new ESLint({ cwd: process.cwd() });

async function ruleIds(code: string, filePath: string) {
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? []).map((m) => m.ruleId);
}

describe("lint guards", () => {
  it("fails when apps/web imports from apps/bff", async () => {
    const ids = await ruleIds('import { app } from "../../bff/src/app";\nexport const a = app;\n', "apps/web/src/bad.ts");
    expect(ids).toContain("no-restricted-imports");
  });

  it("allows apps/web importing the contract", async () => {
    const ids = await ruleIds('import { HealthSchema } from "@founderos/contract";\nexport const h = HealthSchema;\n', "apps/web/src/ok.ts");
    expect(ids).not.toContain("no-restricted-imports");
  });

  it("fails on a source file over 400 lines", async () => {
    const code = Array.from({ length: 401 }, (_, i) => `export const v${i} = ${i};`).join("\n") + "\n";
    expect(await ruleIds(code, "apps/bff/src/big.ts")).toContain("max-lines");
  });

  it("fails on a double cast through unknown", async () => {
    const ids = await ruleIds("const x = 1;\nexport const y = x as unknown as string;\n", "apps/bff/src/cast.ts");
    expect(ids).toContain("no-restricted-syntax");
  });
});
