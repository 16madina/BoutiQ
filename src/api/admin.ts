import { ensureSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

/**
 * Espace Administrateur : chiffres clés, comptes (message, avertissement, bannissement)
 * et notifications à tout un public. Les droits sont vérifiés côté serveur (private.admins).
 */

function fail(error: unknown): never {
  const { code, message } = (error ?? {}) as { code?: string; message?: string };
  if (code === 'PGRST202') throw new Error('Cette fonction n’est pas encore activée sur la base de données.');
  if (code === '42501') throw new Error('Ce compte n’est pas autorisé à administrer BoutiQ.');
  throw new Error(message || 'Action impossible. Vérifiez votre connexion.');
}

function db() {
  if (!supabase) throw new Error('Supabase non configuré');
  return supabase;
}

/* ------------------------------------------------------------------ Tableau de bord */

export interface AdminStats {
  users: number;
  usersWeek: number;
  unconfirmed: number;
  banned: number;
  stores: number;
  storesPending: number;
  orders: number;
  ordersWeek: number;
  reportsOpen: number;
  pushDevices: number;
}

export async function fetchAdminStats(): Promise<AdminStats> {
  await ensureSession();
  const { data, error } = await db().rpc('admin_dashboard');
  if (error) fail(error);
  const d = (data ?? {}) as Record<string, number>;
  return {
    users: d.users ?? 0,
    usersWeek: d.users_week ?? 0,
    unconfirmed: d.unconfirmed ?? 0,
    banned: d.banned ?? 0,
    stores: d.stores ?? 0,
    storesPending: d.stores_pending ?? 0,
    orders: d.orders ?? 0,
    ordersWeek: d.orders_week ?? 0,
    reportsOpen: d.reports_open ?? 0,
    pushDevices: d.push_devices ?? 0,
  };
}

/* ------------------------------------------------------------------ Utilisateurs */

export type UserFilter = 'all' | 'unconfirmed' | 'sellers' | 'warned' | 'banned';

export interface AdminUser {
  id: string;
  email?: string;
  name?: string;
  phone?: string;
  city?: string;
  createdAt: string;
  lastSignInAt?: string;
  confirmed: boolean;
  providers: string[];
  store?: { name: string; slug: string; status: string };
  orders: number;
  warnings: number;
  suspended: boolean;
  banned: boolean;
  isAdmin: boolean;
  pushEnabled: boolean;
}

export async function fetchAdminUsers(search: string, filter: UserFilter, offset = 0): Promise<AdminUser[]> {
  await ensureSession();
  const { data, error } = await db().rpc('admin_list_users', { p_search: search.trim() || undefined, p_filter: filter, p_limit: 50, p_offset: offset });
  if (error) fail(error);
  return (data ?? []).map((r) => ({
    id: r.id,
    email: r.email ?? undefined,
    name: r.full_name ?? undefined,
    phone: r.phone ?? undefined,
    city: r.city ?? undefined,
    createdAt: r.created_at,
    lastSignInAt: r.last_sign_in_at ?? undefined,
    confirmed: r.confirmed,
    providers: r.providers ?? [],
    store: r.store_name && r.store_slug ? { name: r.store_name, slug: r.store_slug, status: r.store_status ?? '' } : undefined,
    orders: Number(r.orders_count ?? 0),
    warnings: Number(r.warnings_count ?? 0),
    suspended: r.suspended,
    banned: r.banned,
    isAdmin: r.is_admin,
    pushEnabled: r.push_enabled,
  }));
}

export type UserAction = 'message' | 'warn' | 'ban' | 'unban';

/** Message de l'équipe, avertissement (motif), bannissement (motif) ou levée du bannissement. */
export async function adminUserAction(userId: string, action: UserAction, body?: string, title?: string) {
  const { error } = await db().rpc('admin_user_action', {
    p_user_id: userId,
    p_action: action,
    p_title: title?.trim() || undefined,
    p_body: body?.trim() || undefined,
  });
  if (error) fail(error);
}

export interface UserHistoryItem {
  at: string;
  action: string;
  reason?: string;
  by: string;
}

export async function fetchUserHistory(userId: string): Promise<UserHistoryItem[]> {
  const { data, error } = await db().rpc('admin_user_history', { p_user_id: userId });
  if (error) fail(error);
  return (data ?? []).map((r) => ({ at: r.created_at, action: r.action, reason: r.reason ?? undefined, by: r.admin_name }));
}

/* ------------------------------------------------------------------ Notifications à tous */

export type Audience = 'all' | 'unconfirmed' | 'buyers' | 'sellers' | 'sellers_no_products' | 'inactive';

export const AUDIENCES: { id: Audience; label: string; detail: string }[] = [
  { id: 'all', label: 'Tout le monde', detail: 'Tous les comptes BoutiQ' },
  { id: 'buyers', label: 'Clients', detail: 'Comptes sans boutique' },
  { id: 'sellers', label: 'Vendeurs', detail: 'Comptes qui ont une boutique' },
  { id: 'sellers_no_products', label: 'Boutiques vides', detail: 'Boutique sans produit en vente' },
  { id: 'unconfirmed', label: 'Comptes non confirmés', detail: 'E-mail pas encore confirmé' },
  { id: 'inactive', label: 'Inactifs', detail: 'Pas venus depuis 30 jours' },
];

export async function fetchAudienceCount(audience: Audience): Promise<{ accounts: number; devices: number }> {
  await ensureSession();
  const { data, error } = await db().rpc('admin_audience_count', { p_audience: audience });
  if (error) fail(error);
  const d = (data ?? {}) as { accounts?: number; devices?: number };
  return { accounts: d.accounts ?? 0, devices: d.devices ?? 0 };
}

/** Envoie la notification (dans l'app + push) ; renvoie le nombre de comptes touchés. */
export async function sendBroadcast(audience: Audience, title: string, body: string): Promise<number> {
  const { data, error } = await db().rpc('admin_broadcast', { p_audience: audience, p_title: title.trim(), p_body: body.trim() });
  if (error) fail(error);
  return Number(data ?? 0);
}

export interface Broadcast {
  id: string;
  at: string;
  audience: Audience;
  title: string;
  body: string;
  recipients: number;
}

export async function fetchBroadcasts(): Promise<Broadcast[]> {
  const { data, error } = await db().from('admin_broadcasts').select('id, created_at, audience, title, body, recipients').order('created_at', { ascending: false }).limit(30);
  if (error) fail(error);
  return (data ?? []).map((r) => ({ id: r.id, at: r.created_at, audience: r.audience as Audience, title: r.title, body: r.body, recipients: r.recipients }));
}

/* ------------------------------------------------------------------ Modèles prédéfinis */

export interface PushTemplate {
  id: string;
  label: string;
  audience: Audience;
  title: string;
  body: string;
  /** Champ à compléter avant l'envoi (ex. le code promo), remplacé dans le titre et le texte. */
  field?: { key: string; label: string; placeholder: string };
}

export const PUSH_TEMPLATES: PushTemplate[] = [
  {
    id: 'welcome',
    label: 'Bienvenue',
    audience: 'all',
    title: 'Bienvenue sur BoutiQ ✨',
    body: 'Merci de nous avoir rejoints ! Découvrez les boutiques près de chez vous et suivez vos préférées pour ne rien manquer.',
  },
  {
    id: 'promo',
    label: 'Code promo',
    audience: 'buyers',
    title: '{code} : votre réduction vous attend 🎁',
    body: 'Profitez de votre code {code} sur BoutiQ. Offre valable quelques jours seulement, faites vite !',
    field: { key: 'code', label: 'Code promo', placeholder: 'Ex. BIENVENUE10' },
  },
  {
    id: 'confirm',
    label: 'Confirmer son compte',
    audience: 'unconfirmed',
    title: 'Plus qu’une étape pour activer votre compte',
    body: 'Confirmez votre adresse e-mail grâce au lien que nous vous avons envoyé, puis profitez de tout BoutiQ.',
  },
  {
    id: 'open_store',
    label: 'Ouvrir sa boutique',
    audience: 'buyers',
    title: 'Vous avez quelque chose à vendre ?',
    body: 'Ouvrez votre boutique BoutiQ en quelques minutes, gratuitement, et recevez vos premières commandes.',
  },
  {
    id: 'add_products',
    label: 'Ajouter des produits',
    audience: 'sellers_no_products',
    title: 'Votre boutique attend ses premiers produits',
    body: 'Ajoutez vos articles avec de belles photos : une boutique bien remplie attire plus de clients.',
  },
  {
    id: 'come_back',
    label: 'Revenez nous voir',
    audience: 'inactive',
    title: 'Ça fait longtemps ! 👋',
    body: 'De nouvelles boutiques et de nouveaux produits vous attendent sur BoutiQ. Venez jeter un œil.',
  },
  {
    id: 'news',
    label: 'Nouveautés',
    audience: 'all',
    title: 'Du nouveau sur BoutiQ',
    body: '{nouveaute}',
    field: { key: 'nouveaute', label: 'Quoi de neuf ?', placeholder: 'Ex. Vous pouvez maintenant payer par Mobile Money.' },
  },
  {
    id: 'maintenance',
    label: 'Maintenance',
    audience: 'all',
    title: 'Courte maintenance prévue',
    body: 'BoutiQ sera indisponible {quand} pendant quelques minutes pour une amélioration. Merci de votre patience !',
    field: { key: 'quand', label: 'Quand ?', placeholder: 'Ex. ce soir vers 23 h' },
  },
  {
    id: 'update',
    label: 'Mettre à jour l’app',
    audience: 'all',
    title: 'Une nouvelle version de BoutiQ est disponible',
    body: 'Mettez l’application à jour pour profiter des dernières améliorations.',
  },
];

/** Remplace {cle} par la valeur saisie. */
export function fillTemplate(text: string, values: Record<string, string>) {
  return text.replace(/\{(\w+)\}/g, (_, k: string) => values[k]?.trim() || `{${k}}`);
}
