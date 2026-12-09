import { type ReactNode } from "react";

type CardProps = {
  children: ReactNode;
  className?: string;
};

export function Card({ children, className = "" }: CardProps) {
  return (
    <div className={`rounded-2xl border border-card-edge bg-surface p-5 sm:p-6 ${className}`}>{children}</div>
  );
}
