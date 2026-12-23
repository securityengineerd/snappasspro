"use client";

import { LoaderCircle } from "lucide-react";
import { useRef, useState } from "react";

import { ExpirationSelect } from "@/components/ExpirationSelect";
import { FileUpload, type UploadListItem } from "@/components/FileUpload";
import { ShareLinkResult } from "@/components/ShareLinkResult";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Textarea } from "@/components/ui/Textarea";
import {
  DEFAULT_TTL,
  MAX_FILE_COUNT,
  MAX_TOTAL_SIZE_BYTES,
} from "@/lib/constants";
import { formatBytesLabel } from "@/lib/format-bytes";
import { createNoteShare, type SharePhase } from "@/lib/share-client";

export function ShareForm() {
  const [text, setText] = useState("");
  const [files, setFiles] = useState<UploadListItem[]>([]);
  const [ttl, setTtl] = useState<number>(DEFAULT_TTL);
  const [shareLink, setShareLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [phase, setPhase] = useState<SharePhase | null>(null);
  const submitting = useRef(false);
  const filesRef = useRef<UploadListItem[]>([]);

  function addFiles(incoming: File[]) {
    if (loading || incoming.length === 0) return;

    const current = filesRef.current;
    const problems: string[] = [];
    const accepted: UploadListItem[] = [];
    let count = current.length;
    let total = current.reduce((sum, item) => sum + item.file.size, 0);

    for (const file of incoming) {
      if (file.size <= 0) {
        problems.push(`${file.name} is empty and was skipped.`);
        continue;
      }
      if (count >= MAX_FILE_COUNT) {
        problems.push(`You can attach up to ${MAX_FILE_COUNT} files.`);
        break;
      }
      if (total + file.size > MAX_TOTAL_SIZE_BYTES) {
        problems.push(
          `${file.name} would exceed the ${formatBytesLabel(MAX_TOTAL_SIZE_BYTES)} total limit.`,
        );
        continue;
      }
      accepted.push({
        id: crypto.randomUUID(),
        file,
        progress: 0,
        status: "ready",
      });
      count += 1;
      total += file.size;
    }

    if (accepted.length > 0) {
      const next = [...current, ...accepted];
      filesRef.current = next;
      setFiles(next);
    }
    setError(problems[0] ?? null);
  }

  function removeFile(id: string) {
    if (loading) return;
    const next = filesRef.current.filter((item) => item.id !== id);
    filesRef.current = next;
    setFiles(next);
    setError(null);
  }

  function handleCancel() {
    if (loading) return;
    filesRef.current = [];
    setFiles([]);
    setText("");
    setError(null);
  }

  function handleReset() {
    filesRef.current = [];
    setShareLink(null);
    setError(null);
    setText("");
    setFiles([]);
    setPhase(null);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting.current) return;

    const trimmed = text.trim();
    if (!trimmed && files.length === 0) {
      setError("Enter a message or attach a file to share.");
      return;
    }
    if (trimmed.length > 1_000_000) {
      setError("Message must be 1,000,000 characters or less.");
      return;
    }
    const total = files.reduce((sum, item) => sum + item.file.size, 0);
    if (files.length > MAX_FILE_COUNT || total > MAX_TOTAL_SIZE_BYTES) {
      setError(
        `Attachments must be ${MAX_FILE_COUNT} files or fewer and ${formatBytesLabel(MAX_TOTAL_SIZE_BYTES)} or less in total.`,
      );
      return;
    }

    submitting.current = true;
    setLoading(true);
    setError(null);
    setPhase(files.length > 0 ? "encrypting" : null);

    try {
      const link = await createNoteShare({
        text: trimmed,
        ttl,
        files: filesRef.current.map((item) => ({ id: item.id, file: item.file })),
        onPhase: setPhase,
        onFileProgress: (id, progress, status) => {
          setFiles((current) =>
            current.map((item) =>
              item.id === id
                ? { ...item, progress, status, startedAt: item.startedAt ?? Date.now() }
                : item,
            ),
          );
        },
      });
      filesRef.current = [];
      setFiles([]);
      setShareLink(link);
    } catch (submitError) {
      const reset = filesRef.current.map((item) => ({
        ...item,
        status: "ready" as const,
        progress: 0,
        startedAt: undefined,
      }));
      filesRef.current = reset;
      setFiles(reset);
      setError(submitError instanceof Error ? submitError.message : "Something went wrong.");
    } finally {
      submitting.current = false;
      setLoading(false);
      setPhase(null);
    }
  }

  const busyLabel =
    phase === "encrypting"
      ? "Encrypting…"
      : phase === "uploading"
        ? "Uploading…"
        : phase === "finishing"
          ? "Finishing…"
          : "Creating link…";

  return (
    <Card className="w-full">
      <div className="mb-5">
        <p className="text-sm leading-relaxed text-muted">
          SnapPro.app is a one-time, zero-knowledge sharing tool for sending sensitive notes and
          files (an enhanced instance of SnapPass). Everything is encrypted in your browser before
          upload so the server only ever stores ciphertext, and the decryption key stays in the URL
          fragment without touching the server. You can attach up to 10 files (1 GB total) to a
          single-use link; once opened, notes are erased immediately and attached files remain
          downloadable for 6 hours.
        </p>
      </div>

      {shareLink ? (
        <ShareLinkResult link={shareLink} onReset={handleReset} />
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <Textarea
            id="share-content"
            label="Input Sensitive Details"
            hint="(Optional)"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Passwords, credentials, notes, or anything else to share securely…"
            rows={4}
            disabled={loading}
            className="font-mono text-sm"
          />

          <ExpirationSelect value={ttl} onChange={setTtl} disabled={loading} />

          <FileUpload items={files} onFiles={addFiles} onRemove={removeFile} disabled={loading} />

          {error ? <Alert variant="error">{error}</Alert> : null}

          <p className="text-xs leading-relaxed text-muted">
            Encrypted in your browser before upload. The server only stores ciphertext.
          </p>

          <div className="flex gap-3">
            <Button
              type="button"
              variant="secondary"
              onClick={handleCancel}
              disabled={loading}
              className="flex-1"
            >
              Cancel
            </Button>
            <Button type="submit" disabled={loading} className="flex-1">
              {loading ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden /> : null}
              {loading ? busyLabel : "Create link"}
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}
