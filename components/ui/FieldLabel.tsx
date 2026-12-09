import { type ReactNode } from "react";

type FieldLabelProps = {
  children: ReactNode;
  /** Muted trailing text, e.g. "(optional)". Rendered after a normal space. */
  hint?: string;
};

export function FieldLabel({ children, hint }: FieldLabelProps) {
  return (
    <span className="block text-sm font-medium text-foreground">
      {children}
      {hint ? (
        <>
          {" "}
          <span className="font-normal text-muted">{hint}</span>
        </>
      ) : null}
    </span>
  );
}
