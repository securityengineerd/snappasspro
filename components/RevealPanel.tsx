"use client";

import { Copy, Check, Download, Lock, ShieldAlert } from "lucide-react";
import { useRef, useState, useSyncExternalStore } from "react";

import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import type { FileMetaPayload, NotePayload } from "@/lib/constants";
import { DOWNLOAD_WINDOW_LABEL } from "@/lib/constants";
import {
  clearKeyFragment,
  decryptData,
  decryptToString,
  getKeyFromFragment,
  isValidEncryptionKey,
} from "@/lib/crypto";
import { formatBytes } from "@/lib/format-bytes";
import { downloadDecryptedFile, saveBlob } from "@/lib/share-client";

type RevealState = "checking" | "confirm" | "loading" | "revealed" | "expired" | "invalid";

type RevealedFile = {
  index: number;
  name: string;
  mime: string;
  size: number;
  progress: number;
  status: "idle" | "downloading" | "done" | "error";
  error: string | null;
};

type RevealedContent = {
  text: string;
  legacyFile?: { meta: FileMetaPayload; bytes: ArrayBuffer };
  files: RevealedFile[];
  downloadTicket: string | null;
};

type RevealPanelProps = {
  token: string;
};

function subscribeToNothing() {
  return () => {};
}

function getClientHydrated() {
  return true;
}

function getServerHydrated() {
  return false;
}

