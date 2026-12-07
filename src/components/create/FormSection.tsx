export function FormSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="card flex flex-col gap-3 p-5">
      <h2 className="font-semibold text-zinc-50">{title}</h2>
      {children}
    </section>
  );
}
