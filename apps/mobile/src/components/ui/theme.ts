import { Platform } from "react-native";

export const Colors = {
  light: {
    background: "#F9FAFB", // Crisp off-white startup background
    surface: "#FFFFFF",    // Pure white panel
    panel: "#F3F4F6",      // Very clean light grey
    border: "#E5E7EB",     // Thin slate border
    text: "#0A0D14",       // Premium startup ink black
    textSecondary: "#4B5563", // Dark slate secondary
    textMuted: "#9CA3AF",   // Soft grey muted
    primary: "#00A4E4",    // Yoco electric sky cyan
    primaryLight: "#EFFBFF", // Sky cyan tinted light fill
    primaryText: "#0084B6",
    secondary: "#10B981",  // Mint green accent
    secondaryLight: "#ECFDF5",
    secondaryText: "#10B981",
    success: "#10B981",    // Crisp green success
    successLight: "#ECFDF5",
    successText: "#10B981",
    error: "#EF4444",      // Clean red warning
    errorLight: "#FEF2F2",
    errorText: "#EF4444",
    warning: "#F59E0B",    // Startup amber warning
    warningLight: "#FEF3C7",
    warningText: "#F59E0B",
    white: "#FFFFFF",
    black: "#0A0D14",
    shadow: "rgba(0, 0, 0, 0.03)",
  },
  dark: {
    background: "#080C14",  // Near-black ink space background
    surface: "#0F1420",     // Premium dark navy obsidian surface
    panel: "#1A2030",       // Lighter dark navy
    border: "#252D3F",      // Crisp dark border
    text: "#F9FAFB",        // Off-white clean text
    textSecondary: "#9CA3AF",
    textMuted: "#6B7280",
    primary: "#00B4F0",     // Bright electric cyan blue
    primaryLight: "#0D2E45",
    primaryText: "#38BDF8",
    secondary: "#10B981",
    secondaryLight: "#064E3B",
    secondaryText: "#34D399",
    success: "#10B981",
    successLight: "#064E3B",
    successText: "#34D399",
    error: "#EF4444",
    errorLight: "#450A0A",
    errorText: "#F87171",
    warning: "#F59E0B",
    warningLight: "#451A03",
    warningText: "#FBBF24",
    white: "#FFFFFF",
    black: "#000000",
    shadow: "rgba(0, 0, 0, 0.2)",
  },
} as const;

export type ThemeColors = typeof Colors.light;
export type ColorKey = keyof ThemeColors;

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  "2xl": 28,
  "3xl": 40,
  "4xl": 56,
} as const;

export type SpacingKey = keyof typeof Spacing;

// Sharp, premium rounded corners matching Yoco fintech style (precise, technical, minimal)
// UPDATED: Softer, friendlier bubble-rounded corners (tactile, inviting, consumer-friendly)
export const Radius = {
  none: 0,
  xs: 6,
  sm: 10,
  md: 14,
  lg: 18,
  xl: 22,
  "2xl": 28,
  full: 9999,
} as const;

export type RadiusKey = keyof typeof Radius;

export const Typography = {
  sizes: {
    h1: 32,
    h2: 24,
    h3: 19,
    body: 16,
    bodySm: 15,
    caption: 14,
    code: 14,
  },
  lineHeights: {
    h1: 40,
    h2: 32,
    h3: 26,
    body: 24,
    bodySm: 20,
    caption: 18,
    code: 18,
  },
  weights: {
    normal: "400",
    medium: "500",
    semibold: "600",
    bold: "700",
  },
} as const;

export type TypographyVariant = keyof typeof Typography.sizes;
export type TypographyWeight = keyof typeof Typography.weights;

// Solves Web shadow* prop deprecations by delivering a crisp, CSS-compliant boxShadow for Web view builds
export const Shadows = {
  sm: Platform.select({
    ios: {
      shadowColor: "#000000",
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.04,
      shadowRadius: 1.5,
    },
    android: {
      elevation: 1,
    },
    default: {
      boxShadow: "0 1px 2px 0 rgba(0, 0, 0, 0.03)",
    },
  }),
  md: Platform.select({
    ios: {
      shadowColor: "#000000",
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.06,
      shadowRadius: 3.5,
    },
    android: {
      elevation: 2,
    },
    default: {
      boxShadow: "0 4px 6px -1px rgba(0, 0, 0, 0.04), 0 2px 4px -2px rgba(0, 0, 0, 0.04)",
    },
  }),
  lg: Platform.select({
    ios: {
      shadowColor: "#000000",
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.08,
      shadowRadius: 12.0,
    },
    android: {
      elevation: 4,
    },
    default: {
      boxShadow: "0 10px 15px -3px rgba(0, 0, 0, 0.05), 0 4px 6px -4px rgba(0, 0, 0, 0.05)",
    },
  }),
};

