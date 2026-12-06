/**
 * Enregistrement en ligne de la boutique et des produits du vendeur (Supabase).
 *
 * - Le vendeur est connecté automatiquement (connexion anonyme Supabase) ; son numéro
 *   pourra y être rattaché plus tard sans perdre sa boutique.
 * - Les règles RLS garantissent qu'un vendeur n'écrit que dans SA boutique.
 * - Le produit garde le même identifiant sur l'appareil et en ligne : republier
 *   (double appui, réseau coupé) met à jour la même ligne, sans doublon.
 * - Sans réseau, rien n'est perdu : le produit reste sur l'appareil, marqué « à envoyer ».
 */
import { cleanZones, readZones } from '@/utils/delivery';
import { randomUUID } from 'expo-crypto';

import { syncRemoteCatalog } from '@/api/remoteCatalog';
import { resolveOwnSettings } from '@/api/storefront';
import { removeImages, uploadImage } from '@/lib/media';
import { ensureSession, SESSION_EXPIRED } from '@/lib/session';
import { storeMediaUrl, supabase } from '@/lib/supabase';
import { normalizeTemplateId } from '@/storefront/templates';
import { useSeller } from '@/store/useSeller';
import { freeSlugOnline } from '@/utils/slug';
import type { CategoryId } from '@/types';
import type { Json } from '@/types/database';
import type { LocalImage, ProductStatus, ProductVariant, SellerProduct, SellerStore } from '@/types/seller';

/* ------------------------------------------------------------------ Erreurs */

export class SyncError extends Error {
  constructor(
    message: string,
    readonly kind: 'offline' | 'not_configured' | 'auth' | 'conflict' | 'invalid' | 'forbidden' | 'unknown',
  ) {
    super(message);
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isNetworkError(e: unknown) {
  const msg = String((e as Error)?.message ?? e).toLowerCase();
  return msg.includes('failed to fetch') || msg.includes('network') || msg.includes('fetch failed') || msg.includes('timeout') || msg.includes('load failed');
}

/** Message simple, sans jargon, pour le vendeur. */
export function toSyncError(e: unknown): SyncError {
  if (e instanceof SyncError) return e;
  const err = e as { message?: string; code?: string };
  const msg = err?.message ?? '';
  if (isNetworkError(e)) {
    return new SyncError('Pas de connexion internet. Votre produit est gardé sur votre téléphone : réessayez dès que le réseau revient.', 'offline');
  }
  if (/anonymous sign-ins are disabled|signups not allowed/i.test(msg)) {
    return new SyncError('La connexion en ligne de BoutiQ n’est pas encore activée. Votre produit est gardé sur votre téléphone.', 'auth');
  }
  if (err?.code === '23505' && /slug/i.test(msg)) {
    return new SyncError('L’adresse de votre boutique est déjà utilisée. Changez-la dans « Ma boutique », puis réessayez.', 'conflict');
  }
  if (err?.code === '23514' || err?.code === '22P02') {
    return new SyncError('Une information n’est pas valide (nom, prix ou ancien prix). Vérifiez puis réessayez.', 'invalid');
  }
  // Message écrit pour le vendeur par le serveur (e-mail à vérifier, numéro verrouillé…) : affiché tel quel.
  if (err?.code === 'P0001' && /\s/.test(msg) && msg.length < 200) return new SyncError(msg, 'invalid');
  if (msg === SESSION_EXPIRED) return new SyncError(msg, 'auth');
  if (err?.code === '42501' || /row-level security|permission/i.test(msg)) {
    return new SyncError('Vous ne pouvez modifier que les produits de votre boutique.', 'forbidden');
  }
  return new SyncError('Une erreur est survenue. Réessayez dans un instant.', 'unknown');
}

/** Réessaie automatiquement en cas de coupure réseau (2 nouvelles tentatives). */
async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  let last: unknown;
  for (let i = 0; i < 3; i++) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      if (!isNetworkError(e)) throw e;
      await new Promise((r) => setTimeout(r, 600 * (i + 1) ** 2));
    }
  }
  throw last;
}

