import { type ReactNode } from "react";

type FieldLabelProps = {
  children: ReactNode;
  /** Muted trailing text, e.g. "(optional)". Rendered after a normal space. */
  hint?: string;
};

export function FieldLabel({ children, hint }: FieldLabelProps) {
  return (
    <span className="block text-sm font-medium text-slate-800">
      {children}
      {hint ? (
        <>
          {" "}
          <span className="font-normal text-slate-500">{hint}</span>
        </>
      ) : null}
    </span>
  );
}
