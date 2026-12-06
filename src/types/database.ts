/**
 * Types de la base Supabase BoutiQ (projet ddfnbjdsszopriydvhaf).
 * Générés depuis le schéma — à régénérer après chaque migration
 * (`npx supabase gen types typescript --project-id ddfnbjdsszopriydvhaf`).
 */
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type Enums = Database['public']['Enums'];

export type Database = {
  __InternalSupabase: { PostgrestVersion: '14.18' };
  public: {
    Tables: {
      // Messagerie (migration 20261113110000_messaging) : ajouté à la main.
      conversations: {
        Row: {
          buyer_id: string;
          buyer_unread: number;
          created_at: string;
          id: string;
          last_message: string;
          last_message_at: string;
          last_sender_id: string | null;
          seller_unread: number;
          store_id: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      messages: {
        Row: { body: string; conversation_id: string; created_at: string; hidden_at: string | null; id: string; sender_id: string; warning: string | null };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      // Signalements et blocage (migration 20261202090000_reports_and_blocks) : ajouté à la main.
      reports: {
        Row: {
          comment: string | null;
          context: string | null;
          conversation_id: string | null;
          created_at: string;
          handled_at: string | null;
          handled_by: string | null;
          id: string;
          message_id: string | null;
          product_id: string | null;
          reason: 'counterfeit' | 'scam' | 'offensive' | 'harassment' | 'other';
          reported_user_id: string | null;
          reporter_id: string;
          resolution_note: string | null;
          status: 'open' | 'resolved';
          store_id: string | null;
          target_label: string | null;
          target_ref: string | null;
          target_type: 'store' | 'product' | 'conversation' | 'message';
        };
        Insert: {
          comment?: string | null;
          conversation_id?: string | null;
          message_id?: string | null;
          product_id?: string | null;
          reason: 'counterfeit' | 'scam' | 'offensive' | 'harassment' | 'other';
          store_id?: string | null;
          target_label?: string | null;
          target_ref?: string | null;
          target_type: 'store' | 'product' | 'conversation' | 'message';
        };
        Update: { status?: 'open' | 'resolved'; resolution_note?: string | null };
        Relationships: [];
      };
      user_blocks: {
        Row: { blocked_id: string; blocker_id: string; created_at: string; label: string; store_id: string | null };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      // Annonces et réglages (migration 20261113150000_home_feed_ads) : ajouté à la main.
      ad_campaigns: {
        Row: {
          billing_model: string;
          budget: number;
          clicks: number;
          countries: string[];
          created_at: string;
          cta: string;
          ends_at: string | null;
          headline: string;
          id: string;
          impressions: number;
          kind: string;
          product_id: string | null;
          rejection_reason: string | null;
          spent: number;
          starts_at: string;
          status: 'pending_review' | 'active' | 'paused' | 'rejected' | 'ended';
          store_id: string;
          tagline: string | null;
        };
        Insert: {
          store_id: string;
          headline: string;
          kind?: string;
          product_id?: string | null;
          tagline?: string | null;
          cta?: string;
          billing_model?: string;
          budget?: number;
          countries?: string[];
          starts_at?: string;
          ends_at?: string | null;
        };
        Update: never;
        Relationships: [];
      };
      seller_payouts: {
        Row: {
          amount: number;
          attempts: number;
          channel: string;
          created_at: string;
          environment: string;
          failure_reason: string | null;
          fee: number;
          last_attempt_at: string | null;
          last_error: string | null;
          id: string;
          phone: string;
          provider_ref: string | null;
          requested_by: string | null;
          settled_at: string | null;
          status: 'pending' | 'processing' | 'paid' | 'failed';
          store_id: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      ad_events: {
        Row: { campaign_id: string; created_at: string; id: number; kind: string; user_id: string | null };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      app_config: {
        Row: { key: string; updated_at: string; value: Json };
        Insert: { key: string; value: Json; updated_at?: string };
        Update: { value?: Json; updated_at?: string };
        Relationships: [];
      };
      // Codes promo (migration 20261113120000_promo_codes) : ajouté à la main.
      promo_codes: {
        Row: {
          active: boolean;
          code: string;
          created_at: string;
          expires_at: string | null;
          id: string;
          is_public: boolean;
          max_uses: number | null;
          min_total: number;
          percent: number;
          store_id: string;
          used_count: number;
        };
        Insert: { code: string; percent: number; store_id: string; expires_at?: string | null; is_public?: boolean; max_uses?: number | null; min_total?: number };
        Update: { active?: boolean; is_public?: boolean };
        Relationships: [];
      };
      admin_broadcasts: {
        Row: { id: string; created_at: string; admin_id: string | null; audience: string; title: string; body: string; recipients: number };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      favorites: {
        Row: { created_at: string; product_key: string; user_id: string };
        Insert: { created_at?: string; product_key: string; user_id?: string };
        Update: { created_at?: string; product_key?: string; user_id?: string };
        Relationships: [];
      };
      notifications: {
        Row: {
          body: string;
          created_at: string;
          id: string;
          kind: string;
          order_id: string | null;
          product_id: string | null;
          read_at: string | null;
          store_id: string | null;
          title: string;
          user_id: string;
        };
        Insert: {
          body: string;
          created_at?: string;
          id?: string;
          kind: string;
          order_id?: string | null;
          product_id?: string | null;
          read_at?: string | null;
          store_id?: string | null;
          title: string;
          user_id: string;
        };
        Update: { read_at?: string | null };
        Relationships: [];
      };
      order_items: {
        Row: {
          color: string | null;
          id: string;
          image_path: string | null;
          order_id: string;
          product_id: string | null;
          product_name: string | null;
          quantity: number;
          size: string | null;
          unit_price: number;
          variant: string | null;
        };
        Insert: {
          id?: string;
          image_path?: string | null;
          order_id: string;
          product_id?: string | null;
          product_name?: string | null;
          quantity: number;
          size?: string | null;
          unit_price: number;
          variant?: string | null;
        };
        Update: { quantity?: number };
        Relationships: [
          { foreignKeyName: 'order_items_order_id_fkey'; columns: ['order_id']; isOneToOne: false; referencedRelation: 'orders'; referencedColumns: ['id'] },
        ];
      };
      orders: {
        Row: {
          buyer_id: string | null;
          cancelled_at: string | null;
          commission: number;
          confirmed_at: string | null;
          created_at: string;
          delivered_at: string | null;
          delivery_address: string | null;
          delivery_city: string | null;
          delivery_name: string | null;
          delivery_phone: string | null;
          discount: number;
          delivery_fee: number | null;
          delivery_delay: string | null;
          dispute_opened_at: string | null;
          dispute_reason: string | null;
          dispute_resolved_at: string | null;
          dispute_resolution: string | null;
          id: string;
          paid_at: string | null;
          paid_env: string | null;
          payin_id: string | null;
          payment_status: 'none' | 'awaiting' | 'paid' | 'refund_due' | 'refunded';
          mobile_money_provider: string | null;
          note: string | null;
          payment_method: Enums['payment_method'];
          promo_code: string | null;
          shipped_at: string | null;
          status: Enums['order_status'];
          store_id: string;
          total: number;
          updated_at: string;
        };
        Insert: { store_id: string; total: number; buyer_id?: string; status?: Enums['order_status'] };
        Update: { status?: Enums['order_status'] };
        Relationships: [
          { foreignKeyName: 'orders_store_id_fkey'; columns: ['store_id']; isOneToOne: false; referencedRelation: 'stores'; referencedColumns: ['id'] },
        ];
      };
      product_images: {
        Row: { height: number; id: string; path: string; position: number; product_id: string; width: number };
        Insert: { height: number; id?: string; path: string; position?: number; product_id: string; width: number };
        Update: { height?: number; id?: string; path?: string; position?: number; product_id?: string; width?: number };
        Relationships: [
          { foreignKeyName: 'product_images_product_id_fkey'; columns: ['product_id']; isOneToOne: false; referencedRelation: 'products'; referencedColumns: ['id'] },
        ];
      };
      products: {
        Row: {
          category: string;
          collection_id: string | null;
          colors: string[];
          created_at: string;
          delivery_note: string | null;
          delivery_zones: Json;
          description: string;
          featured_position: number | null;
          id: string;
          name: string;
          old_price: number | null;
          price: number;
          sizes: string[];
          status: Enums['product_status'];
          stock: number;
          store_id: string;
          subcategory: string | null;
          updated_at: string;
          variants: Json;
        };
        Insert: {
          category: string;
          subcategory?: string | null;
          collection_id?: string | null;
          colors?: string[];
          created_at?: string;
          delivery_note?: string | null;
          delivery_zones?: Json;
          description?: string;
          featured_position?: number | null;
          id?: string;
          name: string;
          old_price?: number | null;
          price: number;
          sizes?: string[];
          status?: Enums['product_status'];
          stock?: number;
          store_id: string;
          updated_at?: string;
          variants?: Json;
          /** Stock relu la dernière fois par le vendeur : le serveur n'applique que l'écart (jamais stocké). */
          stock_base?: number | null;
          variants_base?: Json | null;
        };
        Update: Partial<Database['public']['Tables']['products']['Insert']>;
        Relationships: [
          { foreignKeyName: 'products_collection_id_fkey'; columns: ['collection_id']; isOneToOne: false; referencedRelation: 'store_collections'; referencedColumns: ['id'] },
          { foreignKeyName: 'products_store_id_fkey'; columns: ['store_id']; isOneToOne: false; referencedRelation: 'stores'; referencedColumns: ['id'] },
        ];
      };
      subcategories: {
        Row: { id: string; category: string; name: string; position: number; active: boolean; created_at: string };
        Insert: { id: string; category: string; name: string; position?: number; active?: boolean; created_at?: string };
        Update: Partial<Database['public']['Tables']['subcategories']['Insert']>;
        Relationships: [];
      };
      profiles: {
        Row: {
          active_space: Enums['app_space'];
          address: string | null;
          avatar_path: string | null;
          city: string | null;
          created_at: string;
          full_name: string | null;
          id: string;
          phone: string | null;
          updated_at: string;
          first_name: string | null;
          last_name: string | null;
          country: string | null;
          has_store: boolean | null;
          planned_store_name: string | null;
          onboarded_at: string | null;
          email_verified_at: string | null;
        };
        Insert: { id: string; active_space?: Enums['app_space']; address?: string | null; avatar_path?: string | null; city?: string | null; full_name?: string | null; phone?: string | null };
        Update: {
          active_space?: Enums['app_space'];
          address?: string | null;
          avatar_path?: string | null;
          city?: string | null;
          full_name?: string | null;
          phone?: string | null;
          first_name?: string | null;
          last_name?: string | null;
          country?: string | null;
          has_store?: boolean | null;
          planned_store_name?: string | null;
          onboarded_at?: string | null;
        };
        Relationships: [];
      };
      seller_details: {
        Row: {
          business_name: string | null;
          full_name: string;
          id_document_path: string | null;
          phone: string;
          seller_type: Enums['seller_type'];
          store_id: string;
          updated_at: string;
          whatsapp: string | null;
        };
        Insert: {
          business_name?: string | null;
          full_name: string;
          id_document_path?: string | null;
          phone: string;
          seller_type?: Enums['seller_type'];
          store_id: string;
          whatsapp?: string | null;
        };
        Update: Partial<Database['public']['Tables']['seller_details']['Insert']>;
        Relationships: [];
      };
      store_collections: {
        Row: { cover_path: string | null; id: string; name: string; position: number; store_id: string };
        Insert: { cover_path?: string | null; id?: string; name: string; position?: number; store_id: string };
        Update: { cover_path?: string | null; name?: string; position?: number };
        Relationships: [
          { foreignKeyName: 'store_collections_store_id_fkey'; columns: ['store_id']; isOneToOne: false; referencedRelation: 'stores'; referencedColumns: ['id'] },
        ];
      };
      store_follows: {
        Row: { created_at: string; store_id: string; user_id: string };
        Insert: { created_at?: string; store_id: string; user_id?: string };
        Update: { store_id?: string; user_id?: string };
        Relationships: [];
      };
      store_views: {
        Row: { id: number; store_id: string; viewed_at: string; viewer_id: string | null };
        Insert: { store_id: string; viewed_at?: string; viewer_id?: string | null };
        Update: { store_id?: string };
        Relationships: [];
      };
      storefront_settings: {
        Row: {
          accent_color: string;
          contact_phone: string | null;
          hero_paths: string[];
          promo_message: string | null;
          store_id: string;
          tagline: string | null;
          template: Enums['storefront_template'];
          updated_at: string;
        };
        Insert: {
          accent_color?: string;
          contact_phone?: string | null;
          hero_paths?: string[];
          promo_message?: string | null;
          store_id: string;
          tagline?: string | null;
          template?: Enums['storefront_template'];
        };
        Update: {
          accent_color?: string;
          contact_phone?: string | null;
          hero_paths?: string[];
          promo_message?: string | null;
          tagline?: string | null;
          template?: Enums['storefront_template'];
        };
        Relationships: [];
      };
      stores: {
        Row: {
          banner_path: string | null;
          category: string;
          payment_methods: Enums['payment_method'][];
          city: string;
          country: string;
          created_at: string;
          description: string;
          id: string;
          logo_path: string | null;
          name: string;
          owner_id: string;
          rejection_reason: string | null;
          sales_enabled: boolean | null;
          slug: string;
          status: Enums['store_status'];
          submitted_at: string | null;
          updated_at: string;
          verified_at: string | null;
        };
        Insert: {
          banner_path?: string | null;
          category: string;
          payment_methods?: Enums['payment_method'][];
          city: string;
          country: string;
          description?: string;
          logo_path?: string | null;
          name: string;
          slug: string;
        };
        Update: {
          banner_path?: string | null;
          category?: string;
          payment_methods?: Enums['payment_method'][];
          city?: string;
          country?: string;
          description?: string;
          logo_path?: string | null;
          name?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      storefront_public: {
        Row: {
          accent_color: string | null;
          banner_path: string | null;
          category: string | null;
          city: string | null;
          contact_phone: string | null;
          country: string | null;
          description: string | null;
          followers: number | null;
          hero_paths: string[] | null;
          payment_methods: Enums['payment_method'][] | null;
          id: string | null;
          logo_path: string | null;
          name: string | null;
          promo_message: string | null;
          sales_enabled: boolean | null;
          slug: string | null;
          tagline: string | null;
          template: Enums['storefront_template'] | null;
          verified: boolean | null;
        };
        Relationships: [];
      };
    };
    Functions: {
      // Inscription et vérification de l'e-mail (migration 20261203090000).
      account_status: { Args: Record<string, never>; Returns: Json };
      verify_email: { Args: { p_token: string }; Returns: Json };
      // Sécurité de l'argent (migration 20261203120000).
      open_order_dispute: { Args: { p_order_id: string; p_reason: string }; Returns: undefined };
      admin_list_disputes: { Args: Record<string, never>; Returns: Json };
      admin_resolve_dispute: { Args: { p_order_id: string; p_decision: string; p_note: string }; Returns: undefined };
      admin_list_refunds: { Args: Record<string, never>; Returns: Json };
      admin_mark_refunded: { Args: { p_order_id: string; p_note: string }; Returns: undefined };
      admin_list_payouts_review: { Args: Record<string, never>; Returns: Json };
      admin_resolve_payout: { Args: { p_payout_id: string; p_outcome: string; p_ref?: string }; Returns: undefined };
      // Modération (migration 20261113090000_store_moderation) : ajouté à la main, à régénérer après application.
      admin_list_stores: {
        Args: { p_status?: Enums['store_status'] };
        Returns: {
          id: string;
          slug: string;
          name: string;
          description: string;
          city: string;
          country: string;
          category: string;
          status: Enums['store_status'];
          submitted_at: string | null;
          rejection_reason: string | null;
          logo_path: string | null;
          full_name: string | null;
          phone: string | null;
          whatsapp: string | null;
          seller_type: Enums['seller_type'] | null;
          business_name: string | null;
          id_document_path: string | null;
          product_count: number;
        }[];
      };
      admin_review_store: { Args: { p_store_id: string; p_decision: Enums['store_status']; p_reason?: string }; Returns: undefined };
      is_admin: { Args: Record<string, never>; Returns: boolean };
      admin_dashboard: { Args: Record<string, never>; Returns: Json };
      admin_list_users: {
        Args: { p_search?: string; p_filter?: string; p_limit?: number; p_offset?: number };
        Returns: {
          id: string;
          email: string | null;
          full_name: string | null;
          phone: string | null;
          city: string | null;
          created_at: string;
          last_sign_in_at: string | null;
          confirmed: boolean;
          providers: string[];
          store_name: string | null;
          store_slug: string | null;
          store_status: string | null;
          orders_count: number;
          warnings_count: number;
          suspended: boolean;
          banned: boolean;
          is_admin: boolean;
          push_enabled: boolean;
        }[];
      };
      admin_user_action: { Args: { p_user_id: string; p_action: string; p_title?: string; p_body?: string }; Returns: undefined };
      admin_user_history: {
        Args: { p_user_id: string };
        Returns: { created_at: string; action: string; reason: string | null; admin_name: string }[];
      };
      admin_audience_count: { Args: { p_audience: string }; Returns: Json };
      admin_broadcast: { Args: { p_audience: string; p_title: string; p_body: string }; Returns: number };
      admin_list_reports: {
        Args: { p_status?: string };
        Returns: {
          id: string;
          created_at: string;
          status: string;
          reason: string;
          comment: string | null;
          target_type: string;
          target_ref: string | null;
          target_label: string | null;
          store_id: string | null;
          store_slug: string | null;
          store_name: string | null;
          store_status: string | null;
          product_id: string | null;
          product_name: string | null;
          conversation_id: string | null;
          message_id: string | null;
          message_body: string | null;
          message_from: string | null;
          message_hidden: boolean | null;
          context: string | null;
          reporter_name: string;
          reported_name: string | null;
          reported_suspended: boolean;
          resolution_note: string | null;
          handled_at: string | null;
          actions: Json;
        }[];
      };
      admin_moderate: { Args: { p_report_id: string; p_action: string; p_reason?: string }; Returns: undefined };
      block_store: { Args: { p_store_id: string }; Returns: undefined };
      block_conversation: { Args: { p_conversation_id: string }; Returns: undefined };
      seller_wallet: { Args: { p_store_id: string; p_env?: string }; Returns: { pending: number; available: number; withdrawn: number; in_progress: number }[] };
      register_push_token: { Args: { p_token: string; p_platform?: string }; Returns: undefined };
      unregister_push_token: { Args: { p_token: string }; Returns: undefined };
      track_ad_event: { Args: { p_campaign_id: string; p_kind: string }; Returns: undefined };
      admin_review_campaign: { Args: { p_campaign_id: string; p_status: 'pending_review' | 'active' | 'paused' | 'rejected' | 'ended'; p_reason?: string }; Returns: undefined };
      delete_my_account: { Args: Record<string, never>; Returns: undefined };
      mark_conversation_read: { Args: { p_conversation_id: string }; Returns: undefined };
      my_conversations: {
        Args: Record<string, never>;
        Returns: {
          id: string;
          role: string;
          store_id: string;
          store_slug: string;
          store_name: string;
          store_logo_path: string | null;
          buyer_name: string;
          last_message: string;
          last_message_at: string;
          last_from_me: boolean | null;
          unread: number;
        }[];
      };
      open_conversation: { Args: { p_store_id: string }; Returns: string };
      send_message: { Args: { p_conversation_id: string; p_body: string }; Returns: string };
      is_slug_available: { Args: { p_slug: string }; Returns: boolean };
      set_product_images: { Args: { p_product_id: string; p_images: Json }; Returns: undefined };
      place_order: {
        Args: {
          p_delivery: Json;
          p_items: Json;
          p_note?: string;
          p_payment?: Enums['payment_method'];
          p_promo_code?: string;
          p_provider?: string;
          p_store_id: string;
        };
        Returns: string;
      };
      check_promo_code: {
        Args: { p_store_id: string; p_code: string; p_subtotal: number };
        Returns: { code: string; percent: number; discount: number }[];
      };
      store_dashboard_stats: {
        Args: { p_store_id: string };
        Returns: { followers: number; orders_count: number; published_products: number; revenue: number; views_30d: number }[];
      };
      submit_store_for_review: { Args: { p_store_id: string }; Returns: Enums['store_status'] };
    };
    Enums: {
      app_space: 'buyer' | 'seller';
      order_status: 'pending' | 'confirmed' | 'shipped' | 'delivered' | 'cancelled';
      payment_method: 'cash_on_delivery' | 'mobile_money' | 'online';
      product_status: 'draft' | 'published' | 'hidden';
      seller_type: 'individual' | 'business';
      store_status: 'draft' | 'pending_review' | 'verified' | 'rejected' | 'suspended';
      storefront_template: 'editorial' | 'mode' | 'beaute' | 'electronique' | 'alimentation' | 'generaliste';
    };
    CompositeTypes: { [_ in never]: never };
  };
};