/** Les réponses Supabase { data, error } deviennent des exceptions. */
function ok<T>(res: { data: T; error: unknown }): T {
  if (res.error) throw res.error;
  return res.data;
}

function client() {
  if (!supabase) throw new SyncError('L’enregistrement en ligne n’est pas configuré sur cette version de l’app.', 'not_configured');
  return supabase;
}

/* --------------------------------------------------------------- Connexion */

/** Session du vendeur (connexion anonyme si besoin). */
export { ensureSession };

/* ---------------------------------------------------------------- Boutique */

const seller = () => useSeller.getState();

/** Crée la boutique dans Supabase au premier enregistrement (une seule fois). */
export async function ensureRemoteStore(): Promise<string> {
  const { store } = seller();
  if (!store) throw new SyncError('Créez d’abord votre boutique.', 'invalid');
  if (store.remoteId) return store.remoteId;

  const sb = client();
  const user = await ensureSession();
  const existing = ok(await sb.from('stores').select('id').eq('owner_id', user.id).maybeSingle());
  let storeId = existing?.id;
  let slug = store.slug;
  for (let attempt = 0; !storeId && attempt < 2; attempt++) {
    const res = await sb
      .from('stores')
      .insert({
        slug,
        name: store.name.trim(),
        description: store.description.slice(0, 280),
        city: store.city,
        country: store.country,
        category: store.categoryId,
        ...(store.paymentMethods?.length ? { payment_methods: store.paymentMethods } : {}),
      })
      .select('id')
      .single();
    // Adresse prise entre-temps par une autre boutique : une variante libre, tant que rien n'est en ligne.
    const err = res.error as { code?: string; message?: string } | null;
    if (err?.code === '23505' && /slug/i.test(err.message ?? '') && attempt === 0) {
      const free = await freeSlugOnline(slug);
      if (!free) throw err;
      slug = free;
      seller().updateStore({ slug });
      continue;
    }
    storeId = ok(res)!.id;
  }
  if (!storeId) throw new SyncError('Création de la boutique impossible. Réessayez.', 'unknown');
  seller().updateStore({ remoteId: storeId });
  // Réglages de vitrine, collections, logo, bannière : en complément, sans bloquer la publication.
  await syncStoreExtras(storeId).catch(() => {});
  return storeId;
}

/** Modes de paiement acceptés : enregistrés tout de suite (la commande est vérifiée par le serveur). */
export async function savePaymentMethods(methods: NonNullable<SellerStore['paymentMethods']>) {
  if (!methods.length) throw new SyncError('Gardez au moins un mode de paiement.', 'invalid');
  seller().updateStore({ paymentMethods: methods });
  const { store } = seller();
  if (!store?.remoteId) return; // envoyé avec la boutique à la première publication
  ok(await client().from('stores').update({ payment_methods: methods }).eq('id', store.remoteId));
  syncRemoteCatalog();
}

/** Nom, description, ville et catégorie : envoyés en ligne après une modification dans « Ma boutique ». */
export async function syncStoreInfo() {
  const { store } = seller();
  if (!store?.remoteId) return; // pas encore en ligne : tout partira à la première publication
  ok(
    await client()
      .from('stores')
      .update({
        name: store.name.trim(),
        description: store.description.slice(0, 280),
        city: store.city,
        country: store.country,
        category: store.categoryId,
      })
      .eq('id', store.remoteId),
  );
  syncRemoteCatalog();
}

/**
 * Envoie en ligne les modifications de la boutique (infos, vitrine, collections, photos).
 * Sans réseau, elles sont marquées « à renvoyer » et repartent toutes seules (retryPendingStoreSync).
 * Lève une SyncError au message clair ; « offline » signifie que la modification est gardée.
 */
export async function pushStoreChanges(): Promise<void> {
  const { store } = seller();
  if (!store || !supabase) return;
  try {
    if (!store.remoteId) {
      await withRetry(() => ensureRemoteStore());
    } else {
      await withRetry(() => syncStoreInfo());
      await withRetry(() => syncStoreExtras(store.remoteId!));
    }
    seller().updateStore({ pendingSync: false });
  } catch (e) {
    const err = toSyncError(e);
    if (err.kind === 'offline') seller().updateStore({ pendingSync: true });
    throw err;
  }
}

