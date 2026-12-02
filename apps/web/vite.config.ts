import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const bff = process.env.BFF_URL ?? "http://localhost:8787";
const port = process.env.PORT ? Number(process.env.PORT) : undefined;
const proxy = { "/api": bff };
// DEMO_BUILD=1 builds the public demo: served under /demo/, into dist-demo, so the private build in dist is untouched.
const demo = process.env.DEMO_BUILD === "1";

export default defineConfig({
  plugins: [react()],
  base: demo ? "/demo/" : "/",
  build: { outDir: demo ? "dist-demo" : "dist" },
  server: { port, proxy },
  preview: { port, proxy },
});
