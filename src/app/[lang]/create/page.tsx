import type { Metadata } from "next";
import { Suspense } from "react";
import { CreateSkillForm } from "@/components/CreateSkillForm";
import { EditPinPageGate } from "@/components/EditPinGate";
import { MyCards } from "@/components/MyCards";
import { defaultLocale, getDictionary, isLocale, type Dictionary, type Locale } from "@/i18n";

export async function generateMetadata({ params }: PageProps<"/[lang]/create">): Promise<Metadata> {
  return { title: getDictionary((await params).lang).create.title };
}

async function CreateBody({
  lang,
  searchParams,
  create,
  editPin,
  run,
  code,
  detail,
  mine,
}: {
  lang: Locale;
  searchParams: Promise<{ edit?: string | string[]; unlock?: string | string[] }>;
  create: Dictionary["create"];
  editPin: Dictionary["editPin"];
  run: Dictionary["run"];
  code: Dictionary["code"];
  detail: Dictionary["detail"];
  mine: Dictionary["mine"];
}) {
  const params = await searchParams;
  const edit = params.edit;
  const unlock = params.unlock;
  const editSlug = typeof edit === "string" ? edit : undefined;
  const unlockToken = typeof unlock === "string" ? unlock : undefined;
  const form = (
    <CreateSkillForm
      key={`${lang}:${editSlug ?? "_draft"}`}
      lang={lang}
      t={create}
      run={run}
      code={code}
      detail={detail}
      editSlug={editSlug}
    />
  );
  return (
    <>
      {editSlug ? (
        <EditPinPageGate
          slug={editSlug}
          labels={editPin}
          loadingLabel={create.loading}
          initialUnlockToken={unlockToken}
        >
          {form}
        </EditPinPageGate>
      ) : (
        form
      )}
      <MyCards lang={lang} t={mine} detail={detail} />
    </>
  );
}

export default async function CreatePage({ params, searchParams }: PageProps<"/[lang]/create">) {
  const raw = (await params).lang;
  const lang: Locale = isLocale(raw) ? raw : defaultLocale;
  const t = getDictionary(lang);
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-10">
      <header className="flex flex-col gap-1">
        <h1 className="glow-heading text-3xl font-bold">{t.create.title}</h1>
      </header>
      <Suspense fallback={<p className="text-sm text-zinc-500">{t.create.loading}</p>}>
        <CreateBody
          lang={lang}
          searchParams={searchParams}
          create={t.create}
          editPin={t.editPin}
          run={t.run}
          code={t.code}
          detail={t.detail}
          mine={t.mine}
        />
      </Suspense>
    </main>
  );
}
