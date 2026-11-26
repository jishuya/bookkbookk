import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { AuthProvider } from "./auth";
import { AppRoutes } from "./routes";
import { PwaUpdate } from "./PwaUpdate";
import { syncTheme } from "./ThemeSetting";
import { FeedbackProvider } from "./feedback";
import "./styles.css";
import "./bookku.css";
import "./account.css";

const colorPreference = matchMedia("(prefers-color-scheme: dark)");
colorPreference.addEventListener("change", () => syncTheme());
window.addEventListener("storage", (event) => { if (event.key === `${__STORAGE_PREFIX__}.theme` || !event.key) syncTheme(); });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <FeedbackProvider><AuthProvider><PwaUpdate /><AppRoutes /></AuthProvider></FeedbackProvider>
    </BrowserRouter>
  </StrictMode>,
);

