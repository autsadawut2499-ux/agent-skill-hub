import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Noto_Sans_Thai } from "next/font/google";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SerwistProvider } from "@serwist/turbopack/react";
import { LocaleSwitcher } from "@/components/LocaleSwitcher";
import { Logo } from "@/components/Logo";
import { NavLinks } from "@/components/NavLinks";
import { getDictionary, isLocale, localePath, locales } from "@/i18n";
import "../globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const notoThai = Noto_Sans_Thai({ variable: "--font-thai", subsets: ["thai"] });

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
    appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "Skill Hub" },
  };
}

export const viewport: Viewport = { themeColor: "#060c18" };

export default async function RootLayout({ children, params }: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const t = getDictionary(lang);
  const nav = [
    { href: localePath(lang), label: t.nav.overview, match: "^/(th|en)/?$" },
    { href: `${localePath(lang)}#skills`, label: t.nav.skills, match: "^/(th|en)/skills/" },
    { href: localePath(lang, "/agent"), label: t.nav.agent, match: "^/(th|en)/agent" },
    { href: localePath(lang, "/settings"), label: t.nav.settings, match: "^/(th|en)/settings" },
  ];
  return (
    <html lang={lang} className={`dark ${geistSans.variable} ${geistMono.variable} ${notoThai.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <SerwistProvider swUrl="/serwist/sw.js" disable={process.env.NODE_ENV === "development"}>
          <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-3 py-4 sm:px-5">
            <header className="flex flex-wrap items-center gap-x-8 gap-y-3 px-2 py-1">
              <Link href={localePath(lang)} className="flex items-center gap-2.5 text-lg font-semibold text-zinc-50">
                <Logo />
                Agent Skill Hub
              </Link>
              <NavLinks items={nav} />
              <div className="ml-auto flex items-center gap-3">
                <LocaleSwitcher current={lang} label={t.nav.language} />
                <Link href={`${localePath(lang)}#skills`} className="btn-primary">
                  <span aria-hidden="true">+</span> {t.nav.create}
                </Link>
              </div>
            </header>
            <div className="panel flex flex-1 flex-col">{children}</div>
            <footer className="panel flex flex-wrap items-center gap-x-8 gap-y-2 px-6 py-5 text-sm">
              <span className="text-base font-semibold text-zinc-50">{t.footer.group}</span>
              <a href="/agent-manifest.json" className="text-zinc-400 hover:text-zinc-100">{t.footer.manifest}</a>
              <a href="/skill_hub.network.json" className="text-zinc-400 hover:text-zinc-100">{t.nav.network}</a>
              <Link href="/api/v1/skills" prefetch={false} className="text-zinc-400 hover:text-zinc-100">{t.footer.api}</Link>
              <span className="ml-auto text-zinc-500">© 2026 Agent Skill Hub. {t.footer.rights}</span>
            </footer>
          </div>
        </SerwistProvider>
      </body>
    </html>
  );
}
