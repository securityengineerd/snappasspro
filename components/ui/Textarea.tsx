import { type TextareaHTMLAttributes } from "react";

import { FieldLabel } from "@/components/ui/FieldLabel";

type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label: string;
  hint?: string;
};

const controlClass =
  "w-full resize-y rounded-lg border border-edge bg-input px-3.5 py-3 text-sm leading-relaxed text-foreground transition placeholder:text-muted hover:border-edge-strong focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15 disabled:cursor-not-allowed disabled:opacity-60";

export function Textarea({ label, hint, id, className = "", ...props }: TextareaProps) {
  const textareaId = id ?? label.toLowerCase().replace(/\s+/g, "-");

  return (
    <label htmlFor={textareaId} className="block space-y-2">
      <FieldLabel hint={hint}>{label}</FieldLabel>
      <textarea id={textareaId} className={`${controlClass} ${className}`} {...props} />
    </label>
  );
}
