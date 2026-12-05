import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        ink: {
          950: "#070b12",
          900: "#0b1220",
          850: "#0f1829",
          800: "#131f33",
          700: "#1c2b44",
        },
        brand: {
          50: "#eafff7",
          100: "#c9ffe9",
          300: "#6ef7c5",
          400: "#35e9aa",
          500: "#12cf90",
          600: "#04ab77",
          700: "#06875f",
        },
        accent: {
          400: "#63b3ff",
          500: "#3b96f5",
        },
      },
      fontFamily: {
        sans: ["var(--font-sans)", "Inter", "system-ui", "sans-serif"],
        display: ["var(--font-display)", "Inter", "system-ui", "sans-serif"],
      },
      boxShadow: {
        glow: "0 0 0 1px rgba(18,207,144,.22), 0 18px 60px -20px rgba(18,207,144,.35)",
      },
    },
  },
  plugins: [],
};
export default config;
