import type { SelectHTMLAttributes } from "react";
import { ChevronIcon } from "./icons";

type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & { label: string };

export function Select({ label, children, ...props }: SelectProps) {
  return (
    <label className="flex min-w-0 flex-1 flex-col gap-2 text-sm font-medium text-muted sm:flex-none">
      {label}
      <span className="relative">
        <select
          className="h-10 w-full appearance-none truncate rounded-lg border border-line bg-surface pr-10 pl-3 text-sm font-medium text-ink transition-colors hover:bg-sunken sm:w-44"
          {...props}
        >
          {children}
        </select>
        <ChevronIcon className="pointer-events-none absolute top-3 right-3 size-4" />
      </span>
    </label>
  );
}
