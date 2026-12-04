#!/usr/bin/env python3
"""Boutiques de départ de BoutiQ (comptes de l'équipe) : génère la liste des photos à envoyer
et le SQL qui crée profils, boutiques, vitrines et produits.
Photos : Unsplash (licence libre), sans marque visible. Prix en FCFA, livraison à Abidjan."""
import json, sys, uuid, pathlib

OUT = pathlib.Path(sys.argv[1])
IDS = json.loads((OUT / 'user_ids.json').read_text())
U = lambda pid, w, h: f"https://images.unsplash.com/photo-{pid}?w={w}&h={h}&fit=crop&q=80&auto=format&fm=jpg"
PHONE = '+225 0799656565'
ABJ = [{'country': 'CI', 'city': 'Abidjan', 'price': 1500, 'delay': '1d'}, {'country': 'CI', 'price': 3000, 'delay': '3d'}]
ABJ_BIG = [{'country': 'CI', 'city': 'Abidjan', 'price': 10000, 'delay': '2d'}, {'country': 'CI', 'price': 25000, 'delay': '1w'}]

STORES = [
  dict(email='missdeemindset@gmail.com', first='Aïcha', last='Koné', slug='eclat-naturel', name='Éclat Naturel', category='beaute', template='beaute', accent='#B5835A',
       tagline='Soins naturels au karité', description='Soins de la peau naturels : beurre de karité, sérums et laits corporels. Livraison partout à Abidjan.',
       logo='1779437141537-62577b216307', banner='1714041691623-35d1b8c5e28b', products=[
         ('Beurre de karité pur 250 g', 3500, None, '1779437141537-62577b216307', 'Beurre de karité brut, non raffiné, pour la peau et les cheveux. Nourrit et protège les peaux sèches. Pot de 250 g.', 40, ABJ),
         ('Sérum éclat vitamine C 30 ml', 9500, 12000, '1714041691623-35d1b8c5e28b', 'Sérum léger à la vitamine C pour un teint plus lumineux et uniforme. Appliquer quelques gouttes le matin sur peau propre. Flacon de 30 ml.', 25, ABJ),
         ('Lait corporel hydratant 250 ml', 5000, None, '1633171036157-78d53387fdc0', 'Lait pour le corps à texture fondante, pénètre vite sans coller. Pour une peau douce toute la journée. Flacon de 250 ml.', 30, ABJ),
       ]),
  dict(email='16madina@gmail.com', first='Madina', last='Traoré', slug='madina-hair', name='Madina Hair', category='beaute', template='beaute', accent='#7A3E48',
       tagline='Mèches et perruques', description='Mèches pour tresses, tissages et perruques. Conseils de pose sur WhatsApp, livraison à Abidjan.',
       logo='1759756655332-d66200497312', banner='1700219212623-77aebb917034', products=[
         ('Mèches pour tresses (lot de 5)', 4500, None, '1759756655332-d66200497312', 'Mèches synthétiques douces pour tresses et vanilles, faciles à poser. Lot de 5 paquets, coloris au choix.', 60, ABJ),
         ('Perruque bouclée naturelle 18 pouces', 45000, 55000, '1783512785019-8bcb76a68d5a', 'Perruque aux longues boucles, aspect naturel, se porte tous les jours. Longueur 18 pouces, filet ajustable.', 8, ABJ),
         ('Tissage ondulé (3 paquets)', 30000, None, '1560264641-1b5191cc63e2', 'Tissage ondulé souple et brillant. Lot de 3 paquets pour une tête complète.', 12, ABJ),
         ('Perruques fantaisie couleurs', 15000, None, '1634315775834-3e1ac73de6b6', 'Perruques courtes de couleur pour les fêtes et les séances photo. Plusieurs couleurs disponibles.', 15, ABJ),
       ]),
  dict(email='carflexapp@gmail.com', first='Karim', last='Diallo', slug='volt-tech', name='Volt Tech', category='electronique', template='electronique', accent='#1F5FAD',
       tagline='Audio et accessoires', description='Écouteurs, casques, enceintes et batteries externes. Produits testés avant envoi, livraison rapide à Abidjan.',
       logo='1505740420928-5e560c06d30e', banner='1583394838336-acd977736f90', products=[
         ('Écouteurs sans fil Bluetooth', 12500, 15000, '1578319439584-104c94d37305', 'Écouteurs sans fil avec boîtier de charge. Son clair, micro pour les appels, jusqu’à 5 h d’écoute par charge.', 25, ABJ),
         ('Casque audio Bluetooth', 19900, None, '1505740420928-5e560c06d30e', 'Casque fermé confortable, pliable, autonomie d’environ 20 h. Se connecte aussi avec un câble.', 15, ABJ),
         ('Enceinte Bluetooth portable', 17500, None, '1507878566509-a0dbe19677a5', 'Enceinte compacte au son puissant, pour la maison ou en sortie. Recharge USB.', 18, ABJ),
         ('Batterie externe 20 000 mAh', 11000, None, '1760708825913-65a50b3dc39b', 'Batterie externe de grande capacité avec câbles intégrés. Recharge un téléphone plusieurs fois.', 30, ABJ),
         ('Montre connectée', 22000, None, '1523275335684-37898b6baf30', 'Montre connectée : pas, sommeil, fréquence cardiaque et notifications du téléphone. Bracelet silicone.', 10, ABJ),
       ]),
  dict(email='jamaltej@gmail.com', first='Jamal', last='Touré', slug='wax-elegance', name='Wax & Élégance', category='mode', template='mode', accent='#A23B2A',
       tagline='Mode en wax', description='Tenues en wax et pagne pour toutes les occasions. Tailles S à XL, retouches possibles.',
       logo='1784160053635-424cf07f567c', banner='1696962678565-bee84e6b9cb6', products=[
         ('Ensemble wax deux pièces', 25000, None, '1784160053635-424cf07f567c', 'Ensemble haut et pantalon en wax, coupe ample et confortable. Idéal pour les cérémonies.', 10, ABJ),
         ('Robe bustier en wax', 21000, 26000, '1664151100152-333a5c85efbe', 'Robe bustier froncée en wax aux couleurs vives. Taille élastique, très agréable à porter.', 8, ABJ),
         ('Crop top wax', 9500, None, '1628144029346-8a98676311b6', 'Haut court en wax, noué à la taille. Se porte avec une jupe ou un pantalon.', 14, ABJ),
         ('Robe longue imprimée', 18500, None, '1572804013309-59a88b7e92f1', 'Robe longue imprimée à ceinture, légère et élégante pour les sorties.', 9, ABJ),
       ]),
  dict(email='deenadiallo84@gmail.com', first='Fatou', last='Diallo', slug='saveurs-du-marche', name='Saveurs du Marché', category='alimentation', template='alimentation', accent='#3E7B3A',
       tagline='Épicerie et produits frais', description='Épices, riz, huiles et fruits frais du marché, livrés chez vous à Abidjan.',
       logo='1596040033229-a9821ebd058d', banner='1601493700631-2b16ec4b4716', products=[
         ('Coffret d’épices du marché', 5000, None, '1596040033229-a9821ebd058d', 'Assortiment d’épices : piment, gingembre, poivre, curcuma et feuilles de laurier. Pour relever vos sauces.', 30, ABJ),
         ('Riz parfumé 5 kg', 6500, None, '1586201375761-83865001e31c', 'Riz long grain parfumé, sac de 5 kg. Grains fins qui ne collent pas.', 40, ABJ),
         ('Huile d’olive vierge 1 L', 7500, None, '1474979266404-7eaacbcd87c5', 'Huile d’olive vierge pour la cuisine et les salades. Bouteille de 1 litre.', 20, ABJ),
         ('Ananas frais (la pièce)', 1000, None, '1550258987-190a2d41a8ba', 'Ananas mûr et sucré, choisi le jour de la livraison.', 50, [{'country': 'CI', 'city': 'Abidjan', 'price': 1000, 'delay': 'same_day'}]),
       ]),
  dict(email='dinastar@hotmail.com', first='Mariam', last='Bamba', slug='maison-akwaba', name='Maison Akwaba', category='maison', template='generaliste', accent='#8A6A4A',
       tagline='Meubles et décoration', description='Meubles et décoration pour un intérieur chaleureux. Livraison et installation à Abidjan.',
       logo='1567538096630-e0c55bd6374c', banner='1615800001964-5afd0ae8e49a', products=[
         ('Lampe sur pied design', 35000, None, '1507473885765-e6ed057f782c', 'Lampe sur pied en métal gris, tête orientable. Ampoule non fournie.', 6, ABJ_BIG),
         ('Fauteuil capitonné blanc', 95000, None, '1567538096630-e0c55bd6374c', 'Fauteuil capitonné au tissu doux, pieds blancs. Parfait pour un salon ou une chambre.', 4, ABJ_BIG),
         ('Canapé 3 places velours vert', 320000, 360000, '1555041469-a586c61ea9bc', 'Canapé 3 places en velours vert, assise confortable et pieds en bois.', 2, ABJ_BIG),
       ]),
  dict(email='kiloflyapp@hotmail.com', first='Awa', last='Cissé', slug='chic-accessoires', name='Chic Accessoires', category='mode', template='editorial', accent='#C08750',
       tagline='Sacs et bijoux', description='Sacs en cuir, bijoux et lunettes pour compléter vos tenues. Livraison à Abidjan et partout en Côte d’Ivoire.',
       logo='1691480250099-a63081ecfcb8', banner='1603219527847-24c87f552a77', products=[
         ('Sac à main camel en cuir', 27500, 32000, '1691480250099-a63081ecfcb8', 'Sac à main en cuir camel avec boucles et bandoulière amovible. Grand compartiment intérieur.', 6, ABJ),
         ('Sac cabas en cuir', 22000, None, '1624687943971-e86af76d57de', 'Grand sac cabas en cuir souple, idéal pour le travail ou les courses.', 7, ABJ),
         ('Créoles dorées', 6500, None, '1615655114865-4cc1bda5901e', 'Boucles d’oreilles créoles dorées, légères, fermeture sécurisée.', 20, ABJ),
         ('Lunettes de soleil rondes', 9000, None, '1511499767150-a48a237f0083', 'Lunettes de soleil rondes à monture dorée, verres teintés.', 15, ABJ),
         ('Collier de perles', 8500, None, '1515562141207-7a88fb7ce338', 'Collier de perles nacrées, élégant pour les cérémonies.', 12, ABJ),
       ]),
]

