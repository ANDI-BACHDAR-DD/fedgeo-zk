import Link from "next/link";
import { cn } from "@/lib/utils";

/** Three operators around one shared cell. */
export const Logo = ({ className, short }: { className?: string; short?: boolean }) => (
  <Link prefetch={false} href="/" aria-label="FedGeo-ZK, front page" className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", className)}>
    <svg viewBox="0 0 32 32" className="size-7 shrink-0" aria-hidden>
      <path d="M16 9.2 21.9 12.6V19.4L16 22.8 10.1 19.4V12.6Z" fill="var(--color-global)" />
      <path d="M16 9.2V4.6M21.9 19.4l4 2.3M10.1 19.4l-4 2.3" stroke="currentColor" strokeOpacity="0.55" strokeWidth="1.8" />
      <circle cx="16" cy="4.2" r="2.7" fill="var(--color-rail)" /><circle cx="26.4" cy="22" r="2.7" fill="var(--color-road)" /><circle cx="5.6" cy="22" r="2.7" fill="var(--color-micro)" />
    </svg>
    <span className={cn("whitespace-nowrap", short && "max-xl:sr-only")}>FedGeo-ZK</span>
  </Link>
);
