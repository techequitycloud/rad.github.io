---
title: "Préparation à la section 4 de l'ADP : gestion des données"
description: "Préparez la section 4 de l'examen Associate Data Practitioner (ADP) sur l'accès, le cycle de vie, la reprise et le chiffrement, avec des labs RAD pratiques sur Google Cloud."
---

<!-- translated-from: docs/certification/ADP_Section_4_Exploration_Guide.md @ ab01ef0f sha256:fde6e395ac13 -->

# Guide de préparation à la certification ADP : Section 4 — Gestion des données (~25 % de l'examen) {#adp-certification-preparation-guide-section-4--data-management-25-of-the-exam}

> 📚 **Guide d'examen officiel :** [Certification Associate Data Practitioner](https://cloud.google.com/learn/certification/data-practitioner) — vérifiez toujours la pondération des sections par rapport au guide d'examen Google Cloud actuel.

Ce guide couvre la section 4 de l'examen Associate Data Practitioner (ADP). Les objectifs 4.1 et 4.2 utilisent le profil **Data pipeline** de la [carte des labs](ADP_Certification_Guide.md), et les objectifs 4.3 et 4.4 utilisent le profil **Database protection**. Les commandes des objectifs 4.1 et 4.2 utilisent les variables de la tâche 1 du [lab Pipeline de données](https://docs.radmodules.dev/docs/labs/Data_Pipeline).

---

## 4.1 Configurer le contrôle des accès et la gouvernance {#41-configure-access-control-and-governance}

> ⏱ ~40 min · 💰 aucun · ⚙️ Nécessite : profil Data pipeline

**Pourquoi l'examen s'y intéresse** — La bonne réponse est presque toujours le plus petit rôle prédéfini, sur la plus petite ressource, pour un groupe ou un compte de service. Vous devez également distinguer deux autorisations BigQuery souvent confondues : l'exécution d'une requête et la lecture des données.

| Rôle | Accorde |
|---|---|
| `roles/bigquery.jobUser` | Exécuter des requêtes dans un projet. Aucun accès aux données |
| `roles/bigquery.dataViewer` | Lire les données et les métadonnées. Sur un dataset, limité à ce dataset |
| `roles/bigquery.dataEditor` | Lire et modifier des données |
| `roles/storage.objectViewer` | Lire des objets |
| `roles/storage.objectUser` | Lire, créer et supprimer des objets |

**Comment RAD l'implémente**

- Le pipeline possède son propre compte de service. Il peut lire le bucket et écrire dans les trois datasets, sans aucun autre accès aux données.
- L'agent de service Pub/Sub peut uniquement écrire dans le dataset `raw`.
- Les utilisateurs du groupe `analyst_emails` ne peuvent lire que `analytics`. Ses vues sont **autorisées** (authorised) sur les autres datasets, ce qui permet aux analystes de consulter les résultats sans accéder aux données brutes des clients.
- Le bucket utilise l'**accès unifié au niveau du bucket** et bloque l'accès public, de sorte que seul IAM détermine qui peut le lire.

**Essayez par vous-même**

1. Listez les entrées de contrôle des accès des datasets bruts et analytiques, puis comparez-les :

```bash
bq show --format=prettyjson "$PROJECT:$RAW"
bq show --format=prettyjson "$PROJECT:$ANALYTICS"
```

2. Vérifiez les paramètres du bucket :

```bash
gcloud storage buckets describe "gs://$BUCKET" \
  --format="yaml(uniform_bucket_level_access, public_access_prevention)"
```

3. Ajoutez un collègue au groupe `analyst_emails` avec le rôle **Update**, et attribuez-lui le rôle Utilisateur de job BigQuery (BigQuery Job User). Demandez-lui d'interroger `daily_sales`, puis `orders` dans le dataset géré (curated).
4. Vous saurez que cela a fonctionné lorsque la première requête réussira et que la seconde sera refusée.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Un analyste dispose du rôle Lecteur de données (Data Viewer) sur un dataset, mais obtient l'erreur « permission denied » lors de l'exécution d'une requête. Que manque-t-il ?</summary>

