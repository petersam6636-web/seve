interface LoadingProps {
  label?: string;
  className?: string;
}

export default function Loading({
  label = "Loading...",
  className = "",
}: LoadingProps) {
  return (
    <div
      className={`flex min-h-[100dvh] w-full flex-col items-center justify-center gap-3 text-sm text-[#706B80] dark:text-[#AAA3BB] ${className}`}
      role="status"
      aria-live="polite"
    >
      <span aria-hidden="true" className="flex h-9 items-center gap-1.5">
        <span className="h-4 w-2 animate-pulse rounded-full bg-[#7C3AED] [animation-delay:0ms] motion-reduce:animate-none dark:bg-[#A78BFA]" />
        <span className="h-7 w-2 animate-pulse rounded-full bg-[#7C3AED] [animation-delay:150ms] motion-reduce:animate-none dark:bg-[#A78BFA]" />
        <span className="h-5 w-2 animate-pulse rounded-full bg-[#7C3AED] [animation-delay:300ms] motion-reduce:animate-none dark:bg-[#A78BFA]" />
      </span>
      <span>{label}</span>
    </div>
  );
}