let retrying = false;
/** Au démarrage et au retour dans l'app : renvoie ce qui n'a pas pu partir (boutique pas encore en ligne, modifications). */
export async function retryPendingStoreSync() {
  const { store } = seller();
  if (retrying || !store || !supabase || (store.remoteId && !store.pendingSync)) return;
  const { data } = await supabase.auth.getSession();
  if (!data.session || data.session.user.is_anonymous) return;
  retrying = true;
  try {
    await pushStoreChanges();
  } catch {
    // Toujours hors ligne : nouvel essai à la prochaine ouverture.
  } finally {
    retrying = false;
  }
}

async function uploadIfLocal(img: LocalImage | undefined, folder: string, maxSide: number) {
  if (!img || img.remotePath) return img;
  try {
    return await uploadImage(img, folder, maxSide);
  } catch {
    return img; // photo plus disponible sur l'appareil (ex. navigateur rechargé)
  }
}

/** Collections, réglages de vitrine, logo et bannières de la boutique. */
export async function syncStoreExtras(storeId: string) {
  const sb = client();
  const { store, details } = seller();
  if (!store) return;

  // Collections : identifiant en ligne pour chaque collection locale.
  const collections = await syncCollections(storeId, store);

  // Logo, bannière et diaporama.
  const logo = await uploadIfLocal(store.logo, storeId, 600);
  const slides = await Promise.all((store.banners?.length ? store.banners : store.banner ? [store.banner] : []).map((b) => uploadIfLocal(b, storeId, 1800)));
  const banner = slides[0];
  seller().updateStore({ collections, logo, banner, banners: store.banners?.length ? (slides as LocalImage[]) : store.banners });
  const patch: { logo_path?: string; banner_path?: string } = {};
  if (logo?.remotePath) patch.logo_path = logo.remotePath;
  if (banner?.remotePath) patch.banner_path = banner.remotePath;
  if (Object.keys(patch).length) ok(await sb.from('stores').update(patch).eq('id', storeId));

  // Mêmes réglages que la vitrine affichée sur l'appareil (modèle conseillé si rien n'est choisi),
  // y compris le numéro du bouton « Contacter » (WhatsApp du vendeur).
  const sf = resolveOwnSettings(store, details);
  ok(
    await sb.from('storefront_settings').upsert({
      store_id: storeId,
      template: sf.template,
      accent_color: sf.accentColor,
      tagline: sf.tagline?.slice(0, 60) || null,
      promo_message: sf.promoMessage?.slice(0, 80) || null,
      contact_phone: sf.contactPhone || null,
      hero_paths: slides.slice(1).map((s) => s?.remotePath).filter((p): p is string => !!p),
    }),
  );

  // Produits mis en avant, dans l'ordre choisi (seuls ceux déjà en ligne).
  const featured = sf.featuredProductIds.filter((pid) => UUID.test(pid) && seller().products.some((p) => p.id === pid && p.sync?.state === 'synced'));
  ok(await sb.from('products').update({ featured_position: null }).eq('store_id', storeId).not('featured_position', 'is', null));
  for (const [position, pid] of featured.entries()) {
    ok(await sb.from('products').update({ featured_position: position }).eq('id', pid).eq('store_id', storeId));
  }

  // Informations privées du vendeur (jamais affichées) : utiles à la vérification.
  // Verrouillées en ligne une fois la boutique vérifiée (numéros de retrait) : plus envoyées ensuite.
  if (details && details.fullName.trim().length >= 3 && details.phone && store.status !== 'verified') {
    await sb.from('seller_details').upsert({
      store_id: storeId,
      full_name: details.fullName.trim(),
      phone: details.phone,
      whatsapp: details.whatsapp || null,
      seller_type: details.sellerType,
      business_name: details.businessName || null,
    });
  }
}

