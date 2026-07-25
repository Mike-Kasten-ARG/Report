import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        "m-dark": "#1a1024",
        "m-sidebar": "#0f0a1a",
        "m-card": "#1e1533",
        "m-border": "#2d2145",
        "m-text": "#e0d6f0",
        "m-text-muted": "#9e8cb8",
        "m-accent": "#c2185b",
      },
    },
  },
  plugins: [],
};
export default config;
