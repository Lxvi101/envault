import type { Config } from "tailwindcss";

const color = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      // Defined in src/index.css, for light and dark mode.
      colors: {
        canvas: color("canvas"),
        list: color("list"),
        sidebar: color("sidebar"),
        raised: color("raised"),
        line: color("line"),
        ink: color("ink"),
        muted: color("muted"),
        accent: color("accent"),
        label: color("label"),
        danger: color("danger"),
        warning: color("warning"),
        success: color("success"),
      },
      fontFamily: {
        sans: ["-apple-system", "BlinkMacSystemFont", "Inter", "Segoe UI", "Roboto", "sans-serif"],
        mono: ["ui-monospace", "SF Mono", "Menlo", "Cascadia Mono", "Consolas", "DejaVu Sans Mono", "monospace"],
      },
      fontSize: {
        "2xs": ["11px", "15px"],
        xs: ["12px", "16px"],
        sm: ["13px", "18px"],
        base: ["14px", "20px"],
      },
      boxShadow: {
        popover: "0 0 0 1px rgb(0 0 0 / 0.06), 0 10px 30px rgb(0 0 0 / 0.18)",
        dialog: "0 0 0 1px rgb(0 0 0 / 0.06), 0 24px 70px rgb(0 0 0 / 0.32)",
      },
    },
  },
} satisfies Config;
