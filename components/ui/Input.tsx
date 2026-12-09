import { type InputHTMLAttributes } from "react";

import { FieldLabel } from "@/components/ui/FieldLabel";

type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  error?: string;
};

export function Input({ label, error, id, className = "", ...props }: InputProps) {
  const inputId = id ?? label.toLowerCase().replace(/\s+/g, "-");

  return (
    <label htmlFor={inputId} className="block space-y-2">
      <FieldLabel>{label}</FieldLabel>
      <input
        id={inputId}
        className={`w-full rounded-lg border border-edge bg-input px-3.5 py-2.5 text-sm text-foreground transition placeholder:text-muted hover:border-edge-strong focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15 disabled:cursor-not-allowed disabled:opacity-60 ${error ? "border-danger focus:border-danger focus:ring-danger/15" : ""} ${className}`}
        {...props}
      />
      {error ? <span className="text-xs text-danger">{error}</span> : null}
    </label>
  );
}
