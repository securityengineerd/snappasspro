import { CircleAlert, CircleCheck, Info } from "lucide-react";
import { type ReactNode } from "react";

type AlertVariant = "info" | "error" | "success";

type AlertProps = {
  children: ReactNode;
  variant?: AlertVariant;
  /** Overrides the variant's default icon. */
  icon?: ReactNode;
};

const variantClasses: Record<AlertVariant, string> = {
  info: "border-info-border bg-info-bg text-info-fg",
  error: "border-error-border bg-error-bg text-error-fg",
  success: "border-success-border bg-success-bg text-success-fg",
};

const iconClasses: Record<AlertVariant, string> = {
  info: "text-accent",
  error: "text-danger",
  success: "text-success-fg",
};

const defaultIcons = {
  info: Info,
  error: CircleAlert,
  success: CircleCheck,
} satisfies Record<AlertVariant, unknown>;

export function Alert({ children, variant = "info", icon }: AlertProps) {
  const DefaultIcon = defaultIcons[variant];

  return (
    <div
      className={`flex gap-3 rounded-lg border px-4 py-3 text-sm leading-relaxed ${variantClasses[variant]}`}
    >
      <span aria-hidden className={`mt-0.5 shrink-0 [&>svg]:h-4 [&>svg]:w-4 ${iconClasses[variant]}`}>
        {icon ?? <DefaultIcon />}
      </span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
