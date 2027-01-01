import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AppProvider } from "@/lib/store";
import { Footer, Header, ToastHost } from "@/components/Shell";

export const metadata: Metadata = {
  metadataBase: new URL("https://meerafoodi.xyz"),
  title: {
    default: "Meera Foodi — খাবার, গ্রোসারি, রাইড ও আরও সব এক অ্যাপে",
    template: "%s · Meera Foodi",
  },
  description:
    "Meera Foodi is Bangladesh's everyday super app — food delivery, grocery, shopping, parcel and rides in one place. ঢাকায় দ্রুত ডেলিভারি ও ক্যাশ অন ডেলিভারি।",
  applicationName: "Meera Foodi",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [{ url: "/brand/favicon-48.png?v=2.12.2", sizes: "48x48", type: "image/png" }],
    apple: [{ url: "/brand/icon-original.png?v=2.12.2" }],
  },
  openGraph: {
    title: "Meera Foodi — Everything you need, one app",
    description: "Food, grocery, shopping, parcel and rides across Dhaka.",
    url: "https://meerafoodi.xyz",
    siteName: "Meera Foodi",
    locale: "bn_BD",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Meera Foodi",
    description: "Food, grocery, shopping, parcel and rides across Dhaka.",
  },
};

export const viewport: Viewport = {
  themeColor: "#C8440B",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="bn" suppressHydrationWarning>
      <head>
        {/* Self-hosted fonts (Hind Siliguri + Poppins) so the app also works fully offline. */}
        <link rel="preload" href="/fonts/fonts.css" as="style" />
        <link rel="stylesheet" href="/fonts/fonts.css" />
        {/* MapLibre GL JS 5.24.2 (BSD-3) is vendored as a UMD build under /vendor; loaded by LiveMap only when needed. */}
        <link rel="stylesheet" href="/vendor/maplibre-gl.css" />
      </head>
      <body>
        <AppProvider>
          <Header />
          <main>{children}</main>
          <Footer />
          <ToastHost />
        </AppProvider>
      </body>
    </html>
  );
}
