import Link from "next/link";
import en from "@/i18n/dictionaries/en";
import th from "@/i18n/dictionaries/th";

export default function SkillNotFound() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
      <h1 className="text-xl font-semibold">{th.detail.notFound}</h1>
      <p className="text-zinc-500">{en.detail.notFound}</p>
      <Link href="/" className="link-accent">{th.detail.back} / {en.detail.back}</Link>
    </main>
  );
}
