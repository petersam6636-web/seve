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
      className={`flex items-center justify-center gap-3 text-sm text-[#706B80] dark:text-[#AAA3BB] ${className}`}
      role="status"
      aria-live="polite"
    >
      <span
        aria-hidden="true"
        className="h-5 w-5 animate-spin rounded-full border-2 border-[#E8E2F0] border-t-[#7C3AED] dark:border-[#302844] dark:border-t-[#A78BFA]"
      />
      <span>{label}</span>
    </div>
  );
}
