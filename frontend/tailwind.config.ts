import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // "Signal" palette — grounded in the product's subject: broadcast
        // connectivity. Teal reads as "online/live", indigo as structural
        // chrome, amber as vouchers/attention states.
        signal: {
          DEFAULT: "#05C7A6",
          50: "#E5FBF7",
          100: "#C0F5EA",
          300: "#5FE3C9",
          500: "#05C7A6",
          600: "#049A83",
          700: "#037560",
        },
        ink: {
          950: "#080B14",
          900: "#0A0E1A",
          800: "#111726",
          700: "#1A2233",
          600: "#28324A",
        },
        mist: {
          50: "#F6F8FB",
          100: "#EEF1F7",
          200: "#DFE4EE",
        },
        indigo: {
          DEFAULT: "#6366F1",
          600: "#5457E5",
        },
        amber: {
          DEFAULT: "#F5A623",
        },
        danger: {
          DEFAULT: "#EF4444",
        },
      },
      fontFamily: {
        display: ["var(--font-sora)", "sans-serif"],
        body: ["var(--font-inter)", "sans-serif"],
        mono: ["var(--font-jetbrains)", "monospace"],
      },
      backgroundImage: {
        "signal-mesh":
          "radial-gradient(circle at 20% 20%, rgba(5,199,166,0.18), transparent 40%), radial-gradient(circle at 80% 0%, rgba(99,102,241,0.14), transparent 45%), radial-gradient(circle at 50% 100%, rgba(5,199,166,0.10), transparent 50%)",
      },
      boxShadow: {
        glass: "0 8px 32px rgba(8, 11, 20, 0.24)",
        "glass-sm": "0 2px 12px rgba(8, 11, 20, 0.16)",
      },
      borderRadius: {
        xl2: "1.25rem",
      },
      keyframes: {
        "pulse-ring": {
          "0%": { transform: "scale(0.9)", opacity: "0.8" },
          "80%": { transform: "scale(1.8)", opacity: "0" },
          "100%": { transform: "scale(1.8)", opacity: "0" },
        },
      },
      animation: {
        "pulse-ring": "pulse-ring 2.2s cubic-bezier(0.2,0.6,0.4,1) infinite",
      },
    },
  },
  plugins: [],
};

export default config;
