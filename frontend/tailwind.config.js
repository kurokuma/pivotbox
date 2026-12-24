/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Neutral grey-blue surfaces. Each level is a visible step lighter, so
        // panels separate by tone and borders are left for inputs.
        bg: "#0f1115",
        panel: "#171a22",
        panelSoft: "#1e232d",
        raised: "#282e3a",
        line: "#2b303b",
        lineSoft: "#232833",
        accent: "#5a9fd4",
        accentSoft: "#2f4d68",
        accentStrong: "#7ab8e8",
        text: "#dfe3ea",
        muted: "#9aa2b1",
        subtle: "#7d8596",
        warn: "#d69a44",
        danger: "#d3646d",
        ok: "#5fae7f",
      },
      fontFamily: {
        sans: [
          "system-ui",
          "-apple-system",
          "Segoe UI",
          "Roboto",
          "Helvetica Neue",
          "Arial",
          "sans-serif",
        ],
        mono: [
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "Consolas",
          "Liberation Mono",
          "monospace",
        ],
      },
      fontSize: {
        // Denser default scale for a tool that shows a lot at once.
        xs: ["0.75rem", { lineHeight: "1.1rem" }],
        sm: ["0.8125rem", { lineHeight: "1.25rem" }],
        base: ["0.875rem", { lineHeight: "1.375rem" }],
      },
    },
  },
  plugins: [],
};
