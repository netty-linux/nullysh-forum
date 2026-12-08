import { cn } from "@/lib/utils";
import { TextareaHTMLAttributes, forwardRef } from "react";

export interface TextareaProps
  extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
  hint?: string;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, label, error, hint, id, ...props }, ref) => {
    const areaId = id || props.name;
    return (
      <div className="flex w-full flex-col gap-2">
        {label && (
          <label
            htmlFor={areaId}
            className="text-sm font-semibold text-neutral-900"
          >
            {label}
          </label>
        )}
        <span className="field-control rounded-[var(--radius-xl)]">
          <textarea
            ref={ref}
            id={areaId}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${areaId}-error` : hint ? `${areaId}-hint` : undefined}
            className={cn(
              "min-h-[120px] w-full resize-y rounded-xl border-2 bg-white px-4 py-3 text-sm leading-relaxed text-[#1f1f1f]",
              "placeholder:text-neutral-400",
              "hover:border-neutral-400",
              error ? "border-red-500" : "border-neutral-200",
              className
            )}
            {...props}
          />
        </span>
        {error ? (
          <p id={`${areaId}-error`} role="alert" className="field-error">{error}</p>
        ) : hint ? (
          <p id={`${areaId}-hint`} className="text-xs text-neutral-500">{hint}</p>
        ) : null}
      </div>
    );
  }
);
Textarea.displayName = "Textarea";
