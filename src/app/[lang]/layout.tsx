import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SerwistProvider } from "@serwist/turbopack/react";
import { LocaleSwitcher } from "@/components/LocaleSwitcher";
import { getDictionary, isLocale, localePath, locales } from "@/i18n";
import "../globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export function generateStaticParams() {
  return locales.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: LayoutProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  return {
    applicationName: "Agent Skill Hub",
    title: { default: "Agent Skill Hub", template: "%s | Agent Skill Hub" },
    description: getDictionary(lang).meta.description,
    alternates: { languages: Object.fromEntries(locales.map((l) => [l, `/${l}`])) },
    appleWebApp: { capable: true, statusBarStyle: "default", title: "Skill Hub" },
  };
}

export const viewport: Viewport = { themeColor: "#18181b" };

export default async function RootLayout({ children, params }: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const t = getDictionary(lang);
  return (
    <html lang={lang} className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <SerwistProvider swUrl="/serwist/sw.js" disable={process.env.NODE_ENV === "development"}>
          <nav className="border-b border-zinc-200 dark:border-zinc-800">
            <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-5 gap-y-2 px-6 py-3 text-sm">
              <Link href={localePath(lang)} className="font-semibold">Agent Skill Hub</Link>
              <Link href={localePath(lang)}>{t.nav.skills}</Link>
              <Link href={localePath(lang, "/agent")}>{t.nav.agent}</Link>
              <Link href={localePath(lang, "/settings")}>{t.nav.settings}</Link>
              <span className="ml-auto flex items-center gap-4">
                <a href="/agent-manifest.json" className="text-zinc-500">agent-manifest.json</a>
                <LocaleSwitcher current={lang} label={t.nav.language} />
              </span>
            </div>
          </nav>
          {children}
        </SerwistProvider>
      </body>
    </html>
  );
}
