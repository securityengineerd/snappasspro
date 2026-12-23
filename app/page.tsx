import { SnapProLogo } from "@/components/SnapProLogo";
import { ShareForm } from "@/components/ShareForm";

const STEPS = [
  "Your data is encrypted locally in the browser before upload.",
  "The decryption key stays in the URL fragment — never sent to the server.",
  "The recipient opens the link once. Notes are erased immediately, and files can be downloaded for 6 hours.",
];

export default function HomePage() {
  return (
    <main className="flex flex-1 flex-col pt-2">
      {/* Brand logo sits above the content container (moved out of the form card). */}
      <SnapProLogo className="pb-6 pt-2 motion-safe:animate-fade-up sm:pb-7" />
      <div className="w-full space-y-4">
        <div className="motion-safe:animate-fade-up">
          <ShareForm />
        </div>

        <section
          aria-labelledby="how-it-works"
          className="rounded-2xl border border-edge bg-surface p-5 motion-safe:animate-fade-up sm:p-6"
          style={{ animationDelay: "120ms" }}
        >
          <h2 id="how-it-works" className="text-sm font-semibold text-foreground">
            How it works
          </h2>
          <ol className="mt-4 space-y-3.5">
            {STEPS.map((step, index) => (
              <li key={step} className="flex items-start gap-3.5">
                <span
                  aria-hidden
                  className="mt-px grid h-6 w-6 shrink-0 place-items-center rounded-full bg-accent/10 text-xs font-semibold text-accent"
                >
                  {index + 1}
                </span>
                <p className="text-sm leading-6 text-muted">{step}</p>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </main>
  );
}
