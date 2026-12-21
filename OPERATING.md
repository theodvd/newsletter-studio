# Exploitation

Ce que vous pouvez régler sans toucher au code, une fois l'application en place.

## Les deux consoles

| Quoi | Où |
|---|---|
| Base de données : comptes, veilles, historique | Le Table Editor de votre projet Supabase |
| Journal du moteur | `docker logs` du conteneur, filtré sur `[engine]` |

## Vérifier que le moteur tourne

Le moteur n'a pas d'interface : il s'exécute quand le cron appelle son
déclencheur. Trois façons de contrôler qu'il va bien.

```bash
# 1. Appeler le déclencheur à la main
curl -H "Authorization: Bearer $CRON_SECRET" https://votre-app/api/cron/tick
# → {"checked":2,"due":0,"outcomes":[]}

# 2. Lire le journal du cron
tail -f /var/log/newsletter-tick.log

# 3. Regarder les exécutions applicatives
docker logs newsletter-studio --since 1h 2>&1 | grep '\[engine\]'
```

`checked` est le nombre de veilles actives, `due` celles dont l'échéance vient
de passer. Un `due` à zéro est normal la plupart du temps : les veilles ne
partent qu'à leur heure.

## Modifier une veille

Table **`subscriptions`** :

- `profile_prompt` : le profil qui personnalise chaque édition. C'est de loin le
  réglage le plus déterminant sur la qualité du résultat.
- `frequency_cron` : la cadence, interprétée dans le fuseau `ENGINE_TIMEZONE`.
  Le format accepté est volontairement étroit (minute et heures fixes, jours de
  semaine en liste ou plages), avec un plafond de 14 envois par semaine.
- `status` : préférez les boutons Pause du tableau de bord.
- `tone`, `language` : le ton et la langue de rédaction.

Table **`sources`** : ajouter ou retirer des sources
(`subscription_id`, `url`, `feed_url` si c'est un flux, `type` = `rss` ou
`scrape`, `validation_status` = `valid`).

Le destinataire d'un digest email n'est pas modifiable : il est résolu depuis
l'adresse du compte au moment de l'envoi. C'est délibéré, cela évite que
l'application serve de relais d'emails vers des tiers.

### Réglages d'opérateur (SQL uniquement)

Trois colonnes de `subscriptions` ne sont modifiables que par SQL, jamais
depuis l'application (voir `0010_growfin.sql`) :

- `model`, `effort` : le modèle et l'effort de raisonnement propres à la
  veille (sinon `ENGINE_MODEL` et l'effort par défaut du modèle).
- `brevo_list_id` : envoie l'édition en campagne Brevo à cette liste, avec
  lien de désinscription, au lieu de l'adresse du compte. Ne fonctionne que
  si le propriétaire figure dans `ENGINE_LIST_SEND_USER_IDS` : c'est ce qui
  permet à l'hébergeur de faire tourner sa propre newsletter sur le moteur
  sans ouvrir l'envoi en masse aux autres comptes.

Quand une édition échoue, l'opérateur reçoit un email (`ENGINE_ALERT_EMAIL`).

## Historique et doublons

- **`deliveries`** : une ligne par édition, avec son statut, les articles
  retenus, l'édition complète et sa ligne de mémoire. C'est là qu'on lit
  pourquoi un envoi a échoué. Les 5 dernières éditions réussies sont résumées
  dans le prompt de la suivante, pour qu'elle ne reprenne ni les mêmes sujets
  ni les mêmes anecdotes.
- **`delivered_items`** : les articles déjà envoyés, c'est la mémoire
  anti-doublons. Pour rejouer un envoi avec le même contenu, supprimer les
  lignes de la veille concernée.

## Ajuster le style des éditions

Le prompt vit dans `src/lib/engine/prompt.ts` : structure de sortie, nombre
d'articles, règles de rédaction. Les éléments propres à chaque utilisateur
(profil, ton, langue) viennent de la table `subscriptions`.

Le prompt de l'agent d'onboarding est dans `src/lib/agent/system-prompt.ts`.

## Coûts

L'hébergeur ne paie que les conversations d'onboarding, bornées par
`onboardingCapUsd` dans `src/lib/plan.ts`. Les éditions sont facturées à chaque
utilisateur par son propre fournisseur.

### Mode Batch : les éditions à moitié prix

Une édition coûte surtout en tokens de sortie, réflexion comprise. Pour les
clés Anthropic, le moteur passe par l'API Message Batches, qui facture tous
les tokens à 50 % contre un résultat asynchrone (souvent moins d'une heure,
24 h au plus) :

1. `ENGINE_BATCH_LEAD_MINUTES` avant l'heure d'envoi (180 par défaut), le
   tick prépare l'édition (sources, filtre, prompt) et la soumet. Le design
   et les articles sont gardés dans `batch_editions` (`0011_batch_editions.sql`).
2. À l'heure d'envoi, le tick relève le batch et livre sa réponse. S'il n'a
   pas fini, il est annulé et l'édition part par l'appel direct, au plein
   tarif. Elle part donc toujours à l'heure.

Conséquence assumée : les articles parus pendant ces 3 h partent à l'édition
suivante. Les clés compatibles OpenAI restent sur l'appel direct. Un souci à
la soumission (pas de clé, pas d'article frais, API indisponible) n'écrit ni
delivery ni alerte : l'envoi repasse sur l'appel direct, qui signalera l'échec
s'il persiste. `ENGINE_BATCH_LEAD_MINUTES=0` coupe le mode.

Pour suivre : `select subscription_id, occurrence, status, reason from
batch_editions order by occurrence desc limit 20;` (`fallback` = batch pas
utilisable à l'heure, `sync` = pas de batch pour cet envoi).

`ENGINE_FALLBACK_API_KEY` permet de faire tourner des veilles sans clé
personnelle, aux frais de l'hébergeur. Laisser cette variable vide impose le
BYOK à tout le monde.

## Pièges connus

- **Déployer le SQL avant le code** casse l'application : les colonnes
  verrouillées ne sont plus accessibles aux écritures du client. L'ordre est
  toujours code, déploiement, puis SQL.
- **Changer `normalizeUrl`** invalide tout l'historique de déduplication déjà
  stocké, et provoque une vague de doublons.
- **L'expéditeur Brevo doit être validé** chez Brevo, sinon tous les envois
  échouent avec une erreur peu parlante.
