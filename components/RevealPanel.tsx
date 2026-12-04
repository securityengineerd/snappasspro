"use client";

import { Copy, Check, Download, Lock, ShieldAlert } from "lucide-react";
import { useState } from "react";

import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import type { FileMetaPayload, NotePayload } from "@/lib/constants";
import { decryptData, decryptToString, getKeyFromFragment } from "@/lib/crypto";

type RevealState = "confirm" | "loading" | "revealed" | "expired" | "invalid";

type RevealedContent = {
  text: string;
  fileMeta?: FileMetaPayload;
  fileBytes?: ArrayBuffer;
};

type RevealPanelProps = {
  token: string;
};

function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="space-y-1.5">
      <span className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</span>
      <div className="flex gap-2">
        <code className="min-w-0 flex-1 whitespace-pre-wrap rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-900 break-all">
          {value}
        </code>
        <Button variant="secondary" onClick={handleCopy} aria-label={`Copy ${label}`}>
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
        </Button>
      </div>
    </div>
  );
}

export function RevealPanel({ token }: RevealPanelProps) {
  const [state, setState] = useState<RevealState>(() =>
    getKeyFromFragment() ? "confirm" : "invalid",
  );
  const [content, setContent] = useState<RevealedContent | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleReveal() {
    const key = getKeyFromFragment();
    if (!key) {
      setState("invalid");
      return;
    }

    setState("loading");
    setError(null);

    try {
      const response = await fetch(`/api/shares/${token}/reveal`, { method: "POST" });
      if (response.status === 404) {
        setState("expired");
        return;
      }
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error ?? "Failed to reveal share.");
      }

      const data = await response.json();
      const decrypted = await decryptToString(data.ciphertext, data.iv, key);
      const envelope = JSON.parse(decrypted) as { payload: NotePayload };

      let fileBytes: ArrayBuffer | undefined;
      if (data.fileCiphertext && data.fileIv) {
        fileBytes = await decryptData(data.fileCiphertext, data.fileIv, key);
      }

      setContent({
        text: envelope.payload.text,
        fileMeta: envelope.payload.fileMeta,
        fileBytes,
      });
      setState("revealed");
    } catch (revealError) {
      setError(revealError instanceof Error ? revealError.message : "Decryption failed.");
      setState("confirm");
    }
  }

  async function handleDownload() {
    if (!content?.fileBytes || !content.fileMeta) return;

    const blob = new Blob([content.fileBytes], {
      type: content.fileMeta.mime || "application/octet-stream",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = content.fileMeta.name;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  if (state === "invalid") {
    return (
      <Card className="w-full max-w-xl text-center">
        <ShieldAlert className="mx-auto h-10 w-10 text-amber-500" />
        <h1 className="mt-4 text-xl font-semibold text-slate-900">Invalid or incomplete link</h1>
        <p className="mt-2 text-sm text-slate-600">
          This link is missing its decryption key. Ask the sender for the full URL including the
          part after <code className="font-mono">#</code>.
        </p>
      </Card>
    );
  }

  if (state === "expired") {
    return (
      <Card className="w-full max-w-xl text-center">
        <ShieldAlert className="mx-auto h-10 w-10 text-slate-400" />
        <h1 className="mt-4 text-xl font-semibold text-slate-900">Share unavailable</h1>
        <p className="mt-2 text-sm text-slate-600">
          This link has expired or has already been viewed. One-time shares cannot be retrieved
          again.
        </p>
      </Card>
    );
  }

  if (state === "revealed" && content) {
    return (
      <Card className="w-full max-w-xl space-y-4">
        <Alert variant="success">
          This share has been revealed and permanently deleted from the server.
        </Alert>

        {content.text ? <CopyField label="Secret content" value={content.text} /> : null}

        {content.fileMeta ? (
          <div className="space-y-3">
            <div className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3">
              <p className="text-sm font-medium text-slate-900">{content.fileMeta.name}</p>
              <p className="text-xs text-slate-500">
                {(content.fileMeta.size / 1024).toFixed(1)} KB
              </p>
            </div>
            <Button onClick={handleDownload} className="w-full">
              <Download className="h-4 w-4" />
              Download decrypted file
            </Button>
          </div>
        ) : null}
      </Card>
    );
  }

  return (
    <Card className="w-full max-w-xl text-center">
      <Lock className="mx-auto h-10 w-10 text-slate-700" />
      <h1 className="mt-4 text-xl font-semibold text-slate-900">Secure share ready</h1>
      <p className="mt-2 text-sm text-slate-600">
        Someone shared sensitive information with you. Click below to reveal it once. The content
        will be permanently deleted after viewing.
      </p>

      {error ? (
        <div className="mt-4">
          <Alert variant="error">{error}</Alert>
        </div>
      ) : null}

      <Button onClick={handleReveal} disabled={state === "loading"} className="mt-6 w-full">
        {state === "loading" ? "Revealing..." : "Reveal secret"}
      </Button>
    </Card>
  );
}
