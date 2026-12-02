import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { remoteStore, remoteStores, useRemoteCatalog } from '@/api/remoteCatalog';
import { currentUser, ensureSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { deviceStorage } from '@/store/persist';

/**
 * Signalements et blocage (règle 1.2 de l'App Store : contenus publiés par les utilisateurs).
 *
 * - Signaler : une boutique, un produit ou une conversation. Le signalement part dans la table
 *   Supabase « reports » ; les modérateurs sont prévenus et le traitent dans l'écran Modération.
 * - Bloquer : une boutique (son propriétaire) ou l'autre personne d'une conversation. La base
 *   empêche ensuite toute écriture entre les deux et retire la conversation de la boîte ;
 *   l'app cache la boutique bloquée de l'accueil et de la recherche. Déblocage dans Paramètres.
 *   Les boutiques d'exemple (catalogue de démonstration) sont bloquées sur l'appareil seulement.
 */

export type ReportReason = 'counterfeit' | 'scam' | 'offensive' | 'harassment' | 'other';
export type ReportTarget = 'store' | 'product' | 'conversation' | 'message';

export const REPORT_REASONS: { id: ReportReason; label: string; detail: string }[] = [
  { id: 'counterfeit', label: 'Contrefaçon ou produit interdit', detail: 'Faux produit de marque, médicament, arme, produit illégal…' },
  { id: 'scam', label: 'Arnaque', detail: 'Paiement demandé hors de BoutiQ, produit jamais livré, faux vendeur…' },
  { id: 'offensive', label: 'Contenu choquant', detail: 'Image ou texte violent, haineux, sexuel ou insultant.' },
  { id: 'harassment', label: 'Harcèlement', detail: 'Messages insistants, menaces, insultes.' },
  { id: 'other', label: 'Autre', detail: 'Expliquez le problème dans le commentaire.' },
];

export const reasonLabel = (id: string) => REPORT_REASONS.find((r) => r.id === id)?.label ?? 'Autre';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function friendly(error: { code?: string; message?: string }): Error {
  const text = error.message ?? '';
  // Messages déjà rédigés en français par la base.
  if (/Trop de signalements|propre boutique|propre message|Message introuvable|Conversation introuvable|Boutique introuvable/.test(text)) return new Error(text);
  if (error.code === 'PGRST202' || error.code === '42P01') return new Error('Cette fonction n’est pas encore activée.');
  return new Error('Envoi impossible pour le moment. Vérifiez votre connexion et réessayez.');
}

export interface ReportInput {
  target: ReportTarget;
  reason: ReportReason;
  comment?: string;
  /** Identifiant Supabase de la boutique (si c'est une vraie boutique). */
  storeId?: string;
  /** Identifiant du produit (Supabase, ou identifiant d'un produit d'exemple). */
  productId?: string;
  conversationId?: string;
  /** Un message précis de la conversation (appui long sur la bulle). */
  messageId?: string;
  /** Adresse de la boutique ou identifiant affiché, et nom lisible pour la modération. */
  ref?: string;
  label?: string;
}

/** Envoie un signalement à l'équipe BoutiQ. */
export async function submitReport(input: ReportInput): Promise<void> {
  if (!supabase) throw new Error('Signalement indisponible : l’application n’est pas reliée à BoutiQ.');
  await ensureSession();
  const realProduct = input.productId && UUID.test(input.productId) ? input.productId : null;
  const { error } = await supabase.from('reports').insert({
    target_type: input.target,
    reason: input.reason,
    comment: input.comment?.trim() || null,
    store_id: input.storeId && UUID.test(input.storeId) ? input.storeId : null,
    product_id: realProduct,
    conversation_id: input.conversationId ?? null,
    message_id: input.messageId ?? null,
    target_ref: (realProduct ? null : (input.productId ?? input.ref)) ?? null,
    target_label: input.label?.slice(0, 140) ?? null,
  });
  if (error) throw friendly(error);
}

/* ------------------------------------------------------------------ Blocage */

export interface BlockedEntry {
  /** Clé de l'entrée : identifiant du compte bloqué, ou « demo:<adresse> » pour une boutique d'exemple. */
  key: string;
  label: string;
  /** Boutique cachée (identifiant Supabase) ; absent pour un client bloqué depuis une conversation. */
  storeId?: string;
  /** Adresse de la boutique d'exemple bloquée sur l'appareil. */
  slug?: string;
  kind: 'store' | 'person';
  createdAt: string;
}

interface BlocksState {
  /** Blocages enregistrés en ligne (relus à chaque ouverture de l'app). */
  remote: BlockedEntry[];
  /** Boutiques d'exemple bloquées sur cet appareil. */
  local: BlockedEntry[];
  refresh: () => Promise<void>;
}

export const useBlocks = create<BlocksState>()(
  persist(
    (set) => ({
      remote: [],
      local: [],
      refresh: async () => {
        if (!supabase || !(await currentUser())) {
          set({ remote: [] });
          return;
        }
        const { data, error } = await supabase.from('user_blocks').select('blocked_id, store_id, label, created_at').order('created_at', { ascending: false });
        if (error) return;
        set({
          remote: (data ?? []).map((b) => ({
            key: b.blocked_id,
            label: b.label || 'Compte bloqué',
            storeId: b.store_id ?? undefined,
            kind: b.store_id ? 'store' : 'person',
            createdAt: b.created_at,
          })),
        });
        touchCatalog();
      },
    }),
    // Seules les boutiques d'exemple sont gardées sur l'appareil ; le reste vient de Supabase.
    { name: 'boutiq-blocks', storage: deviceStorage, partialize: (s) => ({ local: s.local }) as Partial<BlocksState> },
  ),
);

/** Les listes (accueil, recherche, boutiques) se recalculent quand le catalogue change. */
function touchCatalog() {
  useRemoteCatalog.setState({ syncedAt: new Date().toISOString() });
}

/** Boutique cachée de l'accueil et de la recherche ? (`id` = adresse de la boutique dans l'app) */
export function isStoreBlocked(id: string | undefined): boolean {
  if (!id) return false;
  const { remote, local } = useBlocks.getState();
  if (local.some((b) => b.slug === id)) return true;
  if (!remote.length) return false;
  const remoteId = remoteStore(id)?.remoteId;
  return !!remoteId && remote.some((b) => b.storeId === remoteId);
}

/** Bloque une boutique. `remoteId` absent : boutique d'exemple, bloquée sur l'appareil. */
export async function blockStore(store: { id: string; name: string; remoteId?: string }) {
  if (store.remoteId && supabase) {
    await ensureSession();
    const { error } = await supabase.rpc('block_store', { p_store_id: store.remoteId });
    if (error) throw friendly(error);
    await useBlocks.getState().refresh();
  } else {
    useBlocks.setState((s) => ({
      local: [
        { key: `demo:${store.id}`, slug: store.id, label: store.name, kind: 'store', createdAt: new Date().toISOString() },
        ...s.local.filter((b) => b.slug !== store.id),
      ],
    }));
  }
  touchCatalog();
}

/** Bloque l'autre personne d'une conversation (la boutique pour un client, le client pour un vendeur). */
export async function blockConversation(conversationId: string) {
  if (!supabase) throw new Error('Blocage indisponible.');
  const { error } = await supabase.rpc('block_conversation', { p_conversation_id: conversationId });
  if (error) throw friendly(error);
  await useBlocks.getState().refresh();
}

export async function unblock(entry: BlockedEntry) {
  if (entry.key.startsWith('demo:')) {
    useBlocks.setState((s) => ({ local: s.local.filter((b) => b.key !== entry.key) }));
  } else {
    if (!supabase) throw new Error('Déblocage indisponible.');
    const { error } = await supabase.from('user_blocks').delete().eq('blocked_id', entry.key);
    if (error) throw new Error('Déblocage impossible pour le moment. Vérifiez votre connexion.');
    await useBlocks.getState().refresh();
  }
  touchCatalog();
}

/** Boutique d'un vendeur bloqué : adresse dans l'app (pour l'ouvrir depuis Paramètres). */
export function blockedStoreSlug(entry: BlockedEntry): string | undefined {
  if (entry.slug) return entry.slug;
  return entry.storeId ? remoteStores().find((s) => s.remoteId === entry.storeId)?.id : undefined;
}
