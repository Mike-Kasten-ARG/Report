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
        'm-dark': '#1a1024',
        'm-card': '#2d1b4e',
        'm-card-hover': '#3d2b5e',
        'm-accent': '#c2185b',
        'm-accent-light': '#e91e63',
        'm-sidebar': '#1e1033',
        'm-border': '#3d2b5e',
        'm-text': '#e0e0e0',
        'm-text-muted': '#9e9e9e',
      },
    },
  },
  plugins: [],
};
export default config;