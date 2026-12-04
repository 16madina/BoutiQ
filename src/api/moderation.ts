import { syncRemoteCatalog } from '@/api/remoteCatalog';
import { ensureSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import type { Database } from '@/types/database';

/**
 * Modération des boutiques (réservée aux comptes listés dans private.admins).
 * Toutes les vérifications de droit se font côté serveur : ces fonctions échouent
 * pour un compte qui n'est pas modérateur.
 */

export type ReviewStatus = 'pending_review' | 'verified' | 'rejected' | 'suspended';
type Row = Database['public']['Functions']['admin_list_stores']['Returns'][number];

export interface ReviewStore {
  id: string;
  slug: string;
  name: string;
  description: string;
  city: string;
  country: string;
  category: string;
  status: Row['status'];
  submittedAt?: string;
  rejectionReason?: string;
  sellerName?: string;
  phone?: string;
  whatsapp?: string;
  sellerType?: 'individual' | 'business';
  businessName?: string;
  idDocumentPath?: string;
  productCount: number;
}

const ok = <T>(res: { data: T; error: unknown }): T => {
  if (res.error) {
    const { code, message } = res.error as { code?: string; message?: string };
    // PGRST202 : fonction absente (migration de modération pas encore appliquée).
    if (code === 'PGRST202') throw new Error('La modération n’est pas encore activée sur la base de données.');
    if (code === '42501') throw new Error('Ce compte n’est pas autorisé à modérer les boutiques.');
    throw new Error(message || 'Action impossible. Vérifiez votre connexion.');
  }
  return res.data;
};

/** Le compte connecté peut-il modérer ? (faux hors ligne ou si la migration n'est pas appliquée) */
export async function fetchIsAdmin(): Promise<boolean> {
  if (!supabase) return false;
  try {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return false;
    const res = await supabase.rpc('is_admin');
    return res.error ? false : !!res.data;
  } catch {
    return false;
  }
}

export async function fetchStoresToReview(status: ReviewStatus): Promise<ReviewStore[]> {
  if (!supabase) return [];
  await ensureSession();
  const rows = ok(await supabase.rpc('admin_list_stores', { p_status: status })) ?? [];
  return rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    description: r.description,
    city: r.city,
    country: r.country,
    category: r.category,
    status: r.status,
    submittedAt: r.submitted_at ?? undefined,
    rejectionReason: r.rejection_reason ?? undefined,
    sellerName: r.full_name ?? undefined,
    phone: r.phone ?? undefined,
    whatsapp: r.whatsapp ?? undefined,
    sellerType: r.seller_type ?? undefined,
    businessName: r.business_name ?? undefined,
    idDocumentPath: r.id_document_path ?? undefined,
    productCount: Number(r.product_count ?? 0),
  }));
}

/**
 * Approuve ou réactive (« verified »), refuse une demande (« rejected ») ou suspend (« suspended »)
 * une boutique ; motif obligatoire pour un refus ou une suspension. Le serveur vérifie l'état de départ.
 */
export async function reviewStore(storeId: string, decision: 'verified' | 'rejected' | 'suspended', reason?: string) {
  if (!supabase) throw new Error('Supabase non configuré');
  ok(await supabase.rpc('admin_review_store', { p_store_id: storeId, p_decision: decision, p_reason: reason }));
  syncRemoteCatalog();
}

/** Lien temporaire (5 minutes) vers la pièce d'identité, stockée dans un dossier privé. */
export async function idDocumentUrl(path: string): Promise<string> {
  if (!supabase) throw new Error('Supabase non configuré');
  const { data, error } = await supabase.storage.from('seller-documents').createSignedUrl(path, 300);
  if (error || !data?.signedUrl) throw new Error('Pièce d’identité introuvable.');
  return data.signedUrl;
}

/* ------------------------------------------------------------------ Signalements */

export type ReportStatus = 'open' | 'resolved';
type ReportRow = Database['public']['Functions']['admin_list_reports']['Returns'][number];

