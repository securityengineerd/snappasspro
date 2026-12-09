import type { Metadata } from "next";
import { Geist_Mono, Titillium_Web } from "next/font/google";
import Script from "next/script";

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

export const metadata: Metadata = {
  title: "Secure Share — One-time encrypted sharing",
  description:
    "Securely share notes and files (up to 10 files, 1 GB total) with one-time encrypted links.",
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
        <Script id="snappass-theme" strategy="beforeInteractive">
          {`(function(){try{var s=localStorage.getItem("snappass-theme");var t=s==="light"||s==="dark"?s:(window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");document.documentElement.dataset.theme=t;}catch(e){}})();`}
        </Script>
        <div className="mx-auto flex w-full max-w-xl flex-1 flex-col px-4 pb-12">
          <header className="flex justify-end pt-4">
            <ThemeToggle />
          </header>
          {children}
        </div>
      </body>
    </html>
  );
}
