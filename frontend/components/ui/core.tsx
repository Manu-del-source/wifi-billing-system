import { HTMLAttributes, ButtonHTMLAttributes, forwardRef } from "react";
import { cn } from "@/lib/utils";

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("glass-card p-5", className)} {...props} />;
}

export function CardHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("mb-4 flex items-center justify-between", className)} {...props} />;
}

export function CardTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return <h3 className={cn("font-display text-sm font-semibold uppercase tracking-wide text-ink-600 dark:text-mist-200/70", className)} {...props} />;
}

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "outline";
interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: "sm" | "md" | "lg";
}

const variantStyles: Record<ButtonVariant, string> = {
  primary: "bg-signal-500 text-ink-950 hover:bg-signal-600 shadow-glass-sm",
  secondary: "bg-indigo text-white hover:bg-indigo-600",
  outline: "border border-mist-200 dark:border-ink-600 bg-transparent hover:bg-white/60 dark:hover:bg-ink-800/60 text-ink-900 dark:text-mist-50",
  ghost: "bg-transparent hover:bg-mist-100 dark:hover:bg-ink-800 text-ink-700 dark:text-mist-200",
  danger: "bg-danger text-white hover:bg-red-600",
};

const sizeStyles = { sm: "h-8 px-3 text-xs", md: "h-10 px-4 text-sm", lg: "h-12 px-6 text-base" };

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "primary", size = "md", ...props }, ref) => (
    <button
      ref={ref}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-lg font-medium transition disabled:opacity-50 disabled:pointer-events-none",
        variantStyles[variant],
        sizeStyles[size],
        className
      )}
      {...props}
    />
  )
);
Button.displayName = "Button";

type BadgeTone = "success" | "warning" | "danger" | "neutral" | "info";
const badgeTones: Record<BadgeTone, string> = {
  success: "bg-signal-50 text-signal-700 dark:bg-signal-500/10 dark:text-signal-300",
  warning: "bg-amber/10 text-amber dark:text-amber",
  danger: "bg-danger/10 text-danger",
  neutral: "bg-mist-100 text-ink-700 dark:bg-ink-700 dark:text-mist-200",
  info: "bg-indigo/10 text-indigo dark:text-indigo",
};

export function Badge({ tone = "neutral", className, ...props }: HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone }) {
  return (
    <span
      className={cn("inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium", badgeTones[tone], className)}
      {...props}
    />
  );
}

export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "h-10 w-full rounded-lg border border-mist-200 bg-white/70 px-3 text-sm text-ink-900 outline-none transition placeholder:text-ink-600/40 focus:border-signal-500 dark:border-ink-600 dark:bg-ink-800/60 dark:text-mist-50 dark:placeholder:text-mist-200/30",
        className
      )}
      {...props}
    />
  );
}

export function Select({ className, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "h-10 rounded-lg border border-mist-200 bg-white/70 px-3 text-sm text-ink-900 outline-none transition focus:border-signal-500 dark:border-ink-600 dark:bg-ink-800/60 dark:text-mist-50",
        className
      )}
      {...props}
    />
  );
}
