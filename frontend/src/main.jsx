import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import "./index.css";

import App from "./App.jsx";
import PlatformPortal from "./pages/Platform/PlatformPortal.jsx";

const isPlatform =
  new URLSearchParams(
    window.location.search
  ).get("portal") === "platform";

createRoot(
  document.getElementById("root")
).render(
  <StrictMode>
    {isPlatform ? <PlatformPortal /> : <App />}
  </StrictMode>
);