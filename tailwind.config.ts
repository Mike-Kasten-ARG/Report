import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        "m-dark": "#1a1024",
        "m-sidebar": "#130d1a",
        "m-card": "#231a30",
        "m-border": "#2d2240",
        "m-text": "#ffffff",
        "m-text-muted": "#9e8fb8",
        "m-accent": "#c2185b",
      },
    },
  },
  plugins: [],
};

export default config;
