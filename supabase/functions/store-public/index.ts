// Vitrine publique d'une boutique, en JSON, pour le site boutiq.pro (pages <boutique>.boutiq.pro).
// Lecture seule avec la clé publique : les règles RLS de la base s'appliquent comme dans l'app.
// GET ?slug=chezaicha → { store, products } ou 404.
import { createClient } from 'npm:@supabase/supabase-js@2';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const db = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false } });

const media = (path: string | null | undefined) =>
  path ? `${URL_}/storage/v1/object/public/store-media/${path.split('/').map(encodeURIComponent).join('/')}` : null;

function json(body: unknown, status = 200, maxAge = 60) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': `public, max-age=${maxAge}, s-maxage=${maxAge}`,
    },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return json({ ok: true });
  const slug = (new URL(req.url).searchParams.get('slug') ?? '').trim().toLowerCase();
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length > 60) return json({ error: 'not_found' }, 404, 300);

  const { data: s, error } = await db.from('storefront_public').select('*').eq('slug', slug).maybeSingle();
  if (error) return json({ error: 'unavailable' }, 503, 0);
  if (!s) return json({ error: 'not_found' }, 404, 60);

  const { data: rows } = await db
    .from('products')
    .select('id, name, price, old_price, featured_position, created_at, product_images(path, position)')
    .eq('store_id', s.id)
    .eq('status', 'published')
    .order('created_at', { ascending: false })
    .limit(60);

  const products = (rows ?? [])
    .map((p) => {
      const img = [...(p.product_images ?? [])].sort((a, b) => a.position - b.position)[0];
      return img
        ? { id: p.id, name: p.name, price: p.price, oldPrice: p.old_price, featured: p.featured_position, image: media(img.path) }
        : null;
    })
    .filter((p): p is NonNullable<typeof p> => !!p)
    // Produits mis en avant d'abord (dans leur ordre), puis les plus récents.
    .sort((a, b) => (a.featured ?? 999) - (b.featured ?? 999));

  return json({
    store: {
      slug: s.slug,
      name: s.name,
      description: s.description,
      tagline: s.tagline,
      promo: s.promo_message,
      city: s.city,
      country: s.country,
      category: s.category,
      verified: !!s.verified,
      salesEnabled: !!s.sales_enabled,
      accent: s.accent_color ?? '#B87A3D',
      logo: media(s.logo_path),
      banner: media(s.banner_path) ?? media((s.hero_paths ?? [])[0]),
      phone: s.contact_phone,
      followers: Number(s.followers ?? 0),
    },
    products,
  });
});
