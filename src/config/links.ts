import * as Linking from 'expo-linking';
import { Platform, Share } from 'react-native';

/**
 * Adresse publique des boutiques : chaque boutique a son sous-domaine,
 * ex. « chezaicha.boutiq.pro ». La page web (dossier web/, hébergée sur Vercel)
 * affiche la boutique et son aperçu dans WhatsApp ; elle propose d'ouvrir l'app.
 * Mettre null pour revenir aux liens profonds de l'app (boutiq://store/...).
 */
export const PUBLIC_DOMAIN: string | null = 'boutiq.pro';

/** Texte affiché à l'utilisateur (court et lisible). */
export function storeDisplayAddress(slug: string): string {
  return PUBLIC_DOMAIN ? `${slug}.${PUBLIC_DOMAIN}` : `boutiq://store/${slug}`;
}

/** Lien réellement partagé. */
export function storeUrl(slug: string): string {
  if (PUBLIC_DOMAIN) return `https://${slug}.${PUBLIC_DOMAIN}`;
  return Linking.createURL(`/store/${slug}`);
}

export function storeShareMessage(name: string, slug: string): string {
  return `Découvrez ma boutique « ${name} » sur BoutiQ 🛍️\n${storeUrl(slug)}`;
}

/** Ouvre WhatsApp avec le message pré-rempli (repli : feuille de partage du système). */
export async function shareOnWhatsApp(message: string) {
  const url = `whatsapp://send?text=${encodeURIComponent(message)}`;
  try {
    if (Platform.OS !== 'web' && (await Linking.canOpenURL(url))) {
      await Linking.openURL(url);
      return;
    }
    if (Platform.OS === 'web') {
      await Linking.openURL(`https://wa.me/?text=${encodeURIComponent(message)}`);
      return;
    }
  } catch {
    // on bascule sur le partage système
  }
  await Share.share({ message }).catch(() => {});
}

export async function shareAnywhere(message: string) {
  await Share.share({ message }).catch(() => {});
}
