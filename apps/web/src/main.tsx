import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.js";
import { applyVoiceTheme } from "./theme/voice.js";

const root = document.getElementById("root");
if (!root) throw new Error("missing #root");
applyVoiceTheme(document.documentElement);
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
