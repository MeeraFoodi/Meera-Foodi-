/**
 * Meera Foodi design tokens — single source of truth shared by web and mobile.
 * Logo colours must not be changed.
 */
export const brand = {
  red: "#D62839",
  green: "#083D2E",
  amber: "#F4A300",
  amberDark: "#D48C00",
} as const;

export const spacing = [4, 8, 12, 16, 24, 32] as const;
export const radii = { sm: 8, md: 12, lg: 20 } as const;
export const touchTarget = 48;

export const lightTheme = {
  bg: "#FFF9F5",
  surface: "#FFFFFF",
  surfaceAlt: "#FFF1E8",
  ink: "#10231D",
  inkMuted: "#5C6B65",
  border: "#F0E2D8",
  primary: brand.red,
  primaryInk: "#FFFFFF",
  success: brand.green,
  warning: brand.amber,
  warningInk: brand.green,
  danger: "#B42318",
} as const;

export const darkTheme = {
  bg: "#0F1512",
  surface: "#18211D",
  surfaceAlt: "#1F2B26",
  ink: "#F4F7F5",
  inkMuted: "#A7B6AF",
  border: "#2A3832",
  primary: brand.red,
  primaryInk: "#FFFFFF",
  success: "#39B58A",
  warning: brand.amber,
  warningInk: brand.green,
  danger: "#F97066",
} as const;

export const fonts = {
  bengali: '"Hind Siliguri", "Noto Sans Bengali", system-ui, sans-serif',
  heading: '"Poppins", "Hind Siliguri", system-ui, sans-serif',
} as const;

export const brandCopy = {
  name: "Meera Foodi",
  nameBn: "মীরা ফুডি",
  domain: "meerafoodi.xyz",
  currency: "BDT",
  currencySymbol: "৳",
  locale: "bn-BD",
  timezone: "Asia/Dhaka",
  phonePrefix: "+880",
} as const;
