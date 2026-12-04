"use client";

import { FileText, FileUp, LoaderCircle, LockKeyhole, ShieldCheck, X } from "lucide-react";
import { useRef, useState } from "react";

import { ExpirationSelect } from "@/components/ExpirationSelect";
import { ShareLinkResult } from "@/components/ShareLinkResult";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { FieldLabel } from "@/components/ui/FieldLabel";
import { Textarea } from "@/components/ui/Textarea";
import { DEFAULT_TTL, MAX_FILE_SIZE_BYTES, MAX_FILE_SIZE_MB } from "@/lib/constants";
import {
  base64UrlToBytes,
  buildShareLink,
  encryptData,
  encryptWithKey,
  generateEncryptionKey,
} from "@/lib/crypto";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ShareForm() {
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [ttl, setTtl] = useState<number>(DEFAULT_TTL);
  const [shareLink, setShareLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  function validateAndSet(selected: File | null) {
    if (!selected) return;
    if (selected.size > MAX_FILE_SIZE_BYTES) {
      setError(`File must be ${MAX_FILE_SIZE_MB} MB or smaller.`);
      return;
    }
    setError(null);
    setFile(selected);
  }

  function handleReset() {
    setShareLink(null);
    setError(null);
    setText("");
    setFile(null);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();

    if (!text.trim() && !file) {
      setError("Enter a message or attach a file to share.");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const fileMeta = file
        ? {
            name: file.name,
            mime: file.type || "application/octet-stream",
            size: file.size,
          }
        : undefined;

      const envelope = JSON.stringify({
        type: "note",
        payload: { text: text.trim(), fileMeta },
      });

      const key = await generateEncryptionKey();
      const encrypted = await encryptWithKey(envelope, key);

      if (file) {
        const fileBuffer = await file.arrayBuffer();
        const encryptedFile = await encryptWithKey(fileBuffer, key);

        const formData = new FormData();
        formData.append("type", "note");
        formData.append("ciphertext", encrypted.ciphertext);
        formData.append("iv", encrypted.iv);
        formData.append("fileIv", encryptedFile.iv);
        formData.append("ttl", String(ttl));
        formData.append("fileMeta", JSON.stringify(fileMeta));
        formData.append(
          "encryptedBlob",
          new Blob([new Uint8Array(base64UrlToBytes(encryptedFile.ciphertext))], {
            type: "application/octet-stream",
          }),
          "encrypted.bin",
        );

        const response = await fetch("/api/shares", { method: "POST", body: formData });
        if (!response.ok) {
          const data = await response.json().catch(() => ({}));
          throw new Error(data.error ?? "Failed to create share.");
        }

        const data = await response.json();
        setShareLink(buildShareLink(data.token, key));
      } else {
        const response = await fetch("/api/shares", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: "note",
            ciphertext: encrypted.ciphertext,
            iv: encrypted.iv,
            ttl,
          }),
        });

        if (!response.ok) {
          const data = await response.json().catch(() => ({}));
          throw new Error(data.error ?? "Failed to create share.");
        }

        const data = await response.json();
        setShareLink(buildShareLink(data.token, key));
      }
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card className="w-full max-w-xl">
      <div className="mb-7 border-b border-slate-100 pb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Generate Secure Link
        </h1>
        <p className="mt-2.5 text-[15px] leading-relaxed text-slate-600">
          SnapPass Pro is an enhanced instance of SnapPass used to send small files and sensitive
          information. When you click the link, content is displayed one time only and then
          permanently erased. Try it out!
        </p>
      </div>

      {shareLink ? (
        <ShareLinkResult link={shareLink} onReset={handleReset} />
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5">
          <Textarea
            id="share-content"
            label="Share Content:"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Paste passwords, credentials, credit card details, notes, or anything you need to share securely..."
            rows={8}
            className="font-mono text-sm"
          />

          <div className="space-y-2">
            <FieldLabel hint="(optional)">File Attachment</FieldLabel>
            <div
              role="button"
              tabIndex={0}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  inputRef.current?.click();
                }
              }}
              onDragOver={(event) => {
                event.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragOver(false);
                validateAndSet(event.dataTransfer.files[0] ?? null);
              }}
              onClick={() => inputRef.current?.click()}
              className={`group cursor-pointer rounded-lg border-2 border-dashed px-4 py-7 text-center transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-500/20 ${
                dragOver
                  ? "border-brand-500 bg-brand-50"
                  : "border-slate-200 bg-slate-50/60 hover:border-brand-300 hover:bg-brand-50/50"
              }`}
            >
              <input
                ref={inputRef}
                type="file"
                className="hidden"
                onChange={(event) => validateAndSet(event.target.files?.[0] ?? null)}
              />
              <span
                aria-hidden
                className={`mx-auto grid h-11 w-11 place-items-center rounded-full bg-white shadow-sm ring-1 transition-colors ${
                  dragOver
                    ? "text-brand-600 ring-brand-300"
                    : "text-slate-500 ring-slate-200 group-hover:text-brand-600 group-hover:ring-brand-200"
                }`}
              >
                <FileUp className="h-5 w-5" />
              </span>
              <p className="mt-3 text-sm text-slate-700">
                Drop a file here or{" "}
                <span className="font-medium text-brand-700 underline decoration-brand-300 underline-offset-2">
                  click to browse
                </span>
              </p>
              <p className="mt-1 text-xs text-slate-500">Maximum {MAX_FILE_SIZE_MB} MB</p>
            </div>

            {file ? (
              <div className="flex items-center gap-3 rounded-md border border-slate-200 bg-white px-3.5 py-3 shadow-xs">
                <span
                  aria-hidden
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-brand-50 text-brand-700"
                >
                  <FileText className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-900">{file.name}</p>
                  <p className="text-xs text-slate-500">{formatBytes(file.size)}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setFile(null)}
                  className="rounded-md p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                  aria-label="Remove file"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : null}
          </div>

          <ExpirationSelect value={ttl} onChange={setTtl} />

          {error ? <Alert variant="error">{error}</Alert> : null}

          <Alert icon={<ShieldCheck />}>
            Content is encrypted in your browser before upload. The server only stores ciphertext.
          </Alert>

          <Button type="submit" disabled={loading} className="w-full">
            {loading ? (
              <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <LockKeyhole className="h-4 w-4" aria-hidden />
            )}
            {loading ? "Generating link..." : "Generate secure link"}
          </Button>
        </form>
      )}
    </Card>
  );
}
