"use client";

import { ChevronDown } from "lucide-react";

import { FieldLabel } from "@/components/ui/FieldLabel";
import { TTL_OPTIONS } from "@/lib/constants";

type ExpirationSelectProps = {
  value: number;
  onChange: (value: number) => void;
};

export function ExpirationSelect({ value, onChange }: ExpirationSelectProps) {
  return (
    <label className="block space-y-2">
      <FieldLabel>Expiration</FieldLabel>
      <span className="relative block">
        <select
          value={value}
          onChange={(event) => onChange(Number(event.target.value))}
          className="w-full appearance-none rounded-md border border-slate-200 bg-white py-2.5 pl-3.5 pr-10 text-sm text-slate-900 shadow-xs transition hover:border-slate-300 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/15"
        >
          {TTL_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown
          aria-hidden
          className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
        />
      </span>
    </label>
  );
}
