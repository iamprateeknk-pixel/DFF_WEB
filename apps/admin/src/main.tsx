import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@dff/design-tokens/tokens.css";
import { AdminApp } from "./App";

const rootEl = document.getElementById("root");
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <AdminApp />
    </StrictMode>,
  );
}
