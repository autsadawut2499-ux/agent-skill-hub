import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Noto_Sans_Thai } from "next/font/google";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SerwistProvider } from "@serwist/turbopack/react";
import { BackButton } from "@/components/BackButton";
import { LocaleSwitcher } from "@/components/LocaleSwitcher";
import { Logo } from "@/components/Logo";
import { EditableContextMenu } from "@/components/EditableContextMenu";
import { NativePasteBridge } from "@/components/NativePasteBridge";
import { SiteHeaderTools } from "@/components/site/SiteHeaderTools";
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
  return (
    <html lang={lang} className={`dark ${geistSans.variable} ${geistMono.variable} ${notoThai.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <SerwistProvider swUrl="/serwist/sw.js" disable={process.env.NODE_ENV === "development"}>
          <NativePasteBridge />
          <EditableContextMenu
            labels={{
              cut: t.common.cut,
              copy: t.common.copy,
              paste: t.common.paste,
              selectAll: t.common.selectAll,
            }}
          />
          <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-3 py-4 sm:px-5">
            <header className="flex flex-col gap-2 px-2 py-1">
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-3">
                <Link
                  href={localePath(lang)}
                  aria-label="SkyNine home"
                  className="group inline-flex shrink-0 items-center gap-2.5 justify-self-start rounded-md py-0.5 pr-1 transition-opacity hover:opacity-90"
                >
                  <Logo className="h-10 w-10 drop-shadow-[0_0_12px_rgb(34_211_238_/_0.4)] transition-transform duration-300 group-hover:scale-[1.04] sm:h-11 sm:w-11" />
                  <span className="bg-gradient-to-r from-teal-300 via-cyan-300 to-cyan-100 bg-clip-text text-lg font-bold tracking-[0.12em] text-transparent sm:text-xl sm:tracking-[0.14em]">
                    SkyNine
                  </span>
                </Link>
                <SiteHeaderTools lang={lang} t={t.chrome} />
                <div className="justify-self-end">
                  <LocaleSwitcher
                    current={lang}
                    label={t.nav.language}
                    localeLabels={{ th: t.nav.localeTh, en: t.nav.localeEn }}
                  />
                </div>
              </div>
              <div className="header-marquee w-full" aria-label="AI Agent Hub · Open Agentic Web Challenge Hackathon">
                <div className="header-marquee-track">
                  <span className="header-marquee-item">
                    AI Agent Hub<span className="header-marquee-dot">·</span>Open Agentic Web Challenge Hackathon
                  </span>
                  <span className="header-marquee-item" aria-hidden="true">
                    AI Agent Hub<span className="header-marquee-dot">·</span>Open Agentic Web Challenge Hackathon
                  </span>
                </div>
              </div>
            </header>
            <div className="panel flex flex-1 flex-col">
              <BackButton label={t.nav.back} />
              {children}
            </div>
            <footer className="flex items-center justify-center px-6 py-8">
              <p className="text-center text-[13px] tracking-[0.18em] text-zinc-500">
                Crafted by <span className="font-medium text-zinc-300">Dechasawat Group</span>
              </p>
            </footer>
          </div>
        </SerwistProvider>
      </body>
    </html>
  );
}
