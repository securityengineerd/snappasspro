import type { Metadata } from "next";

import { SnapProLogo } from "@/components/SnapProLogo";
import { RevealPanel } from "@/components/RevealPanel";

type RevealPageProps = {
  params: Promise<{ token: string }>;
};

// One-time share links are private; keep them out of search indexes.
// The Worker also sends `X-Robots-Tag: noindex, nofollow` for /s/*.
export const metadata: Metadata = {
  title: "Shared secret — SnapPro.app",
  robots: { index: false, follow: false },
  alternates: { canonical: null },
  openGraph: null,
  twitter: null,
};

export default async function RevealPage({ params }: RevealPageProps) {
  const { token } = await params;

  return (
    <main className="flex flex-1 flex-col justify-center pt-2">
      <div className="w-full">
        {/* Brand logo sits directly above the reveal card. */}
        <SnapProLogo className="pb-6 motion-safe:animate-fade-up sm:pb-7" />
        <RevealPanel token={token} />
      </div>
    </main>
  );
}