uploads, sql = [], []
q = lambda s: "'" + str(s).replace("'", "''") + "'"
for st in STORES:
    uid = IDS[st['email']]
    sid = str(uuid.uuid5(uuid.NAMESPACE_URL, 'boutiq-store-' + st['slug']))
    avatar = f"users/{uid}/{uuid.uuid5(uuid.NAMESPACE_URL, 'av-' + uid)}.jpg"
    logo = f"{sid}/{uuid.uuid5(uuid.NAMESPACE_URL, 'logo-' + sid)}.jpg"
    banner = f"{sid}/{uuid.uuid5(uuid.NAMESPACE_URL, 'banner-' + sid)}.jpg"
    uploads += [{'path': avatar, 'url': U(st['logo'], 400, 400)}, {'path': logo, 'url': U(st['logo'], 600, 600)}, {'path': banner, 'url': U(st['banner'], 1600, 900)}]
    full = f"{st['first']} {st['last']}"
    sql.append(f"""update public.profiles set first_name={q(st['first'])}, last_name={q(st['last'])}, full_name={q(full)}, country='CI', phone={q(PHONE)}, city='Abidjan',
  has_store=true, planned_store_name={q(st['name'])}, onboarded_at=coalesce(onboarded_at, now()), email_verified_at=coalesce(email_verified_at, now()), avatar_path={q(avatar)} where id={q(uid)};""")
    sql.append(f"""insert into public.stores (id, owner_id, slug, name, description, city, country, category, logo_path, banner_path, status, submitted_at, verified_at)
values ({q(sid)}, {q(uid)}, {q(st['slug'])}, {q(st['name'])}, {q(st['description'])}, 'Abidjan', 'Côte d''Ivoire', {q(st['category'])}, {q(logo)}, {q(banner)}, 'verified', now(), now())
on conflict (id) do update set name=excluded.name, description=excluded.description, logo_path=excluded.logo_path, banner_path=excluded.banner_path, status='verified';""")
    sql.append(f"""insert into public.storefront_settings (store_id, template, accent_color, tagline, contact_phone, hero_paths)
values ({q(sid)}, {q(st['template'])}, {q(st['accent'])}, {q(st['tagline'])}, {q(PHONE)}, '{{}}')
on conflict (store_id) do update set template=excluded.template, accent_color=excluded.accent_color, tagline=excluded.tagline, contact_phone=excluded.contact_phone;""")
    sql.append(f"""insert into public.seller_details (store_id, full_name, phone, whatsapp, seller_type)
values ({q(sid)}, {q(full)}, {q(PHONE)}, {q(PHONE)}, 'individual') on conflict (store_id) do nothing;""")
    for i, (name, price, old, pid, desc, stock, zones) in enumerate(st['products']):
        pid_uuid = str(uuid.uuid5(uuid.NAMESPACE_URL, f"boutiq-product-{st['slug']}-{i}"))
        img = f"{sid}/products/{pid_uuid}/{uuid.uuid5(uuid.NAMESPACE_URL, 'img-' + pid_uuid)}.jpg"
        uploads.append({'path': img, 'url': U(pid, 1000, 1250)})
        sizes = "'{S,M,L,XL}'" if st['category'] == 'mode' and 'Sac' not in name and 'Créoles' not in name and 'Lunettes' not in name and 'Collier' not in name else "'{}'"
        sql.append(f"""insert into public.products (id, store_id, name, description, price, old_price, category, stock, status, sizes, colors, variants, delivery_zones)
values ({q(pid_uuid)}, {q(sid)}, {q(name)}, {q(desc)}, {price}, {old if old else 'null'}, {q(st['category'])}, {stock}, 'published', {sizes}, '{{}}', '[]', {q(json.dumps(zones, ensure_ascii=False))}::jsonb)
on conflict (id) do update set name=excluded.name, description=excluded.description, price=excluded.price, old_price=excluded.old_price, delivery_zones=excluded.delivery_zones;""")
        sql.append(f"""insert into public.product_images (product_id, path, width, height, position) select {q(pid_uuid)}, {q(img)}, 1000, 1250, 0
where not exists (select 1 from public.product_images where product_id={q(pid_uuid)});""")

