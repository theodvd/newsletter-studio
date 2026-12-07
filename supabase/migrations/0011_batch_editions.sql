-- ============================================================================
-- 0011 : éditions préparées en mode Batch
-- ============================================================================
-- Contexte
--   Une édition coûte surtout en tokens de sortie (réflexion comprise). L'API
--   Message Batches d'Anthropic les facture à moitié prix, contre un résultat
--   asynchrone (souvent en moins d'une heure, 24 h au plus). Le moteur soumet
--   donc l'édition `ENGINE_BATCH_LEAD_MINUTES` avant son heure d'envoi (180
--   par défaut), puis la relève à l'heure dite. Si le batch n'a pas fini, il
--   est annulé et l'édition part par l'appel direct, au plein tarif.
--
--   Cette table garde, entre les deux moments, une ligne par envoi prévu :
--     - `occurrence` : l'heure d'envoi prévue par le cron ;
--     - `status` :
--         pending    ligne réservée, batch en cours de soumission ;
--         submitted  batch soumis, `batch_id` renseigné ;
--         sync       pas de batch pour cet envoi (fournisseur non Anthropic,
--                    pas de clé, pas d'article frais, erreur de soumission) :
--                    l'appel direct partira à l'heure d'envoi ;
--         collected  résultat du batch relevé et livré ;
--         fallback   batch inutilisable à l'heure d'envoi, appel direct fait ;
--     - `design`, `articles` : ce que le modèle a reçu, pour livrer la réponse
--       avec le même template et vérifier les flux contre les mêmes articles.
--   L'unicité (subscription_id, occurrence) sert de verrou : deux ticks
--   concurrents ne soumettent jamais deux batchs pour le même envoi.
--
-- Sécurité : table strictement serveur-only, comme `conversations` (0009) :
--   RLS activé sans aucune politique, privilèges retirés à anon/authenticated.
--
-- Ordre de déploiement : SQL d'abord (cette migration), CODE ensuite.
--   Appliquer cette migration seule ne change rien : le code déployé
--   aujourd'hui ignore la table. Le nouveau code sans la table retombe sur
--   l'appel direct (lecture en erreur journalisée, aucun batch soumis).
-- ============================================================================

begin;

create table if not exists public.batch_editions (
  id              uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references public.subscriptions(id) on delete cascade,
  occurrence      timestamptz not null,
  status          text not null default 'pending'
                  check (status in ('pending', 'submitted', 'sync', 'collected', 'fallback')),
  batch_id        text,
  design          jsonb,
  articles        jsonb,
  reason          text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (subscription_id, occurrence)
);

create index if not exists batch_editions_occurrence_idx on public.batch_editions (occurrence desc);

alter table public.batch_editions enable row level security;
revoke all on public.batch_editions from anon, authenticated;

commit;
