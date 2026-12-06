# Réglages de la page Explorer (univers)

Les univers ont des valeurs par défaut dans `src/explore/universes.ts`. L'équipe peut les changer
**sans nouvelle version de l'app** en écrivant la ligne `categories` de la table `app_config`
(Supabase). Lecture par tous, écriture réservée aux comptes de modération (règles déjà en place).

Tout champ absent garde sa valeur par défaut ; tout champ invalide est ignoré.

```json
{
  "order": ["beaute", "mode", "alimentation", "electronique", "maison", "sport"],
  "hidden": ["sport"],
  "unavailable": [],
  "featured": ["beaute"],
  "sizes": { "beaute": "tall", "alimentation": "wide" },
  "colors": { "mode": "#EAD2BC" },
  "taglines": { "beaute": "Cheveux, soins et parfums" },
  "illustrations": { "mode": ["Handbag", "Dress", "High-heeled shoe"] }
}
```

| Champ | Effet |
|---|---|
| `order` | Ordre des univers dans la grille |
| `hidden` | Univers retirés de la page Explorer (leur page reste accessible par lien) |
| `unavailable` | Univers visibles mais « momentanément fermés » (message à la place des articles) |
| `featured` | Univers placés en premier, dans une grande carte |
| `sizes` | Taille dans la grille : `tall` (haute), `wide` (toute la largeur), `square` |
| `colors` | Couleur de fond (mode clair), au format `#RRGGBB` |
| `taglines` | Accroche (60 caractères au plus) |
| `illustrations` | 1 à 3 illustrations : nom Fluent 3D (`Handbag`) ou adresse `https://` d'une image détourée |

Exemple (SQL, compte de modération) :

```sql
insert into app_config (key, value) values ('categories', '{"featured": ["beaute"]}')
on conflict (key) do update set value = excluded.value, updated_at = now();
```

## Sous-catégories

Table `subcategories` (migration `20261206100000_subcategories.sql`) : une liste par univers,
lisible par tous, modifiable seulement par la modération. Chaque produit peut en avoir une
(colonne `products.subcategory`, facultative), choisie par le vendeur dans l'éditeur.

- Ajouter : `insert into subcategories (id, category, name, position) values ('mode-enfant', 'mode', 'Enfant', 6);`
- Renommer ou réordonner : `update subcategories set name = …, position = … where id = …;`
- Masquer sans perdre le classement des produits : `update subcategories set active = false where id = …;`
- Supprimer : les produits concernés perdent simplement leur sous-catégorie.

Une sous-catégorie qui n'appartient pas à l'univers du produit est retirée automatiquement
(par exemple quand le vendeur change la catégorie). Sur la page d'un univers, seules les
sous-catégories qui ont au moins un article apparaissent, avec leur nombre réel.

## Ce qui n'existe pas encore dans la base

- **Popularité** : pas de compteur public (vues, favoris, ventes par produit). Le tri
  « Popularité » et la section « Populaires » attendent une vue agrégée côté serveur.
- **Nouvelles catégories** (Enfants, Automobile…) : la liste des catégories est fixée dans
  l'app (`CategoryId`) ; en ajouter demande une version de l'app et la mise à jour de la
  contrainte côté base.
