"use client";

import { FileText, Trash2 } from "lucide-react";
import { useRef, useState } from "react";

import { MAX_FILE_COUNT, MAX_TOTAL_SIZE_BYTES } from "@/lib/constants";
import { formatBytes, formatBytesLabel } from "@/lib/format-bytes";

export type UploadListItem = {
  id: string;
  file: File;
  progress: number;
  status: "ready" | "encrypting" | "uploading" | "done" | "error";
  startedAt?: number;
};

type FileUploadProps = {
  items: UploadListItem[];
  onFiles: (files: File[]) => void;
  onRemove: (id: string) => void;
  disabled?: boolean;
};

function formatEta(startedAt: number | undefined, progress: number): string | null {
  if (!startedAt || progress < 0.05) return null;
  const elapsed = (Date.now() - startedAt) / 1000;
  const remaining = (elapsed * (1 - progress)) / progress;
  if (!Number.isFinite(remaining) || remaining < 1) return null;
  if (remaining < 60) return `${Math.round(remaining)} sec`;
  return `${Math.max(1, Math.round(remaining / 60))} min`;
}

function FileStatus({ item }: { item: UploadListItem }) {
  const size = formatBytes(item.file.size);
  if (item.status === "encrypting" || item.status === "uploading") {
    const percent = Math.min(99, Math.round(item.progress * 100));
    const eta = formatEta(item.startedAt, item.progress);
    const verb = item.status === "encrypting" ? "Encrypting" : "Uploading";
    return (
      <>
        {size} | {percent}%{eta ? ` • ${eta} left` : ""}{" "}
        <span className="text-foreground">{verb}</span>
      </>
    );
  }
  if (item.status === "done") {
    return (
      <>
        {size} | 100% • <span className="text-foreground">Uploaded Successfully</span>
      </>
    );
  }
  if (item.status === "error") {
    return (
      <>
        {size} | <span className="text-danger">Failed</span>
      </>
    );
  }
  return (
    <>
      {size} | Ready
    </>
  );
}

export function FileUpload({ items, onFiles, onRemove, disabled = false }: FileUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const [dragOver, setDragOver] = useState(false);
  const atCapacity = items.length >= MAX_FILE_COUNT;

  function openPicker() {
    if (disabled || atCapacity) return;
    inputRef.current?.click();
  }

  function takeFiles(list: FileList | null | undefined) {
    if (disabled || !list || list.length === 0) return;
    onFiles(Array.from(list));
  }

  return (
    <div className="space-y-4">
      <div
        onClick={(event) => {
          const target = event.target instanceof Element ? event.target : null;
          if (target?.closest("button")) return;
          openPicker();
        }}
        onDragEnter={(event) => {
          event.preventDefault();
          if (disabled || atCapacity) return;
          dragDepth.current += 1;
          setDragOver(true);
        }}
        onDragOver={(event) => {
          event.preventDefault();
          if (disabled || atCapacity) return;
          event.dataTransfer.dropEffect = "copy";
        }}
        onDragLeave={() => {
          dragDepth.current = Math.max(0, dragDepth.current - 1);
          if (dragDepth.current === 0) setDragOver(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          dragDepth.current = 0;
          setDragOver(false);
          takeFiles(event.dataTransfer.files);
        }}
        className={`rounded-xl border px-6 py-8 text-center transition-colors ${
          disabled
            ? "cursor-default border-edge bg-surface opacity-70"
            : dragOver
              ? "cursor-pointer border-accent bg-accent/10"
              : atCapacity
                ? "cursor-default border-edge bg-surface"
                : "cursor-pointer border-edge bg-surface hover:border-edge-strong"
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          className="hidden"
          tabIndex={-1}
          aria-hidden
          disabled={disabled || atCapacity}
          onChange={(event) => {
            takeFiles(event.target.files);
            event.target.value = "";
          }}
        />
        <FileText className="mx-auto h-8 w-8 text-muted" aria-hidden />
        <p className="mt-3 text-sm font-semibold text-foreground">
          {atCapacity ? "File limit reached" : "Drag and drop your files"}
        </p>
        <p className="mt-1 text-xs text-muted">
          Any file type. Up to {MAX_FILE_COUNT} files, {formatBytesLabel(MAX_TOTAL_SIZE_BYTES)} total
        </p>
        <button
          type="button"
          disabled={disabled || atCapacity}
          onClick={(event) => {
            event.stopPropagation();
            openPicker();
          }}
          className="mt-4 inline-flex items-center rounded-lg border border-edge bg-surface px-4 py-2 text-sm font-medium text-foreground transition hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50"
        >
          Select File
        </button>
      </div>

      {items.length > 0 ? (
        <div>
          <p className="text-sm font-semibold text-foreground">Uploaded Files</p>
          <ul className="mt-3 space-y-2" aria-label="Selected files">
            {items.map((item) => {
              const busy = item.status === "encrypting" || item.status === "uploading";
              return (
                <li
                  key={item.id}
                  className="flex items-center gap-3 rounded-xl border border-edge bg-surface px-3 py-3"
                  {...(busy
                    ? {
                        role: "progressbar",
                        "aria-valuemin": 0,
                        "aria-valuemax": 100,
                        "aria-valuenow": Math.round(item.progress * 100),
                        "aria-label": item.file.name,
                      }
                    : {})}
                >
                  <span
                    aria-hidden
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-muted"
                  >
                    <FileText className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-foreground">{item.file.name}</p>
                    <p className="text-xs text-muted">
                      <FileStatus item={item} />
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemove(item.id)}
                    disabled={disabled}
                    className="rounded-md p-1.5 text-muted transition hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-40"
                    aria-label={`Remove ${item.file.name}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
