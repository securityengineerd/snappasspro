import type { Metadata } from "next";
import { Geist_Mono, Titillium_Web } from "next/font/google";
import Link from "next/link";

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

export const metadata: Metadata = {
  title: "Secure Share — One-time encrypted sharing",
  description:
    "Securely share credentials, credit card details, and files with one-time encrypted links.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${titilliumWeb.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <header className="sticky top-0 z-10 border-b border-slate-200/70 bg-white/75 backdrop-blur-md">
          <div className="mx-auto flex h-14 w-full max-w-6xl items-center px-4 sm:px-6">
            <Link
              href="/"
              className="rounded-md text-xl font-bold tracking-tight text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
            >
              SnapPass Pro
            </Link>
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
