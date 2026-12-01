# Relais FeexPay

FeexPay n'accepte les **retraits** (payouts) que depuis des adresses IP déclarées dans son tableau de bord (menu « IP List »).
Supabase n'a pas d'adresse fixe : les retraits passent donc par un petit serveur Lightsail à IP fixe, le relais.
Les **paiements des clients** ne passent pas par le relais.

## Ce qui protège les retraits

- **Redémarrage automatique** : le relais repart tout seul 10 secondes après une panne (`Restart=on-failure`, déjà dans `launch.sh`).
- **File d'attente** : si aucun relais ne répond, le retrait reste « en attente d'envoi » (l'argent reste réservé) et repart tout seul.
- **Surveillance toutes les 5 minutes** (tâche `feexpay-watch` dans Supabase) : relance les retraits en attente, suit les envois,
  et envoie une notification à la modération si le relais ne répond plus depuis 10 minutes, ou si des retraits attendent depuis 30 minutes.
- **Anti-doublon** : chaque retrait est envoyé avec la clé `Idempotency-Key` = identifiant du retrait. Le renvoyer ne paie jamais deux fois.
- **Relais de secours** (facultatif) : un deuxième serveur, utilisé automatiquement si le premier ne répond pas.

## Réglages Supabase (Edge Functions → Secrets)

| Nom | Valeur |
|---|---|
| `FEEXPAY_RELAY_URL` | `https://3-98-166-221.sslip.io` (relais principal `kotiz-relay`) |
| `FEEXPAY_RELAY_SECRET` | le secret partagé (le même que dans Kotiz) |
| `FEEXPAY_RELAY_URL_2` | adresse du relais de secours, par ex. `https://1-2-3-4.sslip.io` (facultatif) |
| `FEEXPAY_RELAY_SECRET_2` | secret du relais de secours (facultatif : sinon le même que le principal) |

## Créer le relais de secours (environ 5 $ par mois)

1. Lightsail → **Create instance** → Linux → **Ubuntu**, plan le moins cher, **dans une autre région** que le premier (par ex. Paris ou Virginie).
2. Dans « Launch script », coller `launch.sh` en remplaçant `__SECRET__` par le secret partagé.
3. Networking → **Create static IP** et l'attacher au serveur. Ajouter les règles de pare-feu **HTTP** et **HTTPS** (Anywhere IPv4).
4. Redémarrer le serveur une fois (pour que le relais prenne l'IP fixe). Vérifier : `https://<ip-avec-des-tirets>.sslip.io/health` répond « ok ».
5. FeexPay → **IP List** : ajouter la nouvelle IP fixe.
6. Supabase → Secrets : ajouter `FEEXPAY_RELAY_URL_2`.

## Relais déjà installé : activer le redémarrage automatique

Dans le terminal du serveur (Lightsail → bouton `>_`) :

```bash
printf '[Unit]\nStartLimitIntervalSec=0\n[Service]\nRestart=on-failure\nRestartSec=10\n' | sudo tee /etc/systemd/system/caddy.service.d/restart.conf && sudo systemctl daemon-reload
```
