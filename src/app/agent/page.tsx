import { AgentMount } from "@/components/AgentMount";

export const metadata = { title: "คุยกับเอเจนต์" };

export default function AgentPage() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 px-6 py-10">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">คุยกับเอเจนต์ Skill Hub</h1>
        <p className="text-zinc-600 dark:text-zinc-400">
          ถามหาการ์ดทักษะ ดู JSON รับเข้า/ผลลัพธ์ และวิธีเชื่อมต่อ เอเจนต์รันในเบราว์เซอร์ของคุณ
        </p>
        <p className="text-xs text-zinc-500">
          ข้อความและข้อมูลที่เอเจนต์อ่านจะถูกส่งไปยังผู้ให้บริการ LLM ที่คุณเลือก คีย์ของคุณเก็บในเบราว์เซอร์นี้เท่านั้น
        </p>
      </header>
      <AgentMount />
    </main>
  );
}
