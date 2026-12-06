/**
 * Pont entre la boutique créée sur l'appareil et le catalogue public.
 * Production : ces données viendront des tables Supabase `stores` / `products`.
 */
import { Platform } from 'react-native';

import { remoteStore } from '@/api/remoteCatalog';
import { storeMediaUrl } from '@/lib/supabase';
import { useSeller } from '@/store/useSeller';
import type { Product, Store } from '@/types';
import type { LocalImage, SellerProduct, SellerStore } from '@/types/seller';
import { storeDeliverySummary } from '@/utils/delivery';

export const DELIVERY_DEFAULT = 'À convenir avec le vendeur';

function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words[1][0] : name.slice(0, 2)).toUpperCase() || 'MM';
}

/**
 * Adresse à afficher pour une photo du vendeur. Dans un navigateur, la photo choisie
 * disparaît au rechargement de la page : on montre alors sa copie en ligne.
 */
export function displayUri(img?: LocalImage): string | undefined {
  if (!img) return undefined;
  return Platform.OS === 'web' && img.remotePath ? (storeMediaUrl(img.remotePath) ?? img.uri) : img.uri;
}

export function toPublicStore(s: SellerStore): Store {
  const own = useSeller.getState();
  const products = own.store?.id === s.id ? own.products.filter((p) => p.status === 'published') : [];
  return {
    id: s.slug,
    slug: s.slug,
    remoteId: s.remoteId,
    name: s.name,
    city: s.city,
    country: s.country,
    description: s.description || 'Nouvelle boutique sur BoutiQ.',
    logoInitials: initials(s.name),
    logoColor: '#B87A3D',
    logoUri: displayUri(s.logo),
    bannerUri: displayUri(s.banner),
    rating: 0,
    reviewsCount: 0,
    // Abonnés réels (Supabase) une fois la boutique en ligne.
    followers: remoteStore(s.slug)?.followers ?? 0,
    verified: s.status === 'verified',
    salesEnabled: s.status === 'verified',
    delivery: products.length ? storeDeliverySummary(products.map((p) => p.deliveryZones)) : DELIVERY_DEFAULT,
    collections: s.collections.map((c) => c.name),
    paymentMethods: s.paymentMethods,
  };
}

export function toPublicProduct(p: SellerProduct, store: SellerStore, rank: number): Product {
  const cover = p.photos[0];
  const aspect = cover ? Math.min(Math.max(cover.height / cover.width, 0.75), 1.45) : 1;
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    price: p.price,
    oldPrice: p.oldPrice,
    categoryId: p.categoryId,
    subcategoryId: p.subcategoryId,
    storeId: store.slug,
    collection: store.collections.find((c) => c.id === p.collectionId)?.name,
    photoId: '',
    imageUri: displayUri(cover),
    imageUris: p.photos.map((img) => displayUri(img)).filter((u): u is string => !!u),
    aspect,
    rating: 0,
    reviewsCount: 0,
    createdRank: -1000 + rank,
    salesEnabled: store.status === 'verified',
    stock: p.variants?.length ? p.variants.reduce((n, v) => n + v.stock, 0) : p.stock,
    sizes: p.sizes?.length ? p.sizes : undefined,
    colors: p.colors?.length ? p.colors : undefined,
    variants: p.variants?.length ? p.variants : undefined,
    deliveryNote: p.deliveryNote || undefined,
    deliveryZones: p.deliveryZones?.length ? p.deliveryZones : undefined,
  };
}

export function getSellerPublicStore(id: string): Store | undefined {
  const { store } = useSeller.getState();
  return store && (store.slug === id || store.id === id) ? toPublicStore(store) : undefined;
}

/** Produits publiés de la boutique locale, au format catalogue. */
export function getSellerPublicProducts(): Product[] {
  const { store, products } = useSeller.getState();
  if (!store) return [];
  return products
    .filter((p) => p.status === 'published' && p.photos.length > 0)
    .map((p, i) => toPublicProduct(p, store, i));
}

export function isSellerStoreVerified(): boolean {
  return useSeller.getState().store?.status === 'verified';
}
