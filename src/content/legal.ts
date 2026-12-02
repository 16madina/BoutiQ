import legal from '../../web/content/legal.json';
import { LEGAL_ENTITY, SUPPORT_EMAIL } from '@/config/legal';

/**
 * Textes légaux affichés dans l'application (Paramètres → Informations légales).
 * Source unique, partagée avec le site boutiq.pro : web/content/legal.json.
 * Rédigés d'après ce que fait réellement l'application ; à faire relire par un juriste.
 */

export type LegalDocId = keyof typeof legal.docs;

export interface LegalDoc {
  title: string;
  intro: string;
  sections: { title: string; paragraphs: string[] }[];
}

const editor = LEGAL_ENTITY ?? 'l’équipe BoutiQ';
const contact = SUPPORT_EMAIL ? `Écrivez-nous à ${SUPPORT_EMAIL}.` : 'Écrivez-nous depuis l’application : Paramètres → Aide.';
const fill = (s: string) => s.replace(/\{editeur\}/g, editor).replace(/\{contact\}/g, contact);

export const LEGAL_DOCS = Object.fromEntries(
  Object.entries(legal.docs).map(([id, d]) => [
    id,
    {
      title: d.title,
      intro: fill(d.intro),
      sections: d.sections.map((s) => ({ title: s.title, paragraphs: s.paragraphs.map(fill) })),
    },
  ]),
) as Record<LegalDocId, LegalDoc>;
