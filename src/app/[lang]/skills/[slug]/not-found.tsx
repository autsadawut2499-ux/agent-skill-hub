import Link from "next/link";
import { cookies } from "next/headers";
import { defaultLocale, getDictionary, isLocale, localePath, LOCALE_COOKIE } from "@/i18n";

export default async function SkillNotFound() {
  const jar = await cookies();
  const raw = jar.get(LOCALE_COOKIE)?.value;
  const lang = isLocale(raw) ? raw : defaultLocale;
  const t = getDictionary(lang).detail;
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
      <h1 className="text-xl font-semibold">{t.notFound}</h1>
      <Link href={localePath(lang)} className="link-accent">
        SkyNine
      </Link>
    </main>
  );
}
