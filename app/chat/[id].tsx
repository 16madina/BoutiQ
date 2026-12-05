import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { ChevronLeft, Flag, MessageCircle, MoreHorizontal, Send, ShieldAlert, X } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { peekProduct } from '@/api/catalog';
import { useRemoteCatalog } from '@/api/remoteCatalog';
import { fetchMessages, markConversationRead, sendMessage, useMessages, type ChatMessage } from '@/api/messages';
import { blockConversation } from '@/api/safety';
import { CircleIconButton } from '@/components/CircleIconButton';
import { ReportSheet, useSafetyFlow } from '@/components/SafetySheets';
import { colors, fonts, radii, spacing } from '@/theme';
import { deName, formatFCFA } from '@/utils/format';
import { haptics } from '@/utils/haptics';
import { productImageUri } from '@/utils/images';

const hour = (iso: string) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const day = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const sameDay = (a: string, b: string) => new Date(a).toDateString() === new Date(b).toDateString();

/** Discussion entre un client et une boutique. La liste se met à jour toute seule pendant qu'on la regarde. */
export default function ChatScreen() {
  const { id, title: titleParam, sub, productId } = useLocalSearchParams<{ id: string; title?: string; sub?: string; productId?: string }>();
  const insets = useSafeAreaInsets();
  const known = useMessages((s) => s.conversations?.find((c) => c.id === id));
  const title = titleParam ?? known?.title ?? 'Discussion';
  const subtitle = sub ?? (known ? (known.role === 'seller' ? `Client ${deName(known.storeName)}` : 'Boutique') : undefined);

  // Du plus récent au plus ancien : la liste est affichée à l'envers, le dernier message en bas.
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  // Ouvert depuis une fiche produit : l'article est rappelé au-dessus du message, et un premier
  // message modifiable est proposé (rien ne part sans que la personne touche « Envoyer »).
  const syncedAt = useRemoteCatalog((s) => s.syncedAt);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const product = useMemo(() => (productId ? peekProduct(productId) : undefined), [productId, syncedAt]);
  const [showProduct, setShowProduct] = useState(false);
  const [text, setText] = useState('');
  // Le catalogue peut arriver après l'ouverture (lien direct) : le brouillon est proposé une seule fois.
  const drafted = useRef(false);
  useEffect(() => {
    if (!product || drafted.current) return;
    drafted.current = true;
    setShowProduct(true);
    setText((t) => t || `Bonjour, je souhaiterais avoir plus d’informations sur cet article : « ${product.name} » (${formatFCFA(product.price)}).\nhttps://boutiq.pro/product/${product.id}`);
  }, [product]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seen = useRef(0);

  // Signaler la conversation ou bloquer l'autre personne (boutique pour un client, client pour un vendeur).
  const isSeller = known?.role === 'seller';
  // Appui long sur un message reçu : « Signaler ce message ».
  const [reported, setReported] = useState<ChatMessage | null>(null);
  const reportMessage = (m: ChatMessage) => {
    if (m.mine || m.hidden) return;
    haptics.medium();
    setReported(m);
  };

  const safety = useSafetyFlow({
    subject: { target: 'conversation', conversationId: id, label: title },
    menuTitle: title,
    reportLabel: 'Signaler cette conversation',
    block: {
      name: title,
      kind: isSeller ? 'person' : 'store',
      label: isSeller ? 'Bloquer ce client' : 'Bloquer cette boutique',
      run: async () => {
        await blockConversation(id);
        await useMessages.getState().refresh();
      },
      onDone: () => (router.canGoBack() ? router.back() : router.replace('/messages')),
    },
  });

  const load = useCallback(async () => {
    try {
      const list = await fetchMessages(id);
      setMessages(list);
      // Nouveau message reçu : la conversation est lue puisqu'on la regarde.
      const received = list.filter((m) => !m.mine).length;
      if (received !== seen.current) {
        seen.current = received;
        markConversationRead(id).catch(() => {});
      }
    } catch {
      setMessages((m) => m ?? []);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
      markConversationRead(id).catch(() => {});
      const timer = setInterval(load, 6000);
      return () => clearInterval(timer);
    }, [load, id]),
  );

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setError(null);
    try {
      await sendMessage(id, body);
      haptics.light();
      setText('');
      setShowProduct(false);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <CircleIconButton size={40} onPress={() => (router.canGoBack() ? router.back() : router.replace('/messages'))} accessibilityLabel="Retour">
          <ChevronLeft size={22} strokeWidth={1.8} color={colors.text} />
        </CircleIconButton>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={1} accessibilityRole="header">
            {title}
          </Text>
          {subtitle ? (
            <Text style={styles.subtitle} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        <CircleIconButton size={40} onPress={safety.openMenu} accessibilityLabel="Signaler ou bloquer">
          <MoreHorizontal size={20} strokeWidth={1.9} color={colors.text} />
        </CircleIconButton>
      </View>

      {messages == null ? (
        <ActivityIndicator color={colors.caramel} style={{ marginTop: 40, flex: 1 }} />
      ) : messages.length === 0 ? (
        <View style={styles.empty}>
          <View style={styles.emptyIcon}>
            <MessageCircle size={28} color={colors.cognac} strokeWidth={1.5} />
          </View>
          <Text style={styles.emptyTitle}>Écrivez à {title}</Text>
          <Text style={styles.emptyText}>Posez votre question sur un produit, la livraison ou une commande. Votre message arrive directement.</Text>
        </View>
      ) : (
        <FlatList
          data={messages}
          inverted
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ paddingHorizontal: spacing.screen, paddingVertical: 12, gap: 6 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item, index }) => {
            const older = messages[index + 1];
            const newDay = !older || !sameDay(older.createdAt, item.createdAt);
            return (
              <View>
                {newDay ? <Text style={styles.day}>{day(item.createdAt)}</Text> : null}
                <Pressable
                  onLongPress={() => reportMessage(item)}
                  delayLongPress={350}
                  disabled={item.mine || item.hidden}
                  accessibilityHint={item.mine || item.hidden ? undefined : 'Appui long pour signaler ce message'}
                  accessibilityActions={item.mine || item.hidden ? undefined : [{ name: 'longpress', label: 'Signaler ce message' }]}
                  onAccessibilityAction={() => reportMessage(item)}
                  style={[styles.bubble, item.mine ? styles.mine : styles.theirs, item.hidden && styles.hiddenBubble]}
                >
                  <Text style={[styles.body, item.mine && { color: colors.white }, item.hidden && styles.hiddenText]}>{item.body}</Text>
                  <Text style={[styles.hour, item.mine && !item.hidden && { color: 'rgba(255,255,255,0.78)' }]}>{hour(item.createdAt)}</Text>
                </Pressable>
                {/* Anti-arnaque : le destinataire est averti, le message n'est pas bloqué. */}
                {!item.mine && !item.hidden && item.warning ? (
                  <View style={styles.warning} accessibilityRole="alert">
                    <View style={styles.warningHead}>
                      <ShieldAlert size={16} color={colors.promo} strokeWidth={2} />
                      <Text style={styles.warningTitle}>Prudence : paiement hors de BoutiQ ?</Text>
                    </View>
                    <Text style={styles.warningText}>
                      Ce message semble demander de l’argent en dehors de l’application ({item.warning.toLowerCase()}). Ne payez jamais à l’avance par Mobile
                      Money, transfert ou lien extérieur : payez dans BoutiQ ou à la livraison.
                    </Text>
                    <View style={styles.warningLinks}>
                      <Text style={styles.warningLink} onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: 'conditions' } })} accessibilityRole="link">
                        Nos règles
                      </Text>
                      <Pressable onPress={() => setReported(item)} style={styles.warningReport} accessibilityRole="button" accessibilityLabel="Signaler ce message">
                        <Flag size={13} color={colors.promo} strokeWidth={2} />
                        <Text style={styles.warningLink}>Signaler</Text>
                      </Pressable>
                    </View>
                  </View>
                ) : null}
              </View>
            );
          }}
        />
      )}

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {product && showProduct ? (
        <View style={styles.productCard}>
          <Pressable
            onPress={() => router.push({ pathname: '/product/[id]', params: { id: product.id } })}
            accessibilityRole="link"
            accessibilityLabel={`Voir l’article ${product.name}`}
            style={({ pressed }) => [styles.productLink, pressed && { opacity: 0.7 }]}
          >
            <Image source={{ uri: productImageUri(product, 52, 1) }} style={styles.productImage} contentFit="cover" cachePolicy="memory-disk" />
            <View style={{ flex: 1 }}>
              <Text style={styles.productKicker}>Article concerné</Text>
              <Text style={styles.productName} numberOfLines={1}>
                {product.name}
              </Text>
              <Text style={styles.productPrice}>{formatFCFA(product.price)} · Voir la fiche</Text>
            </View>
          </Pressable>
          <Pressable onPress={() => setShowProduct(false)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Masquer l’article">
            <X size={18} strokeWidth={2} color={colors.textSecondary} />
          </Pressable>
        </View>
      ) : null}
      <View style={[styles.inputBar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
        <TextInput
          value={text}
          onChangeText={(t) => setText(t.slice(0, 1000))}
          placeholder="Votre message"
          placeholderTextColor={colors.textMuted}
          style={styles.input}
          multiline
          accessibilityLabel="Votre message"
        />
        <Pressable
          onPress={send}
          disabled={!text.trim() || sending}
          style={({ pressed }) => [styles.send, (!text.trim() || sending) && { opacity: 0.4 }, pressed && { opacity: 0.7 }]}
          accessibilityRole="button"
          accessibilityLabel="Envoyer"
        >
          {sending ? <ActivityIndicator size="small" color={colors.white} /> : <Send size={19} color={colors.white} strokeWidth={2} />}
        </Pressable>
      </View>
      {safety.sheets}
      <ReportSheet
        visible={!!reported}
        onClose={() => setReported(null)}
        title="Signaler ce message"
        subject={{ target: 'message', conversationId: id, messageId: reported?.id, label: reported?.body.slice(0, 140) }}
        blockLabel={isSeller ? 'Bloquer ce client' : 'Bloquer cette boutique'}
        onBlock={() => {
          setReported(null);
          setTimeout(safety.openBlock, 380);
        }}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  productCard: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: spacing.screen, marginBottom: 8, padding: 10, borderRadius: radii.lg, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  productLink: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  productImage: { width: 52, height: 52, borderRadius: radii.sm, backgroundColor: colors.placeholder },
  productKicker: { fontFamily: fonts.semibold, fontSize: 11, letterSpacing: 0.6, color: colors.caramel },
  productName: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  productPrice: { fontFamily: fonts.medium, fontSize: 12.5, color: colors.textSecondary },
  screen: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: spacing.screen, paddingBottom: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  title: { fontFamily: fonts.bold, fontSize: 17, color: colors.text },
  subtitle: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.textSecondary, marginTop: 1 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 40 },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.backgroundAlt, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontFamily: fonts.bold, fontSize: 18, color: colors.text, textAlign: 'center' },
  emptyText: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.textSecondary, textAlign: 'center' },
  day: { alignSelf: 'center', fontFamily: fonts.medium, fontSize: 12, color: colors.textSecondary, marginVertical: 10, textTransform: 'capitalize' },
  bubble: { maxWidth: '82%', paddingHorizontal: 14, paddingTop: 9, paddingBottom: 7, borderRadius: 18, gap: 3 },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.accentFill, borderBottomRightRadius: 6 },
  theirs: { alignSelf: 'flex-start', backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, borderBottomLeftRadius: 6 },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21, color: colors.text },
  hour: { alignSelf: 'flex-end', fontFamily: fonts.regular, fontSize: 11, color: colors.textSecondary },
  error: { marginHorizontal: spacing.screen, marginBottom: 6, padding: 10, borderRadius: radii.md, backgroundColor: colors.tint, fontFamily: fonts.medium, fontSize: 13, color: colors.chocolate },
  inputBar: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, paddingHorizontal: spacing.screen, paddingTop: 10, backgroundColor: colors.background, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  input: { flex: 1, minHeight: 46, maxHeight: 120, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 23, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, fontFamily: fonts.regular, fontSize: 15, color: colors.text },
  hiddenBubble: { backgroundColor: colors.backgroundAlt, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  hiddenText: { fontStyle: 'italic', color: colors.textSecondary },
  warning: { alignSelf: 'flex-start', maxWidth: '88%', marginTop: 4, padding: 11, gap: 5, borderRadius: radii.md, backgroundColor: colors.dangerBg, borderWidth: 1, borderColor: colors.promo },
  warningHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  warningTitle: { fontFamily: fonts.bold, fontSize: 13.5, color: colors.promo },
  warningText: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: colors.text },
  warningLinks: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 2 },
  warningLink: { fontFamily: fonts.semibold, fontSize: 13, color: colors.promo, textDecorationLine: 'underline' },
  warningReport: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 28 },
  send: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.accentFill, alignItems: 'center', justifyContent: 'center' },
});
