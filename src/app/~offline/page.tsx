import en from "@/i18n/dictionaries/en";
import th from "@/i18n/dictionaries/th";

export const metadata = { title: "Offline | ออฟไลน์" };

export default function OfflinePage() {
  return (
    <main className="mx-auto flex max-w-xl flex-1 flex-col items-center justify-center gap-6 px-6 text-center">
      {[th, en].map((t, i) => (
        <section key={i} lang={i === 0 ? "th" : "en"} className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold">{t.offline.title}</h1>
          <p className="text-zinc-600 dark:text-zinc-400">{t.offline.body}</p>
        </section>
      ))}
    </main>
  );
}
