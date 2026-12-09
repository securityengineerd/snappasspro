import { RevealPanel } from "@/components/RevealPanel";

type RevealPageProps = {
  params: Promise<{ token: string }>;
};

export default async function RevealPage({ params }: RevealPageProps) {
  const { token } = await params;

  return (
    <main className="flex flex-1 flex-col justify-center pt-2">
      <RevealPanel token={token} />
    </main>
  );
}
