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
        primary: "#c2185b",
        "dark-bg": "#1a1024",
        "dark-card": "#1e1533",
        "dark-border": "#2d2145",
        "dark-text": "#e0d6f0",
      },
    },
  },
  plugins: [],
};
export default config;