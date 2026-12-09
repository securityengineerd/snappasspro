"use client";

import { Moon, Sun } from "lucide-react";

const STORAGE_KEY = "snappass-theme";

export function ThemeToggle() {
  function toggle() {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem(STORAGE_KEY, next);
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label="Toggle color theme"
      className="grid h-9 w-9 place-items-center rounded-lg border border-edge bg-surface text-muted transition hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      <Sun className="theme-icon-sun h-4 w-4" aria-hidden />
      <Moon className="theme-icon-moon h-4 w-4" aria-hidden />
    </button>
  );
}