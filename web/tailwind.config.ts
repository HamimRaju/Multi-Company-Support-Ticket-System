import type { Config } from "tailwindcss";
// Design tokens ported verbatim from the Stitch screens in web/stitch/
// (coral #D43A2C primary, canvas #F7F5F8, PT Serif/Sans/Mono). Implemented 1:1
// against those files — this supersedes the earlier plum remap experiment.
export default {
  darkMode: "class",
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        coral: "#D43A2C", "on-coral": "#FFFFFF", "coral-hover": "#B82E22",
        "coral-container": "#FFDAD5", "on-coral-container": "#690001", "coral-subtle": "#FFEDEA",
        canvas: "#F7F5F8", "on-canvas": "#0B1221", surface: "#FFFFFF", "on-surface": "#0B1221",
        "surface-muted": "#F2F4F8", "on-surface-muted": "#334155",
        "surface-subtle": "#FAFBFC", "on-surface-subtle": "#526075",
        outline: "#CBD5E1", "outline-subtle": "#E2E8F0",
        error: "#BA1A1A", "on-error": "#FFFFFF", "error-container": "#FFEDEA", "on-error-container": "#410002",
        warning: "#9A5B00", "on-warning": "#FFFFFF", "warning-container": "#FEF3C7", "on-warning-container": "#451A03",
        success: "#146C43", "on-success": "#FFFFFF", "success-container": "#E6F4EA", "on-success-container": "#0A3622",
      },
      borderRadius: { sm: "4px", DEFAULT: "8px", md: "12px", lg: "16px", xl: "24px", full: "9999px" },
      spacing: { "gutter-xs": "4px", "gutter-sm": "8px", "gutter-md": "16px", "gutter-lg": "24px", "gutter-xl": "32px", "card-pad": "40px", "page-margin": "24px" },
      fontFamily: {
        display: ['"PT Serif"', "sans-serif"], headline: ['"PT Serif"', "sans-serif"],
        title: ['"PT Sans"', "sans-serif"], body: ['"PT Sans"', "sans-serif"], label: ['"PT Sans"', "sans-serif"],
        mono: ['"PT Mono"', "monospace"],
      },
      fontSize: {
        "display-lg": ["36px", { lineHeight: "42px", letterSpacing: "-0.4px", fontWeight: "700" }],
        "display-lg-mobile": ["28px", { lineHeight: "34px", letterSpacing: "-0.25px", fontWeight: "700" }],
        "headline-md": ["26px", { lineHeight: "32px", letterSpacing: "-0.2px", fontWeight: "700" }],
        "title-lg": ["20px", { lineHeight: "28px", letterSpacing: "-0.1px", fontWeight: "700" }],
        "title-md": ["16px", { lineHeight: "24px", letterSpacing: "0px", fontWeight: "700" }],
        "body-lg": ["16px", { lineHeight: "24px", letterSpacing: "0px", fontWeight: "400" }],
        "body-md": ["14px", { lineHeight: "20px", letterSpacing: "0px", fontWeight: "400" }],
        "body-sm": ["13px", { lineHeight: "18px", letterSpacing: "0px", fontWeight: "400" }],
        "label-lg": ["14px", { lineHeight: "20px", letterSpacing: "0.1px", fontWeight: "700" }],
        "label-sm": ["12px", { lineHeight: "16px", letterSpacing: "0.4px", fontWeight: "700" }],
        "mono-sm": ["12px", { lineHeight: "16px", letterSpacing: "0px", fontWeight: "400" }],
      },
      transitionDuration: { "state-change": "120ms", "surface-enter": "220ms", "surface-exit": "150ms" },
      transitionTimingFunction: { "state-change": "ease-out", "surface-enter": "cubic-bezier(0.2, 0, 0, 1)", "surface-exit": "cubic-bezier(0.3, 0, 1, 1)" },
    },
  },
  plugins: [],
} satisfies Config;
