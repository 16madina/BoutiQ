/**
 * Site uniquement : bouton officiel « Continuer avec Google » (Google Identity Services).
 * La fenêtre Google affiche « boutiq.pro » au lieu de l'adresse Supabase.
 * Le jeton reçu est vérifié par Supabase (signInWithIdToken / linkIdentity).
 */
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

import { GOOGLE_WEB_CLIENT_ID, makeNonce } from "@/api/nativeAuth";

type GoogleId = {
  initialize: (o: Record<string, unknown>) => void;
  renderButton: (el: HTMLElement, o: Record<string, unknown>) => void;
};
declare global {
  interface Window {
    google?: { accounts?: { id?: GoogleId } };
  }
}

let scriptPromise: Promise<void> | null = null;
function loadScript() {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "https://accounts.google.com/gsi/client";
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => {
        scriptPromise = null;
        reject(new Error("gsi"));
      };
      document.head.appendChild(s);
    });
  }
  return scriptPromise;
}

type Props = {
  /** Jeton Google + valeur d'origine du nonce, à donner à Supabase. */
  onCredential: (token: string, nonce: string) => void;
  /** Inscription sans la case 18 ans : le clic montre le message au lieu d'ouvrir Google. */
  blocked?: boolean;
  onBlockedPress?: () => void;
  busy?: boolean;
};

export function GoogleWebButton({
  onCredential,
  blocked,
  onBlockedPress,
  busy,
}: Props) {
  const host = useRef<HTMLElement | null>(null);
  const [width, setWidth] = useState(0);
  const [ready, setReady] = useState(false);
  const cb = useRef(onCredential);
  cb.current = onCredential;

  useEffect(() => {
    if (!width) return;
    let alive = true;
    (async () => {
      try {
        await loadScript();
        const { raw, hashed } = await makeNonce();
        const gid = window.google?.accounts?.id;
        const el = host.current;
        if (!alive || !gid || !el) return;
        gid.initialize({
          client_id: GOOGLE_WEB_CLIENT_ID,
          nonce: hashed,
          ux_mode: "popup",
          auto_select: false,
          itp_support: true,
          use_fedcm_for_button: true,
          callback: (res: { credential?: string }) => {
            if (res.credential) cb.current(res.credential, raw);
          },
        });
        el.innerHTML = "";
        gid.renderButton(el, {
          type: "standard",
          theme: "outline",
          size: "large",
          shape: "pill",
          text: "continue_with",
          logo_alignment: "left",
          locale: "fr",
          width: Math.min(400, Math.round(width)),
        });
        setReady(true);
      } catch {
        // Script Google bloqué (bloqueur de pub…) : le bouton reste vide, l'e-mail reste possible.
      }
    })();
    return () => {
      alive = false;
    };
  }, [width]);

  return (
    <View
      style={styles.wrap}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
    >
      <View
        ref={(n) => {
          host.current = n as unknown as HTMLElement | null;
        }}
        style={styles.host}
      />
      {!ready || busy ? (
        <View style={styles.cover} pointerEvents="none">
          <ActivityIndicator color="#2B1A10" />
        </View>
      ) : null}
      {blocked ? (
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onBlockedPress}
          accessibilityRole="button"
          accessibilityLabel="Continuer avec Google"
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignSelf: "stretch",
    minHeight: 44,
    justifyContent: "center",
    alignItems: "center",
  },
  host: { alignItems: "center", justifyContent: "center", minHeight: 44 },
  cover: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.6)",
    borderRadius: 999,
  },
});