function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="space-y-1.5">
      <span className="text-xs font-medium uppercase tracking-wide text-muted">{label}</span>
      <div className="flex gap-2">
        <code className="min-w-0 flex-1 whitespace-pre-wrap rounded-md bg-input px-3 py-2 text-sm text-foreground break-all">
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
  const hydrated = useSyncExternalStore(subscribeToNothing, getClientHydrated, getServerHydrated);
  const fragmentKey = hydrated ? getKeyFromFragment() : null;
  const [state, setState] = useState<RevealState>("confirm");
  const [content, setContent] = useState<RevealedContent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedKey, setSavedKey] = useState<string | null>(null);
  const inFlight = useRef(new Set<number>());
  const activeKey = savedKey ?? (isValidEncryptionKey(fragmentKey) ? fragmentKey : null);
  const viewState: RevealState = !hydrated
    ? "checking"
    : state === "confirm" && !isValidEncryptionKey(activeKey)
      ? "invalid"
      : state;

  function patchFile(index: number, patch: Partial<RevealedFile>) {
    setContent((current) => {
      if (!current) return current;
      return {
        ...current,
        files: current.files.map((file) => (file.index === index ? { ...file, ...patch } : file)),
      };
    });
  }

  async function handleReveal() {
    const key = activeKey ?? getKeyFromFragment();
    if (!isValidEncryptionKey(key)) {
      setState("invalid");
      return;
    }
    setSavedKey(key);

    setState("loading");
    setError(null);

    try {
      const response = await fetch(`/api/shares/${token}/reveal`, { method: "POST" });
      if (response.status === 404) {
        setState("expired");
        return;
      }
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Failed to reveal share.");
      }

      const data = (await response.json()) as {
        ciphertext: string;
        iv: string;
        fileCiphertext?: string;
        fileIv?: string;
        fileMeta?: FileMetaPayload;
        files?: { index: number; size: number }[];
        downloadTicket?: string;
      };
      const decrypted = await decryptToString(data.ciphertext, data.iv, key);
      const envelope = JSON.parse(decrypted) as { payload: NotePayload };

      let legacyFile: RevealedContent["legacyFile"];
      if (data.fileCiphertext && data.fileIv && data.fileMeta) {
        const fileBytes = await decryptData(data.fileCiphertext, data.fileIv, key);
        legacyFile = { meta: data.fileMeta as FileMetaPayload, bytes: fileBytes };
      }

      const envelopeFiles = envelope.payload.files ?? [];
      const streamed = Array.isArray(data.files) ? data.files : [];
      const files: RevealedFile[] = streamed.map((file) => {
        const meta = envelopeFiles[file.index];
        return {
          index: file.index,
          name: meta?.name || `File ${file.index + 1}`,
          mime: meta?.mime || "application/octet-stream",
          size: file.size,
          progress: 0,
          status: "idle",
          error: null,
        };
      });

      setContent({
        text: envelope.payload.text,
        legacyFile,
        files,
        downloadTicket: typeof data.downloadTicket === "string" ? data.downloadTicket : null,
      });
      clearKeyFragment();
      setState("revealed");
    } catch (revealError) {
      setError(revealError instanceof Error ? revealError.message : "Decryption failed.");
      setState("confirm");
    }
  }

  function handleLegacyDownload() {
    if (!content?.legacyFile) return;
    const blob = new Blob([content.legacyFile.bytes], {
      type: content.legacyFile.meta.mime || "application/octet-stream",
    });
    saveBlob(blob, content.legacyFile.meta.name);
  }

  async function handleFileDownload(file: RevealedFile) {
    if (inFlight.current.has(file.index)) return;
    const key = savedKey;
    const ticket = content?.downloadTicket;
    if (!isValidEncryptionKey(key) || !ticket) {
      patchFile(file.index, {
        status: "error",
        error: "This link is missing its decryption key.",
      });
      return;
    }

    inFlight.current.add(file.index);
    patchFile(file.index, { status: "downloading", progress: 0, error: null });
    try {
      const blob = await downloadDecryptedFile({
        token,
        index: file.index,
        ticket,
        size: file.size,
        key,
        onProgress: (ratio) => patchFile(file.index, { progress: ratio }),
      });
      saveBlob(new Blob([blob], { type: file.mime || "application/octet-stream" }), file.name);
      patchFile(file.index, { status: "done", progress: 1, error: null });
    } catch (downloadError) {
      patchFile(file.index, {
        status: "error",
        progress: 0,
        error: downloadError instanceof Error ? downloadError.message : "Couldn't download the file.",
      });
    } finally {
      inFlight.current.delete(file.index);
    }
  }

  if (viewState === "checking") {
    return (
      <Card className="w-full max-w-xl text-center">
        <Lock className="mx-auto h-10 w-10 text-foreground" />
        <h2 className="mt-4 text-xl font-semibold text-foreground">Checking share link</h2>
        <p className="mt-2 text-sm text-muted">Validating the decryption key in this browser.</p>
      </Card>
    );
  }

  if (viewState === "invalid") {
    return (
      <Card className="w-full max-w-xl text-center">
        <ShieldAlert className="mx-auto h-10 w-10 text-amber-500" />
        <h2 className="mt-4 text-xl font-semibold text-foreground">Invalid or incomplete link</h2>
        <p className="mt-2 text-sm text-muted">
          This link is missing its decryption key. Ask the sender for the full URL including the
          part after <code className="font-mono">#</code>.
        </p>
      </Card>
    );
  }

  if (viewState === "expired") {
    return (
      <Card className="w-full max-w-xl text-center">
        <ShieldAlert className="mx-auto h-10 w-10 text-muted" />
        <h2 className="mt-4 text-xl font-semibold text-foreground">Share unavailable</h2>
        <p className="mt-2 text-sm text-muted">
          This link has expired or has already been viewed. One-time shares cannot be retrieved
          again.
        </p>
      </Card>
    );
  }

  if (viewState === "revealed" && content) {
    const keepsFiles = content.files.length > 0;
    return (
      <Card className="w-full max-w-xl space-y-4">
        <Alert variant="success">
          {keepsFiles
            ? `This link has been used and will not open again. Download the files within ${DOWNLOAD_WINDOW_LABEL}; they are then deleted from the server.`
            : "This share has been revealed and permanently deleted from the server."}
        </Alert>

        {content.text ? <CopyField label="Secret content" value={content.text} /> : null}

        {content.legacyFile ? (
          <div className="space-y-3">
            <div className="rounded-lg border border-edge bg-surface px-4 py-3 shadow-xs">
              <p className="text-sm font-medium text-foreground">{content.legacyFile.meta.name}</p>
              <p className="text-xs text-muted">{formatBytes(content.legacyFile.meta.size)}</p>
            </div>
            <Button onClick={handleLegacyDownload} className="w-full">
              <Download className="h-4 w-4" />
              Download decrypted file
            </Button>
          </div>
        ) : null}

        {content.files.length > 0 ? (
          <ul className="space-y-2" aria-label="Shared files">
            {content.files.map((file) => {
              const busy = file.status === "downloading";
              return (
                <li
                  key={file.index}
                  className="overflow-hidden rounded-lg border border-edge bg-surface shadow-xs"
                >
                  <div className="flex items-center gap-3 px-3 py-3">
                    <span
                      aria-hidden
                      className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-surface-muted text-muted"
                    >
                      <Download className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-foreground">{file.name}</p>
                      <p className="text-xs text-muted">
                        {busy
                          ? `Decrypting ${Math.min(99, Math.round(file.progress * 100))}%`
                          : formatBytes(file.size)}
                      </p>
                      {file.error ? <p className="text-xs text-danger">{file.error}</p> : null}
                    </div>
                    <Button
                      variant="secondary"
                      onClick={() => handleFileDownload(file)}
                      disabled={busy}
                    >
                      {busy ? `${Math.min(99, Math.round(file.progress * 100))}%` : "Download"}
                    </Button>
                  </div>
                  {busy ? (
                    <div className="h-1 bg-surface-muted">
                      <div
                        className="h-full bg-accent transition-[width] duration-150"
                        style={{ width: `${Math.max(4, Math.round(file.progress * 100))}%` }}
                      />
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : null}
      </Card>
    );
  }

  return (
    <Card className="w-full max-w-xl text-center">
      <Lock className="mx-auto h-10 w-10 text-foreground" />
      <h2 className="mt-4 text-xl font-semibold text-foreground">SnapPro.app share ready</h2>
      <p className="mt-2 text-sm text-muted">
        Someone shared sensitive information with you. Reveal it once. The link will not open
        again. Any files can be downloaded for {DOWNLOAD_WINDOW_LABEL} after that.
      </p>

      {error ? (
        <div className="mt-4">
          <Alert variant="error">{error}</Alert>
        </div>
      ) : null}

      <Button onClick={handleReveal} disabled={viewState === "loading"} className="mt-6 w-full">
        {viewState === "loading" ? "Revealing..." : "Reveal secret"}
      </Button>
    </Card>
  );
}
