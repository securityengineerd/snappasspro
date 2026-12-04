import { type TextareaHTMLAttributes } from "react";

import { FieldLabel } from "@/components/ui/FieldLabel";

type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label: string;
};

export function Textarea({ label, id, className = "", ...props }: TextareaProps) {
  const textareaId = id ?? label.toLowerCase().replace(/\s+/g, "-");

  return (
    <label htmlFor={textareaId} className="block space-y-2">
      <FieldLabel>{label}</FieldLabel>
      <textarea
        id={textareaId}
        className={`w-full resize-y rounded-md border border-slate-200 bg-white px-3.5 py-3 text-sm leading-relaxed text-slate-900 shadow-xs transition placeholder:text-slate-400 hover:border-slate-300 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/15 ${className}`}
        {...props}
      />
    </label>
  );
}
