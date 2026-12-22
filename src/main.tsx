import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { toast as sonnerToast } from "sonner";
import { friendlyError } from "@/lib/friendlyError";
import { registerServiceWorker } from "@/lib/pwa/registerSW";
import { initObservability } from "@/lib/observability/init";
import GlobalErrorBoundary from "@/components/shared/GlobalErrorBoundary";

// Les refus de droits et erreurs techniques affichés via sonner sont traduits en français clair.
const sonnerError = sonnerToast.error;
sonnerToast.error = ((message: unknown, data?: unknown) =>
  sonnerError(typeof message === "string" ? friendlyError({ message }) : (message as never), data as never)) as typeof sonnerToast.error;

initObservability();

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <GlobalErrorBoundary>
      <App />
    </GlobalErrorBoundary>
  </React.StrictMode>
);

registerServiceWorker();
