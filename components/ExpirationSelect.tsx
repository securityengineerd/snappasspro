"use client";

import { ChevronDown } from "lucide-react";

import { FieldLabel } from "@/components/ui/FieldLabel";
import { TTL_OPTIONS } from "@/lib/constants";

type ExpirationSelectProps = {
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
};

export function ExpirationSelect({ value, onChange, disabled = false }: ExpirationSelectProps) {
  return (
    <label className="block space-y-2">
      <FieldLabel>Expiration</FieldLabel>
      <span className="relative block">
        <select
          value={value}
          onChange={(event) => onChange(Number(event.target.value))}
          disabled={disabled}
          className="w-full appearance-none rounded-lg border border-edge bg-input py-2.5 pl-3.5 pr-10 text-sm text-foreground transition hover:border-edge-strong focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {TTL_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown
          aria-hidden
          className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
        />
      </span>
    </label>
  );
}
