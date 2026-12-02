/**
 * Coordonnées et date des textes légaux, communes à l'application et au site boutiq.pro.
 * Source unique : web/content/legal.json (champ « config »). À compléter avant la publication.
 */
import legal from '../../web/content/legal.json';

/** Adresse e-mail de contact de l'équipe (aide, signalement, demandes sur les données). */
export const SUPPORT_EMAIL: string | null = legal.config.supportEmail;

/** Nom de l'entreprise ou de la personne responsable de BoutiQ (mentions légales). */
export const LEGAL_ENTITY: string | null = legal.config.legalEntity;

/** Date de dernière mise à jour des textes légaux. */
export const LEGAL_UPDATED: string = legal.config.updated;

/** Pages publiques, à donner à l'App Store et à Google Play. */
export const LEGAL_WEB = {
  privacy: 'https://boutiq.pro/confidentialite',
  terms: 'https://boutiq.pro/conditions',
  accountDeletion: 'https://boutiq.pro/suppression-compte',
  support: 'https://boutiq.pro/aide',
} as const;
