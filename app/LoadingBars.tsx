type LoadingBarsProps = {
  label?: string;
};

export default function LoadingBars({
  label = "Loading...",
}: LoadingBarsProps) {
  return (
    <span
      aria-label={label}
      className="inline-flex items-center gap-2 text-sm text-[#706B80] dark:text-[#AAA3BB]"
      role="status"
    >
      <span aria-hidden="true" className="inline-flex h-4 items-center gap-0.5">
        <span className="h-2 w-1 animate-pulse rounded-full bg-violet-600 dark:bg-violet-400" />
        <span className="h-3 w-1 animate-pulse rounded-full bg-violet-600 [animation-delay:150ms] dark:bg-violet-400" />
        <span className="h-4 w-1 animate-pulse rounded-full bg-violet-600 [animation-delay:300ms] dark:bg-violet-400" />
      </span>
      <span>{label}</span>
    </span>
  );
}
