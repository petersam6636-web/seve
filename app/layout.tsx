import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import ContextFile from "@/lib/ContextFile";
import "./globals.css";

export const metadata: Metadata = {
  title: "ServeNext",
  description: "Smart waiting. Better serving.",
  icons: {
    icon: "/servenext-logo.png",
    shortcut: "/servenext-logo.png",
    apple: "/servenext-logo.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#7C3AED",
};

export default function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <html
      className="scheme-light dark:scheme-dark"
      lang="en"
      suppressHydrationWarning
    >
      <body className="min-h-full bg-[#F8F7FC] font-sans text-[#191329] dark:bg-[#090714] dark:text-[#F5F3FF]">
        <ContextFile>{children}</ContextFile>
      </body>
    </html>
  );
}

