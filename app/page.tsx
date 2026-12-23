import { SnapProLogo } from "@/components/SnapProLogo";
import { ShareForm } from "@/components/ShareForm";

const STEPS = [
  "Your data is encrypted locally in the browser before upload.",
  "The decryption key stays in the URL fragment — never sent to the server.",
  "The recipient opens the link once. Notes are erased immediately, and files can be downloaded for 6 hours.",
];

const SITE_DESCRIPTION =
  "SnapPro.app is a one-time, zero-knowledge sharing tool for sending sensitive notes and files (an enhanced instance of SnapPass). Everything is encrypted in your browser before upload so the server only ever stores ciphertext, and the decryption key stays in the URL fragment without touching the server. You can attach up to 10 files (1 GB total) to a single-use link; once opened, notes are erased immediately and attached files remain downloadable for 6 hours.";

const JSON_LD = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: "SnapPro.app",
  url: "https://snappro.app",
  applicationCategory: "SecurityApplication",
  operatingSystem: "Any",
  browserRequirements: "Requires a modern browser with JavaScript and the Web Crypto API.",
  description: SITE_DESCRIPTION,
  image: "https://snappro.app/og-image.png",
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
};

// Answers reflect the current implementation (see README.md "Security model" and lib/constants.ts).
const FAQ = [
  {
    q: "How does zero-knowledge client-side encryption work?",
    a: "Your browser generates a random AES-256-GCM key and encrypts your note and files locally before anything is uploaded. The key is placed after the # in the share link. Browsers never send the URL fragment to the server, so only people with the full link can decrypt the content.",
  },
  {
    q: "Can the server read my note or files?",
    a: "No. The server only ever stores ciphertext and never receives the decryption key. File names stay inside the encrypted note; the server only knows each file's size so it can enforce the upload limits. The recipient's browser decrypts everything locally.",
  },
  {
    q: "How long do links and files last?",
    a: "When you create a link you choose an expiry of 1 hour, 1 day, or 1 week for unopened shares. Each link can be opened once: after it is revealed, the note is erased immediately. If the share has files, they stay downloadable for 6 hours after that first reveal, then they are deleted.",
  },
  {
    q: "What are the file size limits?",
    a: "You can attach up to 10 files to a single share, with a combined total of 1 GB. Files are encrypted and uploaded in 8 MB chunks. A share can contain a note, files, or both.",
  },
  {
    q: "How is SnapPro.app different from SnapPass?",
    a: "SnapPro.app is an enhanced instance of SnapPass. Like SnapPass, it creates one-time links for sensitive notes that are encrypted in the browser. SnapPro.app also lets you attach up to 10 files (1 GB total) to the same single-use link, and attached files remain downloadable for 6 hours after the link is opened.",
  },
];

export default function HomePage() {
  return (
    <main className="flex flex-1 flex-col pt-2">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(JSON_LD).replace(/</g, "\\u003c"),
        }}
      />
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

        {/* Below-the-fold FAQ: indexable answers without crowding the form above. */}
        <section
          aria-labelledby="faq"
          className="rounded-2xl border border-edge bg-surface p-5 motion-safe:animate-fade-up sm:p-6"
          style={{ animationDelay: "200ms" }}
        >
          <h2 id="faq" className="text-sm font-semibold text-foreground">
            Frequently asked questions
          </h2>
          <div className="mt-3 divide-y divide-edge">
            {FAQ.map(({ q, a }) => (
              <details key={q} className="group py-3">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-semibold text-foreground transition hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 [&::-webkit-details-marker]:hidden">
                  <h3 className="text-sm font-semibold">{q}</h3>
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 20 20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-4 w-4 shrink-0 text-muted transition-transform duration-200 group-open:rotate-180"
                  >
                    <path d="m5 7.5 5 5 5-5" />
                  </svg>
                </summary>
                <p className="mt-2 pr-8 text-sm leading-6 text-muted">{a}</p>
              </details>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
