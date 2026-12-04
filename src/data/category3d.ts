import { pastel } from '@/theme/accents';

/**
 * Illustrations 3D des catégories de l'accueil.
 *
 * Provisoire : collection « Fluent 3D » de Microsoft (licence MIT), servie par jsDelivr et mise
 * en cache par l'app. Une même famille d'objets, même lumière et même perspective.
 *
 * Fichiers définitifs à produire (sur mesure BoutiQ), puis à placer dans assets/categories/ :
 *   mode.png          sac à main structuré (cuir caramel, fermoir doré)
 *   electronique.png  smartphone + écouteurs sans fil
 *   maison.png        fauteuil contemporain en velours + petite lampe
 *   beaute.png        rouge à lèvres + flacon de parfum ambré
 *   alimentation.png  panier tressé de fruits et légumes frais
 *   sport.png         baskets de course
 *   plus.png          sacs shopping BoutiQ (pour « Plus »)
 * Format : PNG transparent 512 × 512, objet centré occupant ~80 %, lumière en haut à gauche,
 * ombre portée douce incluse, poids < 60 Ko (compressé). Remplacer alors `uri` par `require(...)`.
 */

const FLUENT = 'https://cdn.jsdelivr.net/gh/microsoft/fluentui-emoji@main/assets';
const asset = (folder: string, file: string) => `${FLUENT}/${encodeURIComponent(folder)}/3D/${file}_3d.png`;

export interface Category3D {
  /** Objet principal. */
  main: string;
  /** Petit objet secondaire, posé devant (facultatif). */
  extra?: string;
  /** Fond pastel de la tuile. */
  background: string;
}

export const CATEGORY_3D: Record<string, Category3D> = {
  mode: { main: asset('Handbag', 'handbag'), extra: asset('Dress', 'dress'), background: pastel('#F4DCDF', '#4A2A2E') },
  electronique: { main: asset('Mobile phone', 'mobile_phone'), extra: asset('Headphone', 'headphone'), background: pastel('#DCE6F2', '#25303F') },
  maison: { main: asset('Couch and lamp', 'couch_and_lamp'), background: pastel('#EDE2D0', '#3F3426') },
  beaute: { main: asset('Lipstick', 'lipstick'), extra: asset('Lotion bottle', 'lotion_bottle'), background: pastel('#F7DCEA', '#46283A') },
  alimentation: { main: asset('Basket', 'basket'), extra: asset('Pineapple', 'pineapple'), background: pastel('#DDEBD6', '#27392B') },
  sport: { main: asset('Running shoe', 'running_shoe'), extra: asset('Soccer ball', 'soccer_ball'), background: pastel('#F8E4CB', '#45331F') },
  plus: { main: asset('Shopping bags', 'shopping_bags'), background: pastel('#E9E0F2', '#352C40') },
};