/** Collections : ajout, renommage, ordre et suppression reproduits en ligne. */
async function syncCollections(storeId: string, store: SellerStore) {
  const sb = client();
  const remote = ok(await sb.from('store_collections').select('id, name, position').eq('store_id', storeId)) ?? [];
  const keep = new Set(store.collections.map((c) => c.remoteId).filter(Boolean));
  // Supprimées sur le téléphone : supprimées en ligne (les produits restent, sans collection).
  const removed = remote.filter((r) => !keep.has(r.id)).map((r) => r.id);
  if (removed.length) ok(await sb.from('store_collections').delete().in('id', removed));
  const result = [];
  for (const [position, c] of store.collections.entries()) {
    const name = c.name.slice(0, 24);
    const current = c.remoteId ? remote.find((r) => r.id === c.remoteId) : undefined;
    if (current) {
      if (current.name !== name || current.position !== position) {
        ok(await sb.from('store_collections').update({ name, position }).eq('id', current.id));
      }
      result.push(c);
      continue;
    }
    const row = ok(await sb.from('store_collections').upsert({ store_id: storeId, name, position }, { onConflict: 'store_id,name' }).select('id').single());
    result.push({ ...c, remoteId: row!.id });
  }
  return result;
}

/* ---------------------------------------------------------------- Produits */

function productRow(p: SellerProduct, storeId: string, collectionRemoteId: string | undefined) {
  const variants = (p.variants ?? []).filter((v) => v.label.trim());
  return {
    id: p.id,
    store_id: storeId,
    name: p.name.trim(),
    description: p.description.trim().slice(0, 600),
    price: p.price,
    old_price: p.oldPrice && p.oldPrice > p.price ? p.oldPrice : null,
    category: p.categoryId,
    subcategory: p.subcategoryId ?? null,
    stock: variants.length ? variants.reduce((n, v) => n + v.stock, 0) : p.stock,
    status: p.status,
    collection_id: collectionRemoteId ?? null,
    sizes: p.sizes ?? [],
    colors: p.colors ?? [],
    variants: variants as unknown as Json,
    delivery_note: p.deliveryNote?.trim().slice(0, 160) || null,
    delivery_zones: cleanZones(p.deliveryZones) as unknown as Json,
    // Stock relu la dernière fois : le serveur n'applique que l'écart (les ventes ne sont jamais effacées).
    stock_base: p.serverStock ? p.serverStock.stock : null,
    variants_base: p.serverStock ? (p.serverStock.variants as unknown as Json) : null,
  };
}

/** Stock en ligne d'un produit, gardé pour le prochain envoi. */
function readServerStock(r: { stock: number; variants: unknown }): NonNullable<SellerProduct['serverStock']> {
  const variants = (Array.isArray(r.variants) ? r.variants : []) as { label?: string; stock?: number }[];
  return { stock: r.stock, variants: variants.filter((v) => v.label).map((v) => ({ label: String(v.label), stock: Number(v.stock ?? 0) })) };
}

/**
 * Envoie un produit (création ou modification) : photos compressées puis fiche.
 * Renvoie l'identifiant (il peut changer une seule fois pour les anciens produits locaux).
 */
