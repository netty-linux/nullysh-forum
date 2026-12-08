import { cn } from "@/lib/utils";
import Image from "next/image";
import Link from "next/link";

export function Logo({
  className,
  href = "/",
  size = "md",
  showWordmark = true,
}: {
  className?: string;
  href?: string;
  size?: "sm" | "md" | "lg";
  showWordmark?: boolean;
}) {
  const sizes = {
    sm: { mark: 28, text: "text-sm", radius: "rounded-lg" },
    md: { mark: 32, text: "text-[15px]", radius: "rounded-lg" },
    lg: { mark: 44, text: "text-base", radius: "rounded-xl" },
  };
  const px = sizes[size].mark;

  return (
    <Link
      href={href}
      className={cn(
        "group inline-flex items-center gap-2.5 transition-opacity duration-200 hover:opacity-90",
        className
      )}
    >
      <span
        className={cn(
          "relative inline-flex shrink-0 items-center justify-center overflow-hidden bg-[#f8f6f1]",
          sizes[size].radius,
          "ring-1 ring-black/5 shadow-[0_1px_2px_rgb(31_31_31/0.08)]",
          "transition-transform duration-200 group-active:scale-[0.97]"
        )}
        style={{ width: px, height: px }}
      >
        <Image
          src="/favicon.svg"
          alt="Nullysh Forum"
          width={px}
          height={px}
          className="h-[76%] w-[76%] object-contain"
          unoptimized
          priority
        />
      </span>
      {showWordmark && (
        <span
          className={cn(
            "font-semibold tracking-[-0.02em] text-[#1f1f1f]",
            sizes[size].text
          )}
        >
          Nullysh{" "}
          <span className="font-normal text-neutral-400">Forum</span>
        </span>
      )}
    </Link>
  );
}
