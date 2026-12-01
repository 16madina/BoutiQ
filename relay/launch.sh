#!/bin/bash
# Relais FeexPay (BoutiQ et Kotiz) pour les envois d'argent (payouts).
# FeexPay n'accepte les payouts que depuis des IP autorisées ; ce serveur a une IP fixe (Static IP Lightsail).
# Il ne relaie QUE /api/payouts/*, et seulement si l'en-tête X-Kotiz-Relay porte le bon secret.
# Script de démarrage Lightsail : remplacer __SECRET__ par le secret partagé (aussi mis dans Supabase : FEEXPAY_RELAY_SECRET).
set -e
SECRET="__SECRET__"
apt-get update -y
apt-get install -y caddy curl
cat > /usr/local/bin/kotiz-relay-config <<SCRIPT
#!/bin/bash
# Nom de domaine dérivé de l'IP publique (sslip.io) pour obtenir un certificat HTTPS automatiquement.
IP=\$(curl -s https://checkip.amazonaws.com | tr -d '[:space:]')
DOMAIN="\$(echo \$IP | tr . -).sslip.io"
cat > /etc/caddy/Caddyfile <<CADDY
\$DOMAIN {
	@relay {
		path /api/payouts/*
		header X-Kotiz-Relay $SECRET
	}
	handle @relay {
		request_header -X-Kotiz-Relay
		reverse_proxy https://api-v2.feexpay.me {
			header_up Host api-v2.feexpay.me
		}
	}
	handle /health {
		respond "ok \$IP" 200
	}
	respond 403
}
CADDY
SCRIPT
chmod +x /usr/local/bin/kotiz-relay-config
# À chaque démarrage, on régénère la config (l'IP fixe est attachée après la création du serveur).
mkdir -p /etc/systemd/system/caddy.service.d
cat > /etc/systemd/system/caddy.service.d/kotiz.conf <<UNIT
[Unit]
StartLimitIntervalSec=0
[Service]
# « + » : exécuté en root (le service caddy tourne sous un compte limité qui ne peut pas écrire /etc/caddy).
ExecStartPre=+/usr/local/bin/kotiz-relay-config
# Redémarre tout seul 10 secondes après une panne (sans limite de tentatives).
Restart=on-failure
RestartSec=10
UNIT
systemctl daemon-reload
systemctl enable caddy
systemctl restart caddy