export interface ModerationReport {
  id: string;
  createdAt: string;
  status: ReportStatus;
  reason: string;
  comment?: string;
  target: 'store' | 'product' | 'conversation' | 'message';
  /** Nom lisible de ce qui est signalé (boutique, produit, interlocuteur). */
  targetLabel?: string;
  storeSlug?: string;
  storeName?: string;
  /** Produit à ouvrir dans l'app (identifiant Supabase ou produit d'exemple). */
  productId?: string;
  productName?: string;
  /** Derniers messages de la conversation signalée, copiés au moment du signalement. */
  context?: string;
  reporterName: string;
  reportedName?: string;
  resolutionNote?: string;
  handledAt?: string;
  /** Message précis signalé (texte d'origine, même s'il a été masqué). */
  message?: { body: string; from?: string; hidden: boolean };
  storeSuspended: boolean;
  reportedSuspended: boolean;
  /** Ce que la modération a déjà fait pour ce signalement. */
  actions: ModerationAction[];
}

export type ModerationActionKind = 'hide_message' | 'restore_message' | 'suspend_store' | 'restore_store' | 'suspend_user' | 'unsuspend_user';

export interface ModerationAction {
  action: ModerationActionKind;
  reason?: string;
  at: string;
  by: string;
}

/** Signalements ouverts (les plus anciens d'abord) ou déjà traités (les plus récents d'abord). */
export async function fetchReports(status: ReportStatus): Promise<ModerationReport[]> {
  if (!supabase) return [];
  await ensureSession();
  const rows: ReportRow[] = ok(await supabase.rpc('admin_list_reports', { p_status: status })) ?? [];
  return rows.map((r) => {
    const target =
      r.target_type === 'product' ? 'product' : r.target_type === 'conversation' ? 'conversation' : r.target_type === 'message' ? 'message' : 'store';
    return {
      id: r.id,
      createdAt: r.created_at,
      status: r.status === 'resolved' ? 'resolved' : 'open',
      reason: r.reason,
      comment: r.comment ?? undefined,
      target,
      targetLabel: r.target_label ?? r.product_name ?? r.store_name ?? undefined,
      storeSlug: r.store_slug ?? (target === 'store' ? (r.target_ref ?? undefined) : undefined),
      storeName: r.store_name ?? undefined,
      productId: r.product_id ?? (target === 'product' ? (r.target_ref ?? undefined) : undefined),
      productName: r.product_name ?? undefined,
      context: r.context ?? undefined,
      reporterName: r.reporter_name,
      reportedName: r.reported_name ?? undefined,
      resolutionNote: r.resolution_note ?? undefined,
      handledAt: r.handled_at ?? undefined,
      message: r.message_id && r.message_body != null ? { body: r.message_body, from: r.message_from ?? undefined, hidden: !!r.message_hidden } : undefined,
      storeSuspended: r.store_status === 'suspended',
      reportedSuspended: !!r.reported_suspended,
      actions: Array.isArray(r.actions) ? (r.actions as unknown as ModerationAction[]) : [],
    };
  });
}

/** Marque un signalement comme traité (l'auteur reçoit une notification « Signalement examiné »). */
export async function resolveReport(reportId: string, note?: string) {
  if (!supabase) throw new Error('Supabase non configuré');
  const res = await supabase
    .from('reports')
    .update({ status: 'resolved', resolution_note: note?.trim() || null })
    .eq('id', reportId)
    .select('id');
  const rows = ok(res);
  if (!rows?.length) throw new Error('Ce compte n’est pas autorisé à traiter les signalements.');
}

/** Rouvre un signalement traité par erreur. */
export async function reopenReport(reportId: string) {
  if (!supabase) throw new Error('Supabase non configuré');
  ok(await supabase.from('reports').update({ status: 'open' }).eq('id', reportId).select('id'));
}

/**
 * Sanction depuis un signalement : masquer le message, suspendre la boutique ou le compte
 * (et l'inverse). La base vérifie le rôle de modérateur et garde la trace de l'action.
 */
export async function moderate(reportId: string, action: ModerationActionKind, reason?: string) {
  if (!supabase) throw new Error('Supabase non configuré');
  const res = await supabase.rpc('admin_moderate', { p_report_id: reportId, p_action: action, p_reason: reason?.trim() || undefined });
  if (res.error?.message && /motif|introuvable|ne vise pas|Aucun compte|Impossible/.test(res.error.message)) throw new Error(res.error.message);
  ok(res);
  if (action === 'suspend_store' || action === 'restore_store') syncRemoteCatalog();
}
