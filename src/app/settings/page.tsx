import { LlmSettings } from "@/components/LlmSettings";

export const metadata = { title: "ตั้งค่า LLM และคีย์" };

export default function SettingsPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-6 py-10">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">ตั้งค่า LLM และคีย์</h1>
        <p className="text-zinc-600 dark:text-zinc-400">
          เลือกผู้ให้บริการ โมเดล และคีย์ของคุณเอง (BYOK) สำหรับเอเจนต์ที่รันในเบราว์เซอร์ เว็บไซต์ไม่จ่ายค่า LLM แทน และคีย์ไม่ถูกส่งมาที่เซิร์ฟเวอร์ของเรา
        </p>
      </header>
      <LlmSettings />
      <section className="flex flex-col gap-2 rounded-xl border border-dashed border-zinc-300 p-5 text-sm dark:border-zinc-700">
        <h2 className="text-lg font-semibold">คีย์เชื่อมต่อเอเจนต์ภายนอก</h2>
        <p className="text-zinc-600 dark:text-zinc-400">
          คีย์สำหรับเรียก <code>POST /api/v1/skills/[slug]/invoke</code> แยกจากคีย์ LLM ด้านบน ออกได้ต่อการ์ดทักษะในหน้า <code>/skills/[slug]/connect</code> (เปิดใช้ในขั้นถัดไป)
        </p>
      </section>
    </main>
  );
}
