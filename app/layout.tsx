import type { Metadata } from "next";
import { Geist_Mono, Titillium_Web } from "next/font/google";
import Script from "next/script";

import { SiteFooter } from "@/components/SiteFooter";
import { ThemeToggle } from "@/components/ThemeToggle";

import "./globals.css";

// Titillium Web is not a variable font, so each weight in use must be listed.
// It has no 500; globals.css maps `font-medium` to 600 so labels still stand out.
const titilliumWeb = Titillium_Web({
  variable: "--font-titillium-web",
  weight: ["400", "600", "700"],
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const SITE_TITLE = "SnapPro.app — One-time encrypted sharing";
const SITE_DESCRIPTION =
  "Securely share notes and files (up to 10 files, 1 GB total) with one-time encrypted links. Encrypted in your browser; the decryption key never reaches the server.";
const OG_IMAGE = {
  url: "/og-image.png",
  width: 1200,
  height: 630,
  alt: "SnapPro.app — One-time zero-knowledge encrypted sharing",
};

export const metadata: Metadata = {
  metadataBase: new URL("https://snappro.app"),
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  applicationName: "SnapPro.app",
  alternates: { canonical: "/" },
  openGraph: {
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    url: "https://snappro.app",
    siteName: "SnapPro.app",
    type: "website",
    locale: "en_US",
    images: [OG_IMAGE],
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: [OG_IMAGE.url],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${titilliumWeb.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <Script id="snappass-theme" src="/theme.js" strategy="beforeInteractive" />
        <div className="mx-auto flex w-full max-w-xl flex-1 flex-col px-4 pb-12">
          <header className="flex justify-end pt-4">
            <ThemeToggle />
          </header>
          {children}
          <SiteFooter />
        </div>
      </body>
    </html>
  );
}
