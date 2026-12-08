import { Suspense } from "react";
import LinkFlow from "./LinkFlow";

type LinkPageProps = {
  searchParams: Promise<{ id?: string | string[] }>;
};

function LinkLoading() {
  return (
    <main className="flex min-h-[100dvh] items-center justify-center bg-[#F8F7FC] px-5 text-[#191329] dark:bg-[#090714] dark:text-[#F5F3FF]">
      <p className="text-sm text-slate-600 dark:text-[#AAA3BB]">
        Preparing your member link...
      </p>
    </main>
  );
}

export default function LinkPage({ searchParams }: LinkPageProps) {
  return (
    <Suspense fallback={<LinkLoading />}>
      <ResolveLink searchParams={searchParams} />
    </Suspense>
  );
}

async function ResolveLink({ searchParams }: LinkPageProps) {
  const params = await searchParams;
  const rawUserId = Array.isArray(params.id) ? params.id[0] : params.id;

  return (
    <LinkFlow
      key={rawUserId ?? "invalid"}
      ownerId={rawUserId ?? null}
    />
  );
}
