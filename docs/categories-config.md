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

## Ce qui n'existe pas encore dans la base

- **Sous-catégories** : aucun champ ne les porte. Il faudrait une colonne `subcategory` sur
  `products`, un choix dans l'éditeur de produit, et la liste par univers dans ces réglages.
- **Popularité** : pas de compteur public (vues, favoris, ventes par produit). Le tri
  « Popularité » et la section « Populaires » attendent une vue agrégée côté serveur.
- **Nouvelles catégories** (Enfants, Automobile…) : la liste des catégories est fixée dans
  l'app (`CategoryId`) ; en ajouter demande une version de l'app et la mise à jour de la
  contrainte côté base.
