interface LoadingProps {
  label?: string;
  className?: string;
}

const pulse =
  "block animate-pulse motion-reduce:animate-none rounded-full bg-[#E8E2F0] dark:bg-[#302844]";

function Skeleton({ className = "" }: { className?: string }) {
  return <span className={`${pulse} ${className}`} />;
}

export default function Loading({
  label = "Loading your conversations...",
  className = "",
}: LoadingProps) {
  return (
    <div
      className={`w-full ${className}`}
      role="status"
      aria-live="polite"
    >
      <span className="sr-only">{label}</span>
      <div
        aria-hidden="true"
        className="mx-auto flex min-h-[100dvh] w-full max-w-[1600px] overflow-hidden bg-white dark:bg-[#090714] md:my-0 md:rounded-2xl md:shadow-2xl"
      >
        <aside className="hidden w-[350px] shrink-0 flex-col border-r border-[#E8E2F0] bg-[#F8F7FC] dark:border-[#302844] dark:bg-[#090714] md:flex">
          <div className="flex items-center gap-3 border-b border-[#E8E2F0] px-5 py-5 dark:border-[#302844]">
            <Skeleton className="size-11 rounded-2xl" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3.5 w-28 rounded-md" />
              <Skeleton className="h-2.5 w-16 rounded-md" />
            </div>
            <Skeleton className="size-9 rounded-xl" />
          </div>

          <div className="px-5 py-4">
            <Skeleton className="h-11 w-full rounded-xl" />
          </div>

          <div className="flex gap-2 px-5 pb-4">
            <Skeleton className="h-8 flex-1 rounded-full" />
            <Skeleton className="h-8 flex-1 rounded-full" />
            <Skeleton className="h-8 flex-1 rounded-full" />
          </div>

          <div className="space-y-2 px-3">
            {Array.from({ length: 6 }, (_, index) => (
              <div
                key={index}
                className="flex items-center gap-3 rounded-2xl px-3 py-3"
              >
                <Skeleton className="size-12 shrink-0 rounded-full" />
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <Skeleton className="h-3 w-24 rounded-md" />
                    <Skeleton className="h-2.5 w-9 rounded-md" />
                  </div>
                  <Skeleton className="h-2.5 w-4/5 rounded-md" />
                </div>
              </div>
            ))}
          </div>
        </aside>

        <section className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-[76px] shrink-0 items-center gap-3 border-b border-[#E8E2F0] px-4 dark:border-[#302844] sm:px-6">
            <Skeleton className="size-10 shrink-0 rounded-full md:hidden" />
            <Skeleton className="size-11 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-3.5 w-32 rounded-md" />
              <Skeleton className="h-2.5 w-20 rounded-md" />
            </div>
            <Skeleton className="size-9 rounded-xl" />
            <Skeleton className="size-9 rounded-xl" />
          </header>

          <div className="flex flex-1 flex-col justify-end gap-6 overflow-hidden bg-[#FCFBFE] px-4 py-6 dark:bg-[#0D0A18] sm:px-8">
            <div className="self-center">
              <Skeleton className="h-7 w-36 rounded-full" />
            </div>
            <div className="max-w-[72%] space-y-2">
              <Skeleton className="h-12 w-56 rounded-2xl rounded-bl-md" />
              <Skeleton className="h-2.5 w-12 rounded-md" />
            </div>
            <div className="max-w-[72%] space-y-2 self-end">
              <Skeleton className="h-16 w-72 rounded-2xl rounded-br-md bg-[#E9DDFB] dark:bg-[#35264D]" />
              <Skeleton className="ml-auto h-2.5 w-12 rounded-md" />
            </div>
            <div className="max-w-[72%] space-y-2">
              <Skeleton className="h-20 w-64 rounded-2xl rounded-bl-md" />
              <Skeleton className="h-2.5 w-12 rounded-md" />
            </div>
            <div className="max-w-[72%] space-y-2 self-end">
              <Skeleton className="h-12 w-48 rounded-2xl rounded-br-md bg-[#E9DDFB] dark:bg-[#35264D]" />
              <Skeleton className="ml-auto h-2.5 w-12 rounded-md" />
            </div>
          </div>

          <footer className="shrink-0 border-t border-[#E8E2F0] bg-white p-3 dark:border-[#302844] dark:bg-[#090714] sm:p-4">
            <div className="mx-auto flex h-14 max-w-4xl items-center gap-3 rounded-[28px] bg-[#F1EDFA] px-4 dark:bg-[#151225]">
              <Skeleton className="size-9 shrink-0 rounded-full" />
              <Skeleton className="h-3 w-36 flex-1 rounded-md" />
              <Skeleton className="size-9 shrink-0 rounded-full bg-[#D9C8F6] dark:bg-[#49366B]" />
            </div>
          </footer>
        </section>
      </div>
    </div>
  );
}
