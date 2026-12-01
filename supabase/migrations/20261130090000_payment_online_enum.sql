-- Paiement en ligne (FeexPay) : nouveau mode de paiement d'une commande.
-- Seul dans sa migration : une nouvelle valeur d'énumération ne peut pas servir dans la même transaction.
alter type public.payment_method add value if not exists 'online';
