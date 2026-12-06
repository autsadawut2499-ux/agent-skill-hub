import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { SerwistProvider } from "@serwist/turbopack/react";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  applicationName: "Agent Skill Hub",
  title: {
    default: "Agent Skill Hub",
    template: "%s | Agent Skill Hub",
  },
  description: "ศูนย์รวมการ์ดทักษะเอเจนต์ พร้อม API ให้เอเจนต์ภายนอกเรียกใช้",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Skill Hub",
  },
};

export const viewport: Viewport = {
  themeColor: "#18181b",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="th"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <SerwistProvider swUrl="/serwist/sw.js" disable={process.env.NODE_ENV === "development"}>
          <nav className="border-b border-zinc-200 dark:border-zinc-800">
            <div className="mx-auto flex max-w-5xl items-center gap-5 px-6 py-3 text-sm">
              <Link href="/" className="font-semibold">Agent Skill Hub</Link>
              <Link href="/agent">คุยกับเอเจนต์</Link>
              <Link href="/settings">ตั้งค่า LLM / คีย์</Link>
              <a href="/agent-manifest.json" className="ml-auto text-zinc-500">agent-manifest.json</a>
            </div>
          </nav>
          {children}
        </SerwistProvider>
      </body>
    </html>
  );
}
