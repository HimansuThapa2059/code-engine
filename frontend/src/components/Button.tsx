import type { ButtonHTMLAttributes } from "react";

const variants = {
  primary:
    "bg-accent text-on-accent hover:bg-accent-hover disabled:bg-sunken disabled:text-muted",
  secondary:
    "border border-line bg-surface text-ink hover:bg-sunken disabled:text-muted",
  ghost: "text-muted hover:bg-sunken hover:text-ink",
};

const sizes = {
  default: "px-4",
  icon: "w-10",
};

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  size?: keyof typeof sizes;
  variant?: keyof typeof variants;
};

export function Button({
  variant = "secondary",
  size = "default",
  className = "",
  ...props
}: ButtonProps) {
  return (
    <button
      type="button"
      className={`inline-flex h-10 items-center justify-center gap-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed ${sizes[size]} ${variants[variant]} ${className}`}
      {...props}
    />
  );
}