R : L'autorisation d'exécuter des jobs : `roles/bigquery.jobUser` sur le projet qui finance la requête. La lecture des données et l'exécution d'une requête sont deux autorisations distinctes.
</details>

<details>
<summary>Q2 : Pourquoi les rôles de base tels qu'Éditeur (Editor) constituent-ils un mauvais choix pour une équipe de data ?</summary>

R : Ils couvrent la quasi-totalité des services du projet, bien au-delà des besoins de l'équipe. Les rôles prédéfinis pour BigQuery et Cloud Storage n'accordent que l'accès strictement nécessaire et peuvent être appliqués à un seul dataset ou à un seul bucket.
</details>

**Au-delà des modules** — Étudiez **Analytics Hub**, qui fait désormais partie du partage BigQuery. Un éditeur publie un dataset et les abonnés l'interrogent directement sur place, sans duplication. C'est la solution idéale pour le partage avec de nombreuses équipes ou d'autres entreprises. Lisez également la documentation sur les URL signées (signed URLs), qui permettent d'accorder à un tiers un accès temporaire à un objet unique, ainsi que sur la sécurité au niveau des colonnes et des lignes dans BigQuery.

**⚠️ Piège d'examen** — Copier des données pour les partager. Les copies deviennent obsolètes et nécessitent leur propre gestion des accès. Privilégiez une vue autorisée au sein d'une même entreprise, et Analytics Hub entre entreprises.

---

## 4.2 Configurer la gestion du cycle de vie {#42-configure-lifecycle-management}

> ⏱ ~25 min · 💰 aucun · ⚙️ Nécessite : profil Data pipeline

**Pourquoi l'examen s'y intéresse** — Les questions décrivent un profil d'accès et une période de rétention, et demandent de déterminer la classe de stockage la moins coûteuse correspondante.

| Classe | Profil d'accès | Période de stockage minimale |
|---|---|---|
| Standard | Fréquent | Aucune |
| Nearline | Environ une fois par mois | 30 jours |
| Coldline | Environ une fois par trimestre | 90 jours |
| Archive | Moins d'une fois par an | 365 jours |

**Comment RAD l'implémente** — Les fichiers présents dans `landing/` sont transférés vers Nearline après `nearline_after_days` (valeur par défaut : `30`), et les fichiers de `temp/` sont supprimés au bout de 7 jours. Dans BigQuery, les partitions quotidiennes de `order_events` sont supprimées après `event_retention_days` (valeur par défaut : `90`).

**Essayez par vous-même**

1. Lisez les règles configurées sur le bucket :

```bash
gcloud storage buckets describe "gs://$BUCKET" --format="yaml(lifecycle_config)"
```

2. Modifiez `nearline_after_days` en `60` avec l'action **Update** et lisez à nouveau les règles.
3. Déterminez pourquoi la planification par défaut, qui lit `landing/` chaque jour, ferait de Nearline un mauvais choix pour un bucket volumineux. Nearline facture chaque lecture.
4. Vous savez que cela a fonctionné lorsque la règle affiche le nouvel âge et que vous pouvez nommer la classe que vous utiliseriez à la place.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Les fichiers d'audit doivent être conservés 7 ans et ne sont presque jamais lus. Quelle classe et quel contrôle supplémentaire empêchent une suppression anticipée ?</summary>

A : Archive, avec une **règle de conservation** sur le bucket, verrouillée si la règle ne doit pas pouvoir être raccourcie. Une règle de cycle de vie peut ensuite supprimer les fichiers au bout de 7 ans.
</details>

<details>
<summary>Q2 : Une table BigQuery n'a pas changé depuis quatre mois. Que devient son prix de stockage ?</summary>

A : Il diminue de moitié environ. Après 90 jours sans modification, une table ou une partition bascule automatiquement vers le stockage longue durée, sans perte de vitesse. Il n'est pas nécessaire de l'exporter pour faire des économies.
</details>

