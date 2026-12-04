import { type ButtonHTMLAttributes } from "react";

type ButtonVariant = "primary" | "secondary" | "ghost";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
};

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    "bg-slate-900 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.08),0_1px_2px_rgb(15_23_42/0.25)] hover:bg-slate-800 focus-visible:ring-brand-500 disabled:bg-slate-400 disabled:shadow-none",
  secondary:
    "bg-white text-slate-900 border border-slate-200 shadow-xs hover:border-slate-300 hover:bg-slate-50 focus-visible:ring-brand-500",
  ghost: "bg-transparent text-slate-600 hover:bg-slate-100 focus-visible:ring-brand-500",
};

export function Button({
  variant = "primary",
  className = "",
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 rounded-md px-4 py-2.5 text-sm font-medium transition active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed ${variantClasses[variant]} ${className}`}
      {...props}
    />
  );
}