(OUT / 'uploads.json').write_text(json.dumps(uploads))
(OUT / 'seed.sql').write_text('\n'.join(sql))
print(len(uploads), 'photos,', sum(len(s['products']) for s in STORES), 'produits,', len(STORES), 'boutiques')

# Version compacte : un seul JSON lu par le SQL (seed_data.json).
data = []
for st in STORES:
    uid = IDS[st['email']]
    sid = str(uuid.uuid5(uuid.NAMESPACE_URL, 'boutiq-store-' + st['slug']))
    prods = []
    for i, (name, price, old, pid, desc, stock, zones) in enumerate(st['products']):
        pu = str(uuid.uuid5(uuid.NAMESPACE_URL, f"boutiq-product-{st['slug']}-{i}"))
        acc = any(w in name for w in ('Sac', 'Créoles', 'Lunettes', 'Collier'))
        prods.append({'id': pu, 'n': name, 'd': desc, 'p': price, 'o': old, 's': stock, 'z': 'big' if zones is ABJ_BIG else ('fresh' if zones not in (ABJ,) else 'abj'),
                      'sz': st['category'] == 'mode' and not acc, 'img': str(uuid.uuid5(uuid.NAMESPACE_URL, 'img-' + pu))})
    data.append({'uid': uid, 'sid': sid, 'f': st['first'], 'l': st['last'], 'slug': st['slug'], 'name': st['name'], 'cat': st['category'], 'tpl': st['template'],
                 'acc': st['accent'], 'tag': st['tagline'], 'desc': st['description'],
                 'av': str(uuid.uuid5(uuid.NAMESPACE_URL, 'av-' + uid)), 'logo': str(uuid.uuid5(uuid.NAMESPACE_URL, 'logo-' + sid)),
                 'ban': str(uuid.uuid5(uuid.NAMESPACE_URL, 'banner-' + sid)), 'pr': prods})
(OUT / 'seed_data.json').write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')))
