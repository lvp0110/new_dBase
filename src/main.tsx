import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/montserrat/cyrillic-400.css";
import "@fontsource/montserrat/cyrillic-400-italic.css";
import "@fontsource/montserrat/latin-400.css";
import "@fontsource/montserrat/cyrillic-500.css";
import "@fontsource/montserrat/latin-500.css";
import "@fontsource/montserrat/cyrillic-600.css";
import "@fontsource/montserrat/latin-600.css";
import App from "./App.tsx";
import { loadPortalCatalog } from "./lib/storage.ts";
import { applyTheme, getStoredTheme } from "./lib/theme.ts";
import "./index.css";

applyTheme(getStoredTheme());

void loadPortalCatalog().finally(() => {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
