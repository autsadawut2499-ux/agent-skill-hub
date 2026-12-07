import type { Dictionary } from "@/i18n";
import { schemaFields } from "@/lib/runs/json-schema";

type Props = {
  title: string;
  schema: Record<string, unknown>;
  labels: Dictionary["detail"];
};

export function SchemaFieldTable({ title, schema, labels }: Props) {
  const props = (schema.properties ?? {}) as Record<string, { type?: unknown; description?: string }>;
  const required = new Set((schema.required as string[] | undefined) ?? []);
  return (
    <div className="flex flex-col gap-1">
      <h3 className="font-medium">{title}</h3>
      <table className="w-full text-left text-xs">
        <thead className="text-zinc-500">
          <tr>
            <th className="py-1 font-normal">{labels.field}</th>
            <th className="font-normal">{labels.type}</th>
            <th className="font-normal" />
          </tr>
        </thead>
        <tbody>
          {schemaFields(schema).map((name) => (
            <tr key={name} className="border-t border-zinc-800 align-top">
              <td className="py-1 pr-2 font-mono">
                {name}
                {required.has(name) && <span className="text-red-400">*</span>}
              </td>
              <td className="pr-2 font-mono text-zinc-400">{String(props[name]?.type ?? labels.schemaTypeAny)}</td>
              <td className="text-zinc-400">{props[name]?.description ?? ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
