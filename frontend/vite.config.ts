import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

// In production FastAPI serves this build from its own origin, so the UI only
// ever calls same-origin paths. During `npm run dev` those same paths are
// proxied to the locally running backend.
function resolveDevApiTarget(env: Record<string, string>): string {
  const configured = env.VITE_DEV_API_TARGET?.trim();
  if (configured) {
    return configured.replace(/\/$/, "");
  }
  return "http://127.0.0.1:8000";
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, "..", "");
  const target = resolveDevApiTarget(env);

  return {
    plugins: [react()],
    // The single .env at the repository root is shared with the backend.
    envDir: "..",
    build: {
      // FastAPI serves this directory; see backend/app/main.py.
      outDir: "../backend/app/static",
      emptyOutDir: true,
    },
    server: {
      proxy: {
        "/api": target,
        "/rss": target,
        "/health": target,
      },
    },
  };
});
