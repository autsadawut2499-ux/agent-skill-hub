export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-6 py-16">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">Agent Skill Hub</h1>
        <p className="text-zinc-600 dark:text-zinc-400">
          ศูนย์รวมการ์ดทักษะเอเจนต์ ดูสเปก ทดลองรัน และเชื่อมต่อผ่าน API
        </p>
      </header>
      <section className="rounded-xl border border-dashed border-zinc-300 p-10 text-center text-zinc-500 dark:border-zinc-700">
        ยังไม่มีการ์ดทักษะที่เผยแพร่
      </section>
    </main>
  );
}
