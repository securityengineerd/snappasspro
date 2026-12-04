import { ShareForm } from "@/components/ShareForm";

const STEPS = [
  "Your data is encrypted locally in the browser before upload.",
  "The decryption key stays in the URL fragment — never sent to the server.",
  "The recipient reveals the content once; then it is permanently deleted.",
];

export default function HomePage() {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-10 sm:py-14">
      <div className="w-full max-w-xl space-y-6">
        <div className="motion-safe:animate-fade-up">
          <ShareForm />
        </div>

        <section
          aria-labelledby="how-it-works"
          className="rounded-xl border border-slate-200/70 bg-white/60 p-6 backdrop-blur-sm motion-safe:animate-fade-up sm:px-8"
          style={{ animationDelay: "120ms" }}
        >
          <h2 id="how-it-works" className="text-sm font-semibold text-slate-900">
            How it works
          </h2>
          <ol className="mt-4 space-y-3.5">
            {STEPS.map((step, index) => (
              <li key={step} className="flex items-start gap-3.5">
                <span
                  aria-hidden
                  className="mt-px grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700 ring-1 ring-brand-200"
                >
                  {index + 1}
                </span>
                <p className="text-sm leading-6 text-slate-600">{step}</p>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </main>
  );
}
