"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";

import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { FieldLabel } from "@/components/ui/FieldLabel";

type ShareLinkResultProps = {
  link: string;
  onReset: () => void;
};

export function ShareLinkResult({ link, onReset }: ShareLinkResultProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="space-y-4">
      <Alert variant="success">
        Your secure link is ready. It can only be viewed once, then it will be permanently deleted.
      </Alert>

      <div className="space-y-2">
        <FieldLabel>Share this link</FieldLabel>
        <div className="flex gap-2">
          <input
            readOnly
            value={link}
            className="min-w-0 flex-1 rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/15"
          />
          <Button variant="secondary" onClick={handleCopy} aria-label="Copy link">
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          </Button>
        </div>
      </div>

      <Alert>
        The decryption key is embedded in the link after the <code className="font-mono">#</code>.
        Send the full link — the server never sees the key.
      </Alert>

      <Button variant="secondary" onClick={onReset} className="w-full">
        Create another share
      </Button>
    </div>
  );
}
