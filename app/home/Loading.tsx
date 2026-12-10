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
        <span className="loading-bar h-7 w-2 rounded-full" />
        <span className="loading-bar h-7 w-2 rounded-full [animation-delay:150ms]" />
        <span className="loading-bar h-7 w-2 rounded-full [animation-delay:300ms]" />
      </span>
      <span>{label}</span>
    </div>
  );
}
