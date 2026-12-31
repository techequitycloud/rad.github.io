---
title: "Hoppscotch sur Google Cloud Run"
description: "Référence de configuration pour déployer Hoppscotch sur Google Cloud Run avec le module RAD — variables, architecture, mise en réseau et exploitation."
---

<!-- translated-from: docs/modules/Hoppscotch_CloudRun.md @ 2ea88681 sha256:754ae1508696 -->

# Hoppscotch sur Google Cloud Run {#hoppscotch-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Hoppscotch_CloudRun.png" alt="Hoppscotch sur Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Hoppscotch est une plateforme de développement d'API open-source de type Postman pour concevoir, envoyer et inspecter des requêtes HTTP, GraphQL et WebSocket directement depuis le navigateur. Ce module déploie le **frontend Hoppscotch auto-hébergé** sous forme d'application monopage (SPA) sans état sur **Cloud Run v2**, au-dessus de la fondation [App_CloudRun](App_CloudRun.md) qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Hoppscotch et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toute application Cloud Run — identité du service, trafic entrant et répartition de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide de la fondation App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce qu'Hoppscotch coûte sur RAD, et comparaison {#what-hoppscotch-costs-on-rad-and-how-that-compares}

**Hoppscotch sur le module Cloud Run de RAD coûte environ 17 $ par mois dans votre propre projet, plus des frais de module de 40 crédits (4 $) une seule fois par déploiement, sans licence par utilisateur.** Si vous n'en avez besoin que de temps en temps, consultez la section « Mettre en pause gratuitement » ci-dessous pour cesser de payer sans perdre votre configuration. Hoppscotch est également disponible en tant que module GKE ; GKE coûte plus cher ici (environ 24 $/mois) car il ajoute un cluster partagé. Cloud Run est donc le choix le plus économique, sauf si vous exécutez déjà un cluster Autopilot pour d'autres applications.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD |
|---|---|---|
| Frais de module, une seule fois par déploiement | 40 crédits (4,00 $) | 36 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois civils UTC) gratuites puis 2 crédits chacune, aucun frais en cas de suppression ou de build échoué (jusqu'à 10 builds échoués par jour UTC). Les sessions de lab et les projets clients constituent une exception : la durée de leur build est toujours facturée à la minute | Identique |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **16,78 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Comptabilisé en crédits à l'heure ; RAD publie **16 crédits par jour**, soit environ 480 par mois (environ 48 $ au tarif de recharge) |
| Propriété | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet avec des garde-fous, des quotas et des alertes de budget ; vous disposez d'un accès à la console et un solde minimal acheté est maintenu en réserve |

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quels qu'ils soient : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins avec un abonnement. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet ; par conséquent, une deuxième application n'ajoute pas de deuxième base de données.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, tarifs publics Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Cloud Run, 1 vCPU / 0,5 Go (scaleToZero) | 10,78 $ |
| Cloud NAT et réseau | 5,00 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ |
| **Total** | **environ 16,78 $** |

### Comparaison {#how-it-compares}

- Aucune solution SaaS officielle hébergée n'existe pour le frontend Hoppscotch auto-hébergé afin de servir de point de comparaison — les offres cloud propres de Postman constituent un produit différent et fermé. La comparaison honnête est donc celle d'un serveur nu (bare server).
- Le frontend d'Hoppscotch est léger (1 vCPU, 0,5 Go), de sorte que même un palier de VPS moins cher ou plus petit que ceux ci-dessous pourrait l'exécuter ; à titre de référence, un droplet Hetzner CPX22 ou DigitalOcean 2 vCPU / 4 Go coûte environ 24 $/mois et une instance GCP Compute Engine e2-standard-2 environ 49 $/mois.
- Ce que RAD apporte par rapport à un VPS nu, c'est la gestion des certificats TLS, l'accès sécurisé par IAM, Secret Manager et la surveillance — ce module ne comporte aucune base de données à patcher, l'écart réside donc principalement dans l'identité et l'observabilité plutôt que dans l'administration de bases de données.

### Mettre en pause gratuitement : supprimer un projet géré par RAD, le restaurer lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Hoppscotch s'exécute dans un projet géré par RAD et que vous prévoyez d'y revenir — entre deux cours, lors d'une accalmie saisonnière, ou tout simplement si vous ne savez pas encore si vous en aurez besoin le mois prochain —, c'est la meilleure option, et elle ne coûte presque rien.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront exploitables après leur restauration. Par conséquent, la restauration ne peut pas être considérée comme une méthode fiable pour récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet : il s'agit de la suppression douce (soft delete) récupérable de 30 jours propre à Google. Contrairement à la suppression d'Hoppscotch en tant que module isolé, cela ne supprime pas le service Cloud Run, le réseau et le stockage un par un — l'ensemble du projet s'arrête simplement et aucun frais n'est généré pendant son inactivité, la facturation étant déjà dissociée.

La restauration, réalisable dans un délai de 30 jours et uniquement par le propriétaire du projet, demande à Google d'annuler la suppression du projet et de rattacher son compte de facturation, puis vous invite à exécuter un Update sur chaque déploiement pour confirmer que tout est revenu. Étant donné qu'aucun élément n'a été détruit individuellement, cette mise à jour (Update) retrouve les mêmes ressources déjà présentes : il s'agit d'une vérification et non d'une reconstruction, et une mise à jour ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.

Conditions requises : vous devez être propriétaire du projet (et non d'un projet pour lequel RAD gère uniquement la facturation), vous devez effectuer vous-même la restauration dans les 30 jours (passé ce délai, Google supprime définitivement le projet) et la restauration est assimilée à la création d'un nouveau projet. Par conséquent, votre solde de crédits achetés doit toujours atteindre le seuil minimal du palier (les 100 crédits du palier sandbox utilisé par la plupart conviennent). Selon Google, la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.

Un inconvénient notable : les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du projet, et ce bucket conserve les objets supprimés pendant seulement 7 jours (suppression douce de Cloud Storage, telle que configurée par le module). Ne comptez donc pas dessus une fois que vous supprimez le projet, même si le projet lui-même reste récupérable pendant 30 jours. Hoppscotch conserve une quantité minime d'état côté serveur (les collections et les environnements résident principalement dans le navigateur), de sorte qu'en cas d'installation par défaut, il y a très peu de risques de perte.

### Payer uniquement pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois la période de 30 jours susmentionnée écoulée, la solution de repli consiste à supprimer complètement Hoppscotch et à le redéployer ultérieurement.

- **Coût d'un redéveloppement :** à nouveau les frais de module (les builds sont inclus) — les frais de module indiqués ci-dessus.
- **Quand est-ce intéressant :** la suppression permet de faire des économies uniquement si Hoppscotch devait autrement rester inutilisé pendant environ 8 jours ou plus dans votre propre projet (environ 14 jours ou plus dans un projet géré par RAD). Hoppscotch ne dispose d'aucune base de données ni de machine virtuelle partagée, de sorte que sa suppression supprime à elle seule l'intégralité de son coût de fonctionnement.
- **Conservez vos données au préalable.** Les sauvegardes nocturnes sont écrites dans un bucket situé à l'intérieur du déploiement, et ce bucket est supprimé en même temps que lui — copiez la dernière sauvegarde vers l'extérieur (sur Google Drive ou dans un bucket que vous conservez) avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur lance une session pour une classe. Chaque participant dispose de l'application dans son propre projet Google Cloud pendant une durée de 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour son propre compte. Tout est supprimé à la fin de la session et les crédits non utilisés sont restitués au formateur.
- **Environnements gérés, pour le conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le solde du portefeuille s'épuise, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de facture inattendue. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.
- Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou paiement mobile.

**Sources (8 octobre 2026) :** Tarifs publics Google Cloud issus de l'API Cloud Billing Catalog ; frais RAD et estimation des crédits journaliers sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Google Cloud : supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour le mécanisme de pause et de restauration. Les tarifs sont sujets à modification ; vérifiez chaque source avant de vous fier à un montant.

---

## 1. Vue d'ensemble {#1-overview}

Hoppscotch s'exécute sous la forme d'une application web monopage statique (servie par Caddy) dans un conteneur sur Cloud Run v2. Elle est délibérément **sans état** — pas de base de données, pas de cache, pas de stockage persistant — de sorte que le déploiement relie un petit ensemble de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | Cloud Run v2 | Conteneur SPA statique sur le port 3000 ; 1 vCPU / 512 Mio par défaut ; mise à l'échelle à zéro (scale-to-zero) |
| Image de conteneur | Artifact Registry + Cloud Build | Build personnalisé léger `FROM hoppscotch/hoppscotch-frontend`, tag mis en miroir dans Artifact Registry |
| Trafic entrant (Ingress) | URL Cloud Run / Cloud Load Balancing | URL par défaut `run.app` ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |
| Secrets | Secret Manager | **Aucun spécifique à l'application** — Hoppscotch ne nécessite aucun secret |
| Observabilité | Cloud Logging & Monitoring | Journaux de conteneurs, métriques, test de disponibilité et alertes optionnels |

Services délibérément **non** utilisés : **Cloud SQL** (`database_type = "NONE"`), **Cloud Storage** (aucun bucket) et **Redis** (désactivé par défaut ; le frontend statique ne dispose d'aucun mécanisme de limitation de débit ou de file d'attente côté serveur à prendre en charge).

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Aucune base de données, jamais.** `database_type = "NONE"` et `enable_cloudsql_volume = false`. Hoppscotch conserve toutes ses collections, environnements et historiques dans le **stockage local du navigateur**, ce qui évite toute gestion d'état côté serveur. Définir un type de base de données ne ferait que gaspiller de l'argent sur une instance Cloud SQL inactive — la variante GKE va même jusqu'à bloquer cette configuration lors de la planification (plan).
- **L'utilisation d'une image exclusivement frontend est intentionnelle.** L'image tout-en-un `hoppscotch/hoppscotch` intègre un backend NestJS qui `exit(1)` sans `DATABASE_URL`. Ce module utilise `hoppscotch/hoppscotch-frontend`, qui sert la SPA sur le port 3000 sans aucun prérequis de backend.
- **`HOPPSCOTCH_VERSION`, et non `APP_VERSION`, épingle l'image.** Un build personnalisé définit un argument (ARG) `HOPPSCOTCH_VERSION` spécifique à l'application afin que la valeur injectée par la Fondation `APP_VERSION` n'écrase pas le tag ; `application_version = "latest"` résout vers un tag épinglé et validé au moment du build.
- **La mise à l'échelle à zéro (scale-to-zero) est activée par défaut** (`min_instance_count = 0`). La première requête après une période d'inactivité entraîne un démarrage à froid (cold start) de quelques secondes. L'application étant une SPA statique ne nécessitant aucun travail de pré-chauffage, ces démarrages à froid coûtent peu ; définissez `min_instance_count = 1` uniquement si vous souhaitez éliminer cette latence sur la première requête.
- **Facturation basée sur les requêtes par défaut** (`cpu_always_allocated = false`). Hoppscotch n'effectue aucun travail d'arrière-plan en interne, de sorte que le processeur n'est facturé que pendant le traitement d'une requête.
- **Ingress public par défaut.** `ingress_settings = "all"` expose l'URL `run.app`. Activez IAP pour exiger une connexion Google pour les déploiements internes ou réservés à l'organisation.
- **Aucun secret ni bucket de stockage** n'est provisionné par ce module.

---

## 2. Services Google Cloud et méthodes d'exploration {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms des services et des ressources sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — Le service Hoppscotch {#a-cloud-run--the-hoppscotch-service}

Hoppscotch s'exécute en tant que service Cloud Run v2 qui s'adapte automatiquement en fonction de la charge de requêtes entre les nombres d'instances minimum (`0`) et maximum. Chaque déploiement crée une révision immuable ; le trafic peut être réparti entre les révisions pour des déploiements progressifs en toute sécurité. Le conteneur écoute sur le **port 3000** et répond à `GET /` en affichant l'interface utilisateur de l'application (HTTP 200).

- **Console :** Cloud Run → sélectionner le service pour accéder aux révisions, au trafic, aux journaux et aux métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION" \
    --filter="metadata.name~hoppscotch"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  # Confirm the injected port and env of the live revision:
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].ports,spec.template.spec.containers[0].env)'
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour en savoir plus sur la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Image de conteneur — Artifact Registry et Cloud Build {#b-container-image--artifact-registry--cloud-build}

Puisque `container_image_source = "custom"`, l'image est construite par Cloud Build à partir de la version allégée `Dockerfile` (`FROM hoppscotch/hoppscotch-frontend:${HOPPSCOTCH_VERSION}`) et poussée vers Artifact Registry (la mise en miroir des images est activée par défaut pour éviter les limites de taux de Docker Hub).

- **Console :** Artifact Registry → Dépôts (Repositories) ; Cloud Build → Historique (History).
- **CLI :**
  ```bash
  gcloud builds list --project "$PROJECT" --region "$REGION" --limit 5
  gcloud artifacts docker images list \
    "$REGION-docker.pkg.dev/$PROJECT/<repo>" --project "$PROJECT" \
    --include-tags --filter="package~hoppscotch"
  ```

Le nom du dépôt et l'URI de l'image se trouvent dans les [Sorties](#5-outputs) (`artifact_registry_repository`, `container_image`).

### C. Secret Manager {#c-secret-manager}

Hoppscotch ne provisionne **aucun secret d'application** — `secret_ids` est vide. Vous pouvez toujours mapper vos propres références de variables d'environnement vers des secrets via `secret_environment_variables` si vous étendez le déploiement, mais rien n'est requis.

- **Console :** Sécurité (Security) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~hoppscotch"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les détails relatifs à l'injection et à la rotation des secrets.

### D. Réseau et trafic entrant (Ingress) {#d-networking--ingress}

Le service est accessible par défaut via son URL `run.app` (`ingress_settings = "all"`). Un équilibreur de charge HTTPS externe associé à un domaine personnalisé, Cloud CDN et Cloud Armor peut être superposé ; les paramètres d'ingress et le contrôle de sortie VPC (VPC egress) gèrent la connectivité.

- **Console :** Cloud Run (URL du service) ; Services réseau (Network services) → Répartition de charge (Load balancing).
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md).

### E. Cloud Logging et Monitoring {#e-cloud-logging--monitoring}

Les journaux du conteneur sont acheminés vers Cloud Logging ; les métriques Cloud Run alimentent Cloud Monitoring, avec des tests de disponibilité (uptime checks) et des politiques d'alerte optionnels. Un test de disponibilité ciblant `/` confirme que la SPA répond correctement.

- **Console :** Journaux (Logging) → Explorateur de journaux (Logs Explorer) ; Surveillance (Monitoring) → Tableaux de bord (Dashboards) / Alertes (Alerting).
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Hoppscotch {#3-hoppscotch-application-behaviour}

- **Aucune configuration de base de données au premier déploiement.** Il n'y a pas de job `db-init`, pas d'instance Cloud SQL et pas de schéma. Le conteneur sert immédiatement un bundle statique.
- **Aucune persistance côté serveur.** Les collections, les environnements, l'historique des requêtes et les paramètres résident dans le **stockage local du navigateur** sur la machine de chaque utilisateur. Le redéploiement, la mise à l'échelle à zéro ou le déploiement d'une nouvelle révision n'entraînent aucune perte de données utilisateur, puisqu'aucune donnée n'est stockée sur le serveur.
- **Aucune clé immuable.** En l'absence de secrets et de base de données, il n'y a aucun élément cryptographique susceptible de corrompre les données stockées en cas de modification. Les rotations ne posent aucun problème.
- **Chemin de santé (Health path).** Les sondes de démarrage et de vivacité ciblent la racine `/`, qui renvoie l'interface utilisateur de l'application (HTTP 200) dès que Caddy lie le port 3000 — généralement en quelques secondes. Une sonde en échec indique presque toujours que le tag de l'image est invalide, et non qu'un backend est inaccessible.
- **Aucun compte administrateur au premier lancement.** Le frontend auto-hébergé ne dispose d'aucune gestion propre des connexions ou des utilisateurs ; ouvrez l'URL et commencez à créer des requêtes. (Les espaces de travail d'équipe, qui nécessitent le backend et la base de données, sont délibérément hors du périmètre de ce module.)
- **Mise à l'échelle sans contrainte.** En l'absence de file d'attente ou de base de données partagée, un nombre quelconque d'instances peut s'exécuter de manière indépendante — augmentez `max_instance_count` en toute liberté comme plafond de coût/débit.
- **Vérifier la révision en cours d'exécution :**
  ```bash
  gcloud run services describe <service-name> \
    --region "$REGION" --project "$PROJECT" --format='value(status.url)'
  curl -sS -o /dev/null -w '%{http_code}\n' "$(gcloud run services describe <service-name> \
    --region "$REGION" --format='value(status.url)')/"
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement de la même manière que sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Hoppscotch sont répertoriés ; tous les autres paramètres sont hérités de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `hoppscotch` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `display_name` | `Hoppscotch` | Nom explicite affiché dans la console. |
| `application_version` | `latest` | Tag de l'image Hoppscotch ; `latest` résout vers un tag `hoppscotch-frontend` épinglé et validé au moment du build. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure de support. |
| `container_image_source` | `custom` | Build personnalisé léger `FROM hoppscotch/hoppscotch-frontend`. Conservez `custom`. |
| `cpu_limit` | `1000m` | CPU par instance. |
| `memory_limit` | `512Mi` | Mémoire par instance ; ≥ 256 Mio (le plancher de gen2 est de 512 Mio). |
| `cpu_always_allocated` | `false` | Facturation basée sur les requêtes — Hoppscotch n'effectue aucun travail d'arrière-plan. |
| `container_port` | `3000` | Le port sur lequel la SPA du frontend écoute. |
| `min_instance_count` | `0` | Mise à l'échelle à zéro (scale-to-zero) ; définissez `1` pour éviter les démarrages à froid. |
| `max_instance_count` | `3` | Plafond de coût/débit ; peut être augmenté en toute sécurité (aucun état partagé). |
| `execution_environment` | `gen2` | Recommandé pour un démarrage et une mise en réseau plus rapides. |
| `timeout_seconds` | `60` | Durée maximale des requêtes (0 à 3600). |
| `enable_cloudsql_volume` | `false` | Hoppscotch n'a pas de base de données — laissez `false`. |
| `enable_image_mirroring` | `true` | Mettre l'image en miroir dans Artifact Registry (évite les limites de taux de Docker Hub). |

Tous les autres paramètres suivent le comportement standard d'App_CloudRun.

### Groupe 5 — Accès et contrôle du trafic entrant {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | URL `run.app` publique. Utilisez `internal` / IAP pour les déploiements privés. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Router uniquement le trafic RFC 1918 via le VPC. |
| `enable_iap` | `false` | Exiger une connexion Google en amont d'Hoppscotch. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Personnes autorisées à accéder via IAP. |

Tous les autres paramètres suivent le comportement standard d'App_CloudRun.

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Variables d'environnement en texte clair supplémentaires optionnelles (par ex. `{ PORT = "3000" }`). Aucune n'est requise. |
| `secret_environment_variables` | `{}` | Références optionnelles de variables d'environnement vers Secret Manager. Aucune n'est requise. |

Tous les autres paramètres suivent le comportement standard d'App_CloudRun.

### Groupe 21 — Cache Redis et file d'attente {#group-21--redis-cache--queue}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Désactivé par défaut. Le frontend statique ne possède ni file d'attente ni limiteur de débit côté serveur, conservez-le donc désactivé. |
| `redis_host` / `redis_port` / `redis_auth` | `""` / `6379` / `""` | Uniquement pertinent si vous connectez Redis à des fins personnalisées. |

Tous les autres paramètres suivent le comportement standard d'App_CloudRun.

---

## 5. Sorties {#5-outputs}

Retournées en cas de déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région dans laquelle s'exécute le service. |
| `stage_services` | URL de service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'il est activé). |
| `storage_buckets` | Buckets Cloud Storage créés (vides — Hoppscotch est sans état). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | État de la surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs de configuration (vides — pas d'amorçage de base de données). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | État et détails de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build (build trigger). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État de VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journaux d'audit et état CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment de la planification.** Ce module transmet sa configuration au moteur de la fondation [App_CloudRun](App_CloudRun.md), qui valide les valeurs *ainsi que leurs combinaisons* au moment de la planification (plan) — IAP sans identités autorisées, environnement d'exécution `gen1` avec montages NFS/GCS, valeurs hors limites pour `timeout_seconds`/`redis_port`. Une configuration non valide provoque l'échec de la **planification** (plan) en affichant une erreur claire et explicite avant qu'aucune ressource ne soit créée. Par conséquent, la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'application (apply) ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `container_image_source` | `custom` | Élevé | Basculer vers `prebuilt` pointe le service vers un chemin Artifact Registry non construit (`Image not found`) ; Hoppscotch nécessite le build personnalisé `hoppscotch-frontend`. |
| `application_version` | `latest` ou un vrai tag `hoppscotch-frontend` | Élevé | Un tag invalide provoque l'échec de Cloud Build (`MANIFEST_UNKNOWN`) ; le service exécute alors une image obsolète ou manquante. |
| `enable_cloudsql_volume` | `false` | Moyen | L'activer monte un conteneur secondaire (sidecar) Auth Proxy pour une base de données qui n'existe pas — coût gaspillé et dépendance inutile. |
| `container_port` | `3000` | Élevé | Le frontend ne répond que sur le port 3000 ; un port non concordant fait échouer la sonde de démarrage et la révision ne devient jamais prête (Ready). |
| `memory_limit` | `512Mi` | Moyen | Une valeur inférieure à 512 Mio est rejetée par le plancher de l'environnement d'exécution gen2 ; le plan/apply échoue. |
| `enable_iap` | `false` pour un usage public | Élevé | Activer IAP sans informations d'identification OAuth expose ou bloque silencieusement l'application ; l'activer délibérément exige une connexion Google pour chaque requête. |
| `min_instance_count` | `0` (ou `1` pour éviter tout démarrage à froid) | Faible | La mise à l'échelle à zéro (scale-to-zero) ajoute un léger délai de démarrage à froid sur la première requête après une inactivité ; sans conséquence pour une SPA statique. |
| `enable_redis` | `false` | Faible | Le frontend statique n'a pas de file d'attente côté serveur ; activer Redis ajoute des coûts sans aucun avantage. |

---

Pour tout ce qui concerne le comportement de la fondation mentionné tout au long de ce document — identité du service, mise à l'échelle et concurrence, trafic entrant et répartition de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, reportez-vous à **[App_CloudRun](App_CloudRun.md)**. La configuration applicative spécifique à Hoppscotch partagée avec la variante GKE est décrite dans **[Hoppscotch_Common](Hoppscotch_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Hoppscotch sur Cloud Run](../labs/Hoppscotch_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Hoppscotch sur GKE Autopilot](Hoppscotch_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Hoppscotch Common — Configuration applicative partagée](Hoppscotch_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Gitea sur Google Cloud Run](Gitea_CloudRun.md), [Woodpecker CI sur GKE Autopilot](Woodpecker_GKE.md), [GlitchTip sur Google Cloud Run](GlitchTip_CloudRun.md) dans la solution **Source Control & CI/CD**.
