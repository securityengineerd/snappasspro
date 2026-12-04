import { RevealPanel } from "@/components/RevealPanel";

type RevealPageProps = {
  params: Promise<{ token: string }>;
};

export default async function RevealPage({ params }: RevealPageProps) {
  const { token } = await params;

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-10 sm:py-14">
      <RevealPanel token={token} />
    </main>
  );
}
