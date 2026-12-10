import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { cookies } from "next/headers";
import ContextFile from "@/lib/ContextFile";
import "./globals.css";

export const metadata: Metadata = {
  title: "ServeNext",
  description: "Smart waiting. Better serving.",
};

export const viewport: Viewport = {
  themeColor: "#7C3AED",
};

export default async function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  const cookieStore = await cookies();
  const initialTheme =
    cookieStore.get("servenext-theme")?.value === "dark" ? "dark" : "light";

  return (
    <html
      data-theme={initialTheme}
      className="scheme-light dark:scheme-dark"
      lang="en"
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html:
              'try{const theme=localStorage.getItem("servenext-theme");if(theme==="dark"||theme==="light")document.documentElement.dataset.theme=theme;}catch{}',
          }}
        />
      </head>
      <body className="min-h-full bg-[#F8F7FC] font-sans text-[#191329] dark:bg-[#090714] dark:text-[#F5F3FF]">
        <ContextFile>{children}</ContextFile>
      </body>
    </html>
  );
}