export async function syncProduct(productId: string): Promise<string> {
  const s = seller();
  let product = s.products.find((p) => p.id === productId);
  if (!product) throw new SyncError('Produit introuvable.', 'invalid');

  // Anciens produits créés avant l'enregistrement en ligne : identifiant UUID.
  if (!UUID.test(product.id)) {
    const newId = randomUUID();
    s.renameProduct(product.id, newId);
    product = { ...product, id: newId };
  }
  const id = product.id;
  s.patchProduct(id, { sync: { state: 'pending' } });

  try {
    const sb = client();
    const storeId = await withRetry(() => ensureRemoteStore());

    // 1. Photos : seules les nouvelles sont envoyées (compressées).
    const photos: LocalImage[] = [];
    for (const ph of product.photos) {
      photos.push(ph.remotePath ? ph : await withRetry(() => uploadImage(ph, `${storeId}/products/${id}`)));
      // Mémorisé tout de suite : une nouvelle tentative ne renverra pas les mêmes photos.
      seller().patchProduct(id, { photos: [...photos, ...product.photos.slice(photos.length)] });
    }

    // 2. Fiche produit (upsert sur l'identifiant : pas de doublon).
    const store = seller().store;
    const collection = store?.collections.find((c) => c.id === product.collectionId);
    const saved = await withRetry(async () =>
      ok(await sb.from('products').upsert(productRow({ ...product, photos }, storeId, collection?.remoteId), { onConflict: 'id' }).select('stock, variants').single()),
    );
    // Le stock réel (ventes comprises) revient du serveur : il remplace celui du téléphone.
    if (saved) {
      const serverStock = readServerStock(saved);
      const variants = (product.variants ?? []).map((v) => ({ ...v, stock: serverStock.variants.find((x) => x.label === v.label)?.stock ?? v.stock }));
      seller().patchProduct(id, { stock: saved.stock, variants: product.variants ? variants : undefined, serverStock });
    }

    // 3. Photos du produit, dans l'ordre choisi.
    // Remplacées en une seule transaction : une coupure ne laisse jamais le produit sans photo.
    const before = (ok(await sb.from('product_images').select('path').eq('product_id', id)) ?? []).map((r) => r.path);
    const images = photos.slice(0, 6).map((ph) => ({ path: ph.remotePath!, width: Math.round(ph.width), height: Math.round(ph.height) }));
    await withRetry(async () => ok(await sb.rpc('set_product_images', { p_product_id: id, p_images: images })));
    const kept = new Set(photos.map((ph) => ph.remotePath));
    await removeImages(before.filter((path) => !kept.has(path))).catch(() => {});

    seller().patchProduct(id, { photos, sync: { state: 'synced', syncedAt: new Date().toISOString() } });
    syncRemoteCatalog();
    return id;
  } catch (e) {
    const err = toSyncError(e);
    seller().patchProduct(id, { sync: { state: 'error', error: err.message } });
    throw err;
  }
}

/** Masquer / remettre en vente / repasser en brouillon. */
export async function setProductStatus(productId: string, status: ProductStatus) {
  seller().patchProduct(productId, { status });
  return syncProduct(productId);
}

/** Supprime le produit de l'appareil et de Supabase (fiche + photos). */
export async function deleteProductEverywhere(productId: string) {
  const product = seller().products.find((p) => p.id === productId);
  if (!product) return;
  const wasOnline = !!product.sync?.syncedAt || product.photos.some((p) => p.remotePath);
  if (wasOnline && supabase && UUID.test(productId)) {
    try {
      const sb = client();
      await ensureSession();
      ok(await sb.from('products').delete().eq('id', productId));
      await removeImages(product.photos.map((p) => p.remotePath).filter((p): p is string => !!p)).catch(() => {});
    } catch (e) {
      throw toSyncError(e);
    }
  }
  seller().deleteProduct(productId);
  syncRemoteCatalog();
}

/* -------------------------------------------- Relecture depuis Supabase */

type ServerProduct = {
  id: string;
  name: string;
  description: string;
  price: number;
  old_price: number | null;
  category: string;
  subcategory: string | null;
  stock: number;
  status: ProductStatus;
  collection_id: string | null;
  sizes: string[];
  colors: string[];
  variants: Json;
  delivery_note: string | null;
  delivery_zones: Json;
  created_at: string;
  product_images: { path: string; width: number; height: number; position: number }[];
};

/**
 * Relit la boutique et TOUS les produits du vendeur (brouillons et masqués compris)
 * depuis Supabase. Sans session existante, ne fait rien (pas de connexion forcée).
 */
