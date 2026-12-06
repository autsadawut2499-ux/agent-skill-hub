import { defaultLocale, isLocale, type Locale } from "./config";
import en from "./dictionaries/en";
import th, { type Dictionary } from "./dictionaries/th";

export type { Dictionary };
export * from "./config";

const dictionaries: Record<Locale, Dictionary> = { th, en };

export function getDictionary(locale: string): Dictionary {
  return dictionaries[isLocale(locale) ? locale : defaultLocale];
}
