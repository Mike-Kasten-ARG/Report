import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["selector", '[data-theme="dark"]'],
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        "m-dark": "rgb(var(--m-dark) / <alpha-value>)",
        "m-sidebar": "rgb(var(--m-sidebar) / <alpha-value>)",
        "m-card": "rgb(var(--m-card) / <alpha-value>)",
        "m-border": "rgb(var(--m-border) / <alpha-value>)",
        "m-text": "rgb(var(--m-text) / <alpha-value>)",
        "m-text-muted": "rgb(var(--m-text-muted) / <alpha-value>)",
        "m-accent": "rgb(var(--m-accent) / <alpha-value>)",
        "m-on-accent": "rgb(var(--m-on-accent) / <alpha-value>)",
        "m-accent-2": "rgb(var(--m-accent-2) / <alpha-value>)",
        "m-btn-primary": "rgb(var(--m-btn-primary-bg) / <alpha-value>)",
        "m-btn-primary-fg": "rgb(var(--m-btn-primary-fg) / <alpha-value>)",
        "kpi-primary": "rgb(var(--kpi-primary) / <alpha-value>)",
        "kpi-secondary": "rgb(var(--kpi-secondary) / <alpha-value>)",
        "alert-critical": "rgb(var(--alert-critical) / <alpha-value>)",
        "alert-ok": "rgb(var(--alert-ok) / <alpha-value>)",
        forecast: "rgb(var(--forecast) / <alpha-value>)",
        commentary: "rgb(var(--commentary) / <alpha-value>)",
        drill: "rgb(var(--drill) / <alpha-value>)",
      },
    },
  },
  plugins: [],
};

export default config;