export async function pullSellerData(): Promise<number> {
  if (!supabase) return 0;
  const { data } = await supabase.auth.getSession();
  const user = data.session?.user;
  if (!user) return 0;
  const sb = supabase;

  const remoteStore = ok(await sb.from('stores').select('*').eq('owner_id', user.id).maybeSingle());
  if (!remoteStore) return 0;
  const [collectionsRes, settingsRes, productsRes] = await Promise.all([
    sb.from('store_collections').select('id, name, position').eq('store_id', remoteStore.id).order('position'),
    sb.from('storefront_settings').select('*').eq('store_id', remoteStore.id).maybeSingle(),
    sb
      .from('products')
      .select('*, product_images(path, width, height, position)')
      .eq('store_id', remoteStore.id)
      .order('created_at', { ascending: false }),
  ]);
  const remoteCollections = ok(collectionsRes) ?? [];
  const settings = ok(settingsRes);
  const rows = ok(productsRes) as unknown as ServerProduct[];

  const local = seller().store;
  const collections =
    local?.collections.length || !remoteCollections.length
      ? (local?.collections ?? []).map((c) => ({ ...c, remoteId: c.remoteId ?? remoteCollections.find((r) => r.name === c.name)?.id }))
      : remoteCollections.map((r) => ({ id: r.id, name: r.name, remoteId: r.id }));
  const toImage = (path: string | null, width = 1200, height = 1200): LocalImage | undefined =>
    path ? { uri: storeMediaUrl(path) ?? '', width, height, remotePath: path } : undefined;

  const store: SellerStore = local
    ? { ...local, remoteId: remoteStore.id, collections, paymentMethods: remoteStore.payment_methods }
    : {
        id: remoteStore.id,
        remoteId: remoteStore.id,
        slug: remoteStore.slug,
        name: remoteStore.name,
        description: remoteStore.description,
        city: remoteStore.city,
        country: remoteStore.country,
        paymentMethods: remoteStore.payment_methods,
        categoryId: remoteStore.category as CategoryId,
        logo: toImage(remoteStore.logo_path, 600, 600),
        banner: toImage(remoteStore.banner_path, 1800, 900),
        collections,
        storefront: settings
          ? {
              template: normalizeTemplateId(settings.template),
              accentColor: settings.accent_color,
              tagline: settings.tagline ?? undefined,
              promoMessage: settings.promo_message ?? undefined,
            }
          : undefined,
        status: remoteStore.status,
        rejectionReason: remoteStore.rejection_reason ?? undefined,
        createdAt: remoteStore.created_at,
      };
  // Statut de vérification décidé en ligne (équipe BoutiQ).
  if (local)
    useSeller.setState((st) =>
      st.store
        ? {
            store: {
              ...st.store,
              remoteId: remoteStore.id,
              collections,
              status: remoteStore.status,
              rejectionReason: remoteStore.rejection_reason ?? undefined,
            },
          }
        : st,
    );

  const products: SellerProduct[] = rows.map((r) => ({
    id: r.id,
    storeId: store.id,
    name: r.name,
    description: r.description,
    price: r.price,
    oldPrice: r.old_price ?? undefined,
    categoryId: r.category as CategoryId,
    subcategoryId: r.subcategory ?? undefined,
    collectionId: collections.find((c) => c.remoteId === r.collection_id)?.id,
    photos: [...r.product_images].sort((a, b) => a.position - b.position).map((img) => toImage(img.path, img.width, img.height)!),
    stock: r.stock,
    status: r.status,
    sizes: r.sizes,
    colors: r.colors,
    variants: (Array.isArray(r.variants) ? r.variants : []) as unknown as ProductVariant[],
    serverStock: readServerStock(r),
    deliveryNote: r.delivery_note ?? undefined,
    deliveryZones: readZones(r.delivery_zones),
    sync: { state: 'synced', syncedAt: new Date().toISOString() },
    createdAt: r.created_at,
  }));
  seller().hydrateFromServer(local ? null : store, products);
  return products.length;
}

/* ------------------------------------------------------------ Vérification */

const REVIEW_ERRORS: Record<string, string> = {
  'Logo manquant': 'Ajoutez le logo de votre boutique (Personnaliser ma boutique).',
  'Informations vendeur incomplètes': 'Ajoutez votre nom, votre téléphone et la photo de votre pièce d’identité.',
  'Aucun produit publié': 'Publiez au moins un produit avant de demander la vérification.',
};