**Au-delà des modules** — Étudiez **Autoclass** (Cloud Storage choisit la classe de chaque objet en fonction de son utilisation), le versionnage d'objets, la suppression douce (soft delete) ainsi que l'expiration des tables et des partitions dans BigQuery.

**⚠️ Piège d'examen** — Périodes de stockage minimales. La suppression d'un objet Coldline après 30 jours reste facturée comme 90 jours. Pour les fichiers que vous supprimez rapidement, Standard est plus économique.

---

## 4.3 Identifier les stratégies de haute disponibilité et de reprise après sinistre pour les données dans Cloud Storage et Cloud SQL {#43-identify-high-availability-and-disaster-recovery-strategies-for-data-in-cloud-storage-and-cloud-sql}

> ⏱ ~60 min · 💰 faible ; plus élevé lorsque `REGIONAL` est actif · ⚙️ Requiert : Profil de protection de base de données

**Pourquoi l'examen s'y intéresse** — Chaque mécanisme répond à un type de panne spécifique. La **haute disponibilité** maintient le service en fonction lorsqu'une zone tombe en panne. Les **sauvegardes** et la **restauration à un instant dans le passé** permettent d'annuler les erreurs et les corruptions. Un **réplica inter-région** couvre la perte d'une région. Les questions décrivent la panne, la quantité de données pouvant être perdue (RPO) et le temps que peut prendre la reprise (RTO).

**Comment RAD l'implémente**

| Besoin | Dans `Services_GCP` |
|---|---|
| Sauvegardes quotidiennes automatisées | Actives, sept conservées ; la fenêtre commence à `postgres_backup_start_time` |
| Restauration à un instant dans le passé | Active, avec sept jours de journaux |
| Haute disponibilité | `postgres_database_availability_type = REGIONAL` ajoute une instance de secours dans une deuxième zone |
| Passage à l'échelle en lecture | `create_postgres_read_replica = true` ajoute un réplica |

Pour Cloud Storage, `data_location` dans `Data_Pipeline` choisit une région unique (par défaut `us-central1`) ou une multi-région telle que `US`.

**Essayez par vous-même**

1. Listez les sauvegardes et effectuez-en une manuellement :

```bash
gcloud sql backups list --instance=INSTANCE_NAME
gcloud sql backups create --instance=INSTANCE_NAME
```

2. Lisez les paramètres de protection :

```bash
gcloud sql instances describe INSTANCE_NAME \
  --format="yaml(settings.availabilityType, settings.backupConfiguration)"
```

3. Optionnel : définissez `postgres_database_availability_type` sur `REGIONAL`, lancez un basculement avec `gcloud sql instances failover INSTANCE_NAME`, et notez quelle zone dessert les requêtes avant et après. Remettez-le ensuite à `ZONAL`.
4. Vous savez que cela a fonctionné lorsque votre sauvegarde affiche `SUCCESSFUL` et que vous pouvez indiquer quel paramètre protège contre la suppression d'une table.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Quelqu'un a exécuté un DELETE sans WHERE il y a dix minutes sur une instance hautement disponible. Qu'est-ce qui sauve les données ?</summary>

A : La restauration à un instant dans le passé : clonez l'instance à un moment antérieur à la commande. La haute disponibilité n'aide pas, car l'instance de secours a reçu la même suppression.
</details>

<details>
<summary>Q2 : Les objets doivent survivre à la perte d'une région et être lus à partir de deux régions nommées. Quel type d'emplacement choisir ?</summary>

A : Région double (dual-region). Vous choisissez les deux régions, et la **réplication turbo** (turbo replication) peut être ajoutée pour un objectif de réplication de 15 minutes. Une multi-région survient également après une panne régionale, mais vous ne choisissez pas les régions exactes.
</details>

