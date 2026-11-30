/** The cut-V master brand mark. Inherit color to suit light, dark, and print surfaces. */
export function BrandMark({ className = "h-8 w-auto", alt = "" }: { className?: string; alt?: string }) {
  return (
    <svg viewBox="0 0 100 100" width="100" height="100" className={className} fill="currentColor"
      role={alt ? "img" : undefined} aria-label={alt || undefined} aria-hidden={alt ? undefined : true}>
      <path d="M2 11h25l30 51-14 24L2 11Zm69 0h27L49 95l17-43 5-41Z" />
    </svg>
  );
}

/** Stacked lockup for sign-in and other brand-owned surfaces. */
export function BrandLogo({ className = "w-56", alt = "Chairvana" }: { className?: string; alt?: string }) {
  return (
    <span className={`inline-flex flex-col items-center gap-2 ${className}`}
      role={alt ? "img" : undefined} aria-label={alt || undefined} aria-hidden={alt ? undefined : true}>
      <BrandMark className="h-12 w-auto dark:text-water" />
      <Wordmark className="text-4xl" />
    </span>
  );
}

export function Wordmark({ className = "text-sm" }: { className?: string }) {
  return <span className={`font-sans font-extrabold tracking-tight ${className}`}>Chairvana</span>;
}
