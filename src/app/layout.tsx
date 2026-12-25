import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import { BRAND } from "@/components/icons";
import { ToastProvider } from "@/components/toast";
import "@/styles/base.css";
import "@/styles/controls.css";
import "@/styles/shell.css";
import "@/styles/ledger.css";
import "@/styles/cheque.css";
import "@/styles/pages.css";
import "@/styles/landing.css";
import "@/styles/print.css";

const anek = localFont({
  src: "../fonts/anek-latin.woff2",
  variable: "--font-anek",
  weight: "100 800",
  display: "swap",
  declarations: [{ prop: "font-stretch", value: "75% 125%" }],
});

/** Accented letters. Fetched only by pages that contain one. */
const anekExt = localFont({
  src: "../fonts/anek-latin-ext.woff2",
  variable: "--font-anek-ext",
  weight: "100 800",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-stretch", value: "75% 125%" },
    { prop: "unicode-range", value: "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1E00-1E9F, U+1EF2-1EFF, U+20A0-20AB, U+20AD-20C0" },
  ],
});

const description =
  "A register for post-dated cheques. See whether you can still cover your own cheques if some of your customers' cheques bounce.";

// Where link previews point. Vercel knows its own address, anywhere else SITE_URL gives it.
const site = process.env.SITE_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL || "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(/^https?:/.test(site) ? site : `https://${site}`),
  title: { default: `${BRAND}: a register for post-dated cheques`, template: `%s | ${BRAND}` },
  description,
  applicationName: BRAND,
  openGraph: { title: `${BRAND}: a register for post-dated cheques`, description, type: "website" },
  formatDetection: { telephone: false, date: false, address: false, email: false },
};

export const viewport: Viewport = { themeColor: "#0d3f3c", colorScheme: "light" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${anek.variable} ${anekExt.variable}`}>
      <body>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
