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
  info: "border-brand-200/70 bg-brand-50/60 text-slate-700",
  error: "border-red-200 bg-red-50 text-red-700",
  success: "border-emerald-200 bg-emerald-50 text-emerald-800",
};

const iconClasses: Record<AlertVariant, string> = {
  info: "text-brand-600",
  error: "text-red-500",
  success: "text-emerald-600",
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
      className={`flex gap-3 rounded-md border px-4 py-3 text-sm leading-relaxed ${variantClasses[variant]}`}
    >
      <span aria-hidden className={`mt-0.5 shrink-0 [&>svg]:h-4 [&>svg]:w-4 ${iconClasses[variant]}`}>
        {icon ?? <DefaultIcon />}
      </span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
