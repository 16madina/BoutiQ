# Design System BoutiQ

Référence graphique : la page d'accueil (décembre 2026). Tout s'importe depuis `@/design` :

```ts
import { text, accents, shape, GlassIconButton, Collapsible, ChoiceChip, PrimaryButton, useEnter } from '@/design';
```

Les écrans se modernisent **un par un** avec ces briques ; on n'en crée pas de nouvelles quand une existe.

## Identité

| Rôle | Couleur | Jeton |
|---|---|---|
| Fond ivoire | `#FAF6F0` | `colors.background` |
| Crème / champagne | `#F5EDE3` / `#EAD5BC` | `colors.backgroundAlt`, `colors.champagne` |
| Caramel (action principale) | `#B87A3D` → `#8A542C` | `colors.caramel`, `gradients.activeTab` |
| Marron profond | `#58351F` | `colors.chocolate` |
| Noir élégant (action secondaire) | `#171717` | `colors.buttonPrimary` |
| Or du logo | `#C9962E` | `colors.gold` |
| Promotion | `#D83A35` | `colors.promo` |

**Accents** (collections, campagnes, bandes) : `accents.emerald`, `terracotta`, `deepBlue`, `bordeaux`, `caramel`, `chocolate`, `night`.
Pour varier des cartes voisines : `ACCENT_CYCLE`. Fonds pastel des catégories : `pastel(clair, sombre)`.

## Typographie

| Niveau | Jeton | Usage |
|---|---|---|
| Titre éditorial (Playfair) | `text.display` | nom du produit, grands titres |
| Titre de section (Playfair) | `text.section` / `FeedHeader serif` | « Tendances du moment » |
| Sur-titre | `text.kicker` | « SÉLECTION BOUTIQ », catégorie |
| Prix fort | `text.priceHero` + `text.priceHeroCurrency` | fiche produit |
| Texte | `text.body`, `typography.caption` | descriptions, mentions |

## Formes, espaces, ombres

- Espacements : `spacing` (marge d'écran 16, grille 10).
- Rayons : `radii` ; grandes cartes `radii.xl` (24) ; feuilles qui chevauchent une photo `shape.sheet` (30) ; pilules `radii.pill`.
- Ombres : `shadows.soft` (cartes), `shadows.card` (cartes en avant), `shadows.floating` (barre flottante), `shadows.button`.

## Composants

| Besoin | Composant |
|---|---|
| Bouton principal / secondaire | `PrimaryButton` (`caramel`, `dark`, `light`) |
| Bouton rond sur une photo | `GlassIconButton`, `FavoriteButton glass`, `CartIconButton variant="frosted"` |
| Surface verre (barres, en-têtes) | `GlassSurface` |
| Appui avec ressort | `PressableScale` |
| Remise | `PromoBadge` (grand), `DiscountBadge` (petit) |
| Disponibilité | `StockPill` |
| Tailles, options | `ChoiceChip` |
| Couleurs | `ColorSwatch` (contour animé) |
| Quantité | `QuantityStepper` (bornée par le stock) |
| Section extensible | `Collapsible` |
| Carte produit | `ProductCard` (`variant="immersive"` pour la version magazine) |
| Grille asymétrique | `MasonrySection` (= `ProductGridSection`) |
| Titre de section | `SectionTitle` (= `FeedHeader`, avec `kicker` et `serif`) |
| Chargement | `SkeletonBlock`, `ProductSkeleton`, `MasonrySkeleton` |
| État vide | `EmptyState` |
| Feuille du bas | `BottomSheet` (= `StoreSheet`) + `SheetAction` |

## Animations

- Réglages : `springs.press`, `springs.select`, `springs.pop` ; `durations.fast/base/slow`.
- Apparition d'une section : `entering={useEnter(index)}` (cascade plafonnée).
- Valeur qui change sur place (prix, quantité) : `entering={useFade()}` avec une `key`.
- Toujours respecter `useReducedMotion()` : aucun mouvement si la personne l'a demandé.
- Retour haptique : `haptics.selection()` (choix), `haptics.success()` (ajout au panier), `haptics.light()` (erreur douce).

## Règles

1. Aucune donnée inventée : une section sans contenu réel ne s'affiche pas.
2. Pas de grille uniforme pour les produits : `MasonrySection`.
3. Le caramel est réservé à l'action principale d'un écran ; le noir à l'action secondaire.
4. Titres éditoriaux en Playfair, interface en DM Sans.
5. Les nouvelles couleurs passent par `accents`, jamais en dur dans un écran.
