import { SnapProLogo } from "@/components/SnapProLogo";
import { RevealPanel } from "@/components/RevealPanel";

type RevealPageProps = {
  params: Promise<{ token: string }>;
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
