export const metadata = { title: "ออฟไลน์" };

export default function OfflinePage() {
  return (
    <main className="mx-auto flex max-w-xl flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
      <h1 className="text-2xl font-semibold">ไม่ได้เชื่อมต่ออินเทอร์เน็ต</h1>
      <p className="text-zinc-600 dark:text-zinc-400">
        ข้อมูลการ์ดทักษะต้องออนไลน์เพื่ออ่านจากฐานข้อมูล กรุณาเชื่อมต่อแล้วลองใหม่
      </p>
    </main>
  );
}
