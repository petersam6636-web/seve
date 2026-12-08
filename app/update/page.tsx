import Link from "next/link";
import { ArrowLeft, RefreshCw } from "lucide-react";
import BottomNavigation from "@/components/BottomNavigation";

export default function UpdatePage() {
  return (
    <main className="page-navigation-enter touch-pan-y min-h-[100dvh] bg-[#F8F7FC] px-5 pb-28 pt-8 text-[#191329] dark:bg-[#090714] dark:text-[#F5F3FF] md:pb-8">
      <div className="mx-auto max-w-3xl">
        <Link
          href="/home"
          className="inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-[#7C3AED] transition hover:bg-[#F1EDFA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] dark:text-[#C4B5FD] dark:hover:bg-[#201A35]"
        >
          <ArrowLeft size={17} aria-hidden="true" />
          Back to conversations
        </Link>

        <header className="mt-10">
          <p className="text-sm font-semibold text-[#7C3AED] dark:text-[#C4B5FD]">
            ServeNext
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight">Updates</h1>
          <p className="mt-2 text-sm text-[#706B80] dark:text-[#AAA3BB]">
            Important news and improvements will appear here.
          </p>
        </header>

        <section className="mt-8 rounded-3xl border border-[#E8E2F0] bg-white p-8 shadow-sm dark:border-[#302844] dark:bg-[#151225]">
          <div className="flex size-12 items-center justify-center rounded-2xl bg-[#F1EDFA] text-[#7C3AED] dark:bg-[#201A35] dark:text-[#C4B5FD]">
            <RefreshCw size={22} aria-hidden="true" />
          </div>
          <h2 className="mt-5 text-lg font-semibold">You&apos;re up to date</h2>
          <p className="mt-2 max-w-lg text-sm leading-6 text-[#706B80] dark:text-[#AAA3BB]">
            There are no updates to show right now. Check back here for new
            features and announcements.
          </p>
        </section>
      </div>
      <BottomNavigation
        activeTab="update"
        settingsHref="/home?view=settings"
        className="md:hidden"
      />
    </main>
  );
}