/**
 * Envoie la demande de vérification : boutique et logo en ligne, pièce d'identité
 * dans le dossier privé « seller-documents », puis submit_store_for_review().
 * La décision (vérifiée / refusée) est prise par l'équipe BoutiQ.
 */
export async function submitForReviewOnline() {
  const sb = client();
  try {
    const storeId = await ensureRemoteStore();
    await syncStoreExtras(storeId);
    // Produits publiés pas encore envoyés.
    for (const p of seller().products.filter((x) => x.status === 'published' && x.sync?.state !== 'synced')) {
      await syncProduct(p.id).catch(() => {});
    }
    const details = seller().details;
    const doc = details?.idDocument;
    if (doc && !doc.remotePath) {
      const uploaded = await withRetry(() => uploadImage(doc, storeId, 1600, 'seller-documents'));
      seller().updateDetails({ idDocument: uploaded });
      ok(await sb.from('seller_details').update({ id_document_path: uploaded.remotePath }).eq('store_id', storeId));
    }
    const status = ok(await sb.rpc('submit_store_for_review', { p_store_id: storeId })) ?? 'pending_review';
    if (status === 'suspended') {
      useSeller.setState((st) => (st.store ? { store: { ...st.store, status } } : st));
      throw new SyncError('Votre boutique est suspendue : elle ne peut pas être renvoyée en vérification. Contactez le support BoutiQ.', 'forbidden');
    }
    if (status === 'verified') {
      useSeller.setState((st) => (st.store ? { store: { ...st.store, status } } : st));
      return status;
    }
    useSeller.setState((st) =>
      st.store ? { store: { ...st.store, status, submittedAt: new Date().toISOString(), rejectionReason: undefined } } : st,
    );
    return status;
  } catch (e) {
    const msg = (e as { message?: string })?.message ?? '';
    if (REVIEW_ERRORS[msg]) throw new SyncError(REVIEW_ERRORS[msg], 'invalid');
    throw toSyncError(e);
  }
}

/* ------------------------------------------------------- Tableau de bord */

export interface DashboardStats {
  revenue: number;
  orders: number;
  views: number;
  followers: number;
  published: number;
}

/** Chiffres des 30 derniers jours (Supabase), ou null si la boutique n'est pas encore en ligne. */
export async function fetchDashboardStats(): Promise<DashboardStats | null> {
  const storeId = seller().store?.remoteId;
  if (!supabase || !storeId) return null;
  const { data, error } = await supabase.rpc('store_dashboard_stats', { p_store_id: storeId });
  if (error || !data?.[0]) return null;
  const r = data[0];
  return { revenue: Number(r.revenue), orders: Number(r.orders_count), views: Number(r.views_30d), followers: Number(r.followers), published: Number(r.published_products) };
}

/** Visite d'une vitrine réelle (statistique « vues » du vendeur). */
export async function recordRemoteView(storeId: string) {
  if (!supabase) return;
  const { data } = await supabase.auth.getSession();
  await supabase.from('store_views').insert({ store_id: storeId, viewer_id: data.session?.user.id ?? null });
}

/** Supprime la boutique en ligne (produits, collections, commandes liées) puis sur l'appareil. */
export async function deleteStoreEverywhere() {
  const { store, products } = seller();
  if (store?.remoteId && supabase) {
    try {
      await ensureSession();
      const paths = [
        ...products.flatMap((p) => p.photos.map((ph) => ph.remotePath)),
        store.logo?.remotePath,
        ...(store.banners ?? [store.banner]).map((b) => b?.remotePath),
      ].filter((x): x is string => !!x);
      ok(await supabase.from('stores').delete().eq('id', store.remoteId));
      await removeImages(paths).catch(() => {});
    } catch (e) {
      throw toSyncError(e);
    }
  }
  useSeller.setState({ store: null, details: null, products: [], storeViews: 0, space: 'buyer', productDraft: null });
  syncRemoteCatalog();
}
