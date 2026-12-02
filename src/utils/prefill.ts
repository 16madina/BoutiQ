import { COUNTRIES } from '@/data/countries';

/** Pays de l'appareil (réglage de langue/région : « fr-SN » → SN), s'il fait partie de la liste. */
export function deviceCountry(): string | undefined {
  try {
    const locale = Intl.DateTimeFormat().resolvedOptions().locale ?? '';
    const region = locale.match(/[-_]([A-Za-z]{2})(?:[-_]|$)/)?.[1]?.toUpperCase();
    return region && COUNTRIES.some((c) => c.code === region) ? region : undefined;
  } catch {
    return undefined;
  }
}

/** Indicatif téléphonique d'un pays (« SN » → « +221 »). */
export function dialFor(code?: string) {
  return code ? COUNTRIES.find((c) => c.code === code)?.dial : undefined;
}

/** Nombre de chiffres d'un numéro (« +221 » seul = 3 : pas encore de numéro). */
export function phoneDigits(v: string) {
  return v.replace(/\D/g, '').length;
}