**Au-delà des modules** — Étudiez les réplicas de lecture inter-région et la manière d'en promouvoir un, l'export vers Cloud Storage pour des copies à long terme, ainsi que le service Backup and DR.

**⚠️ Piège d'examen** — Un réplica de lecture n'est ni une sauvegarde ni l'instance de secours pour la haute disponibilité. Il reproduit les erreurs en quelques secondes et ne prend pas le relais automatiquement.

---

## 4.4 Appliquer des mesures de sécurité et garantir la conformité aux réglementations sur la confidentialité des données {#44-apply-security-measures-and-ensure-compliance-with-data-privacy-regulations}

> ⏱ ~30 min · 💰 quelques centimes pour la clé · ⚙️ Requiert : Profil de protection de base de données avec `enable_cmek = true`

**Pourquoi l'examen s'y intéresse** — Vous choisissez qui contrôle la clé de chiffrement :

| Type de clé | Qui la gère | La choisir lorsque |
|---|---|---|
| Gérée par Google (GMEK) | Google, automatiquement | Aucune exigence particulière. C'est le comportement par défaut |
| Gérée par le client (CMEK) | Vous, dans Cloud KMS | Vous devez contrôler la rotation ou être capable de désactiver la clé |
| Fournie par le client (CSEK) | Vous, en dehors de Google Cloud, envoyée avec chaque requête | Vous devez détenir la clé vous-même ; Google ne la stocke pas |

Le **chiffrement au repos** protège les données stockées et est toujours actif. Le **chiffrement en transit** protège les données qui circulent sur un réseau, à l'aide de TLS.

**Comment RAD l'implémente** — `enable_cmek` crée une clé dans Cloud KMS et chiffre avec elle la base de données Cloud SQL ainsi que le dépôt d'images. Définissez-la lors du premier déploiement : Google fige la clé lorsqu'une base de données est créée, de sorte que le module refuse une modification ultérieure. La base de données n'accepte que les connexions chiffrées, ce qui couvre les données en transit. `Data_Pipeline` utilise des clés gérées par Google, ce qui vous permet de comparer les deux.

**Essayez par vous-même**

1. Trouvez la clé qui protège la base de données :

```bash
gcloud sql instances describe INSTANCE_NAME \
  --format="yaml(diskEncryptionConfiguration, settings.ipConfiguration.sslMode)"
```

2. Dans **Security > Key Management** (Sécurité > Gestion des clés), ouvrez la clé et consultez sa période de rotation ainsi que ses versions. Ne la désactivez pas pendant que la base de données est utilisée.
3. Vous savez que cela a fonctionné lorsque vous pouvez nommer la clé, sa prochaine date de rotation, et indiquer ce qui arriverait à la base de données si la clé était détruite.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Un régulateur exige qu'une entreprise puisse rendre ses données illisibles immédiatement, sans les supprimer. Quel type de clé choisir ?</summary>

A : CMEK. La désactivation de la clé dans Cloud KMS rend inaccessibles les données chiffrées avec celle-ci, et son réarmement les rétablit. Avec les clés gérées par Google, l'entreprise ne dispose pas d'un tel contrôle.
</details>

<details>
<summary>Q2 : L'activation de CMEK chiffre-t-elle les données qui ne l'étaient pas auparavant ?</summary>

R : Non. Google Cloud chiffre toujours les données stockées. CMEK modifie la personne qui contrôle la clé, pas le fait que les données soient chiffrées.
</details>

**Au-delà des modules** — Étudiez la structure de Cloud KMS (trousseaux de clés, clés, versions, rotation), Cloud HSM, **Sensitive Data Protection** pour la recherche et le masquage des données personnelles, et la façon dont le choix de la région prend en charge les règles de souveraineté des données.

**⚠️ Piège d'examen** — Choisir CSEK parce que cela semble être l'option la plus sûre. Seuls Cloud Storage et Compute Engine la prennent en charge, et la perte d'une clé entraîne la perte des données. Sauf si la question indique que Google ne doit pas stocker la clé, CMEK est la bonne réponse.
