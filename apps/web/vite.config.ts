import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const bff = process.env.BFF_URL ?? "http://localhost:8787";
const port = process.env.PORT ? Number(process.env.PORT) : undefined;
const proxy = { "/api": bff };

export default defineConfig({
  plugins: [react()],
  server: { port, proxy },
  preview: { port, proxy },
});
