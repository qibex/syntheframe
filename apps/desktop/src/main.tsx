import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/tokens.css";
import { App } from "./App";
import { RenderStagePage } from "./features/render/RenderStagePage";

const rootEl = document.getElementById("root");
if (!rootEl) {
  throw new Error("Не знайдено кореневий елемент #root");
}

const isRenderStage =
  window.location.pathname === "/render-stage" ||
  window.location.hash === "#/render-stage";

createRoot(rootEl).render(
  <StrictMode>
    {isRenderStage ? <RenderStagePage /> : <App />}
  </StrictMode>
);
