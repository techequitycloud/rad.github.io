---
title: "Flowise sur Google Cloud Run"
description: "Référence de configuration pour déployer Flowise sur Google Cloud Run avec le module RAD — variables, architecture, réseau et exploitation."
---

<!-- translated-from: docs/modules/Flowise_CloudRun.md @ 3ab7d334 sha256:896c4c150c72 -->

# Flowise sur Google Cloud Run {#flowise-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Flowise_CloudRun.png" alt="Flowise sur Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Flowise est un constructeur de flux de travail d'IA visuel open-source qui permet à des non-développeurs d'assembler des pipelines d'IA LangChain et LlamaIndex via une interface de glisser-déposer. Ce module déploie Flowise sur **Cloud Run v2** au-dessus du socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Flowise et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité du service, trafic entrant et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — consultez le [guide du module socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte Flowise sur RAD, et comment cela se compare {#what-flowise-costs-on-rad-and-how-that-compares}

**Dans un projet Google Cloud que vous possédez, le module Cloud Run de Flowise sur RAD coûte environ 69 $ US par mois, plus 7,50 $ US une fois par déploiement et aucune licence par utilisateur.** GKE Autopilot est l'alternative pour les charges de travail qui doivent rester actives en permanence ou s'exécuter à côté d'autres applications Kubernetes ; voir le [guide GKE](Flowise_GKE.md), environ 93 $ US par mois. Flowise est un constructeur de flux de travail visuels d'IA open source pour assembler des pipelines LangChain et LlamaIndex par glisser-déposer. Les chiffres sont valables au 8 octobre 2026 ; les sources sont listées à la fin de cette section.

Si cela s'exécute dans un projet géré par RAD pour vous, il peut être supprimé et restauré dans les 30 jours sans frais supplémentaires au lieu de rester en cours d'exécution — ainsi, un déploiement à usage occasionnel coûte quelques dollars par mois, et non les 183 $ US par mois que coûte son maintien en fonctionnement. Voir **Mettez-le en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 75 crédits (7,50 $ US au prix de la recharge) | 67,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | Facturé par Google à votre propre compte de facturation, environ **69 $ US par mois** pour la configuration par défaut (tableau ci-dessous) | Mesuré à l'heure en crédits ; RAD publie **61 crédits par jour**, environ 1 830 par mois (environ 183 $ US au prix de la recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est conservé en réserve |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant des frais : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 $ US pour une recharge ponctuelle, et moins avec un plan mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par chaque application du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (par défaut du module) | Par mois |
|---|---|
| Cloud Run, 1 vCPU / 1 Gio, mise à l'échelle à zéro | 12 $ US |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51 $ US |
| Passerelle Cloud NAT et adresse IP | 5 $ US |
| Cloud Storage pour les sauvegardes | 1 $ US |
| **Total** | **environ 69 $ US** |

### Comment cela se compare {#how-it-compares}

Flowise a son propre plan hébergé officiel, **Flowise Cloud** : le plan Cloud hébergé de Flowise commence à 35 $/mois (Starter : flux illimités, 10 000 prédictions/mois, 1 Go de stockage) ; un plan Pro à 65 $/mois augmente ces limites — lu le 8 octobre 2026.

| Option | Par mois | Qui l'exécute |
|---|---|---|
| Flowise Cloud, Starter (plan hébergé officiel) | 35 $/mois | Flowise |
| **RAD, Cloud Run, votre propre projet** | **69 $ US**, plus 7,50 $ US une fois | L'automatisation de RAD, dans votre projet |
| **RAD, Cloud Run, un projet géré par RAD** | **environ 780 crédits (78 $ US)** | RAD |
| RAD, GKE Autopilot | environ 93 $ US ; voir le [guide GKE Autopilot](Flowise_GKE.md) | RAD |

Le prix de Flowise Cloud a été lu sur sa propre page de tarification le 8 octobre 2026 et peut avoir changé depuis — vérifiez la source avant de vous fier au chiffre.

- **Flowise Cloud est la comparaison fixe ; un serveur autogéré est la comparaison flexible.** Sur votre propre machine Hetzner ou DigitalOcean (2 vCPU/4 Go, environ 24 $/mois) ou une instance GCP Compute Engine e2-standard-2 (2 vCPU/8 Go, environ 49 $/mois), vous paieriez moins en espèces que l'une ou l'autre option, mais vous géreriez vous-même le système d'exploitation, la base de données, les sauvegardes, les correctifs de sécurité et les mises à niveau — exactement ce que les services Cloud SQL, Secret Manager et de surveillance gérés par RAD font pour vous.
- **Un serveur bon marché est bon marché jusqu'à ce que quelque chose tombe en panne.** Sur RAD, les sauvegardes, la récupération à un instant précis, la rotation des mots de passe via Secret Manager, ainsi que la journalisation et la surveillance proviennent de Google Cloud par défaut. Sur votre propre serveur, ou sur un plan hébergé à prix fixe sans contrôle de l'infrastructure, chacun de ces éléments est un travail que quelqu'un doit encore faire ou une limite que vous ne pouvez pas modifier.

### Pausez-le gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Flowise s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une option allant au-delà de la réduction d'échelle : **supprimer l'intégralité du projet et le restaurer dans un délai de 30 jours pour un coût quasi nul.** Cette approche convient bien mieux à un déploiement dont vous n'avez besoin que de temps en temps — préparation d'une certification, démo, besoin saisonnier — que de le faire tourner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions d'utilisation de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; par conséquent, la restauration ne peut pas être considérée comme une méthode fiable pour récupérer un projet supprimé. Avant de supprimer le projet, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne le supprime pas immédiatement : il le conserve, récupérable, pendant 30 jours et, la facturation étant déjà dissociée, aucun frais n'est généré pendant cette attente. Contrairement à la suppression d'un seul module, cette opération ne supprime pas Cloud SQL, la VM ou Cloud Run un par un — c'est tout le projet, ainsi que tout ce qu'il contient, qui s'arrête simplement.
- **La restauration est une vérification, pas une reconstruction.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattaché son compte de facturation, puis vous invite à exécuter **Update** (Mettre à jour) sur chaque déploiement pour confirmer que tout est revenu. Étant donné qu'aucun élément n'a été détruit individuellement, cette mise à jour retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification, non d'une reconstruction, et une mise à jour ne refacture jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Un mois d'utilisation occasionnelle peut donc coûter quelques dollars, et non les 183 $ US par mois nécessaires pour le maintenir en marche.** Déployez Flowise, utilisez-le pour une session, supprimez le projet. Restaurez-le la prochaine fois que vous en avez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module une seule fois et les heures où il a réellement été actif.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet personnel/BYO pour lequel RAD gère uniquement la facturation), et vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement. La restauration est traitée comme la création d'un nouveau projet : votre solde de crédits achetés doit toujours atteindre le seuil minimal du palier (100 crédits pour le palier sandbox que la plupart des études ou démos utilisent). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.
- **Une lacune importante : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé ce déploiement et que vous souhaitez conserver ce travail, extrayez une sauvegarde (vers Google Drive ou vers un bucket en dehors du projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Cloud Run se met déjà à l'échelle à zéro entre les requêtes, de sorte que la majeure partie de son propre coût de calcul s'arrête d'elle-même lorsque personne ne l'utilise. L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois la fenêtre de 30 jours passée, la façon d'arrêter de payer est de supprimer le déploiement et de le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** Les frais de module à nouveau (les builds sont inclus) : 75 crédits (7,50 $ US). La suppression permet d'économiser de l'argent si Flowise resterait autrement inutilisé pendant environ 4 jours ou plus dans votre propre projet (environ 2,29 $ US par jour), ou environ 2 jours ou plus dans un projet géré par RAD (61 crédits par jour).
- **Supprimez tout ce que Flowise utilise.** La majeure partie du coût d'exécution est généralement la base de données et toute VM de fichier/cache partagée. Elles ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise, donc la suppression de cette application pendant que quelque chose d'autre partage le projet n'économise que la partie calcul de cette application.
- **Conservez les données en premier.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, alors copiez la dernière sauvegarde avant de la supprimer si vous voulez la conserver.
- **Notez vos paramètres.** RAD ne recrée pas un déploiement supprimé pour vous ; vous entrez les paramètres à nouveau lorsque vous déployez.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant dispose de Flowise dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite fixée par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits non utilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud Billing Catalog ; frais propres à RAD et estimation quotidienne des crédits de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour le mécanisme de pause/restauration ; [Tarification Flowise Cloud](https://flowiseai.com/). Les prix changent ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Flowise s'exécute comme un conteneur Node.js sur Cloud Run v2. Le déploiement relie
un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Service Node.js, 1 vCPU / 1 Gio par défaut, autoscaling basé sur les requêtes |
| Base de données | Cloud SQL pour PostgreSQL 15 | Requis — Flowise ne prend pas en charge MySQL dans ce déploiement |
| Stockage d'objets | Cloud Storage | Un bucket de téléchargement dédié toujours provisionné ; stocke les téléchargements de fichiers Flowise |
| Secrets | Secret Manager | Mot de passe administrateur Flowise auto-généré |
| Ingress | URL Cloud Run / Cloud Load Balancing | URL par défaut `run.app`, équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** La sélection de MySQL ou `NONE` interrompt le démarrage.
- **Le stockage de fichiers basé sur GCS est toujours activé.** `STORAGE_TYPE=gcs` et
  `APIKEY_STORAGE_TYPE=db` sont injectés automatiquement ; les clés API sont stockées dans la
  base de données, pas dans des fichiers.
- **Les variables `DATABASE_*` sont mappées par le script d'entrée** (`flowise-entrypoint.sh`)
  à partir de variables `DB_*` standard de la plateforme au démarrage du conteneur — ne les définissez pas
  directement comme variables d'environnement.
- **`min_instance_count = 0` par défaut.** Les démarrages à froid de 10 à 20 s peuvent dépasser les délais d'expiration des clients LLM
  en aval sur les requêtes entrantes — définissez `1` pour une utilisation en production sensible à la latence.
- **Le mot de passe administrateur est généré automatiquement** et stocké dans Secret Manager ;
  vous ne le définissez jamais en texte clair.
- **Redis est désactivé par défaut.** Il n'est pas requis pour les fonctionnalités principales de Flowise,
  mais les déploiements multi-instances qui partagent l'état d'exécution des flux en bénéficient.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de services et de ressources sont
rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Flowise {#a-cloud-run--the-flowise-service}

Flowise s'exécute comme un service Cloud Run v2 qui s'adapte automatiquement en fonction de la charge de requêtes entre le nombre minimal et maximal d'instances. Chaque déploiement crée une révision immuable ; le trafic peut être réparti entre les révisions pour des déploiements sûrs.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement
d'exécution et la répartition du trafic.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Flowise stocke toutes les données de l'application (définitions de flux, identifiants, exécutions) dans une instance Cloud SQL pour PostgreSQL 15 managée. Le service se connecte de manière privée via le **Cloud SQL Auth Proxy** sur un socket Unix (pas d'IP publique). Lors du premier déploiement, un job d'initialisation crée la base de données et l'utilisateur de l'application.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags), les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs). Consultez [App_CloudRun](App_CloudRun.md) pour le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Cloud Storage {#c-cloud-storage}

Un bucket de téléchargement **Cloud Storage** dédié est toujours provisionné par Flowise_Common.
Son nom est injecté automatiquement dans le service en tant que
`GOOGLE_CLOUD_STORAGE_BUCKET_NAME`. Flowise écrit tous les fichiers téléchargés par l'utilisateur (documents,
images) dans ce bucket. Des buckets supplémentaires peuvent être configurés via `storage_buckets`.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<uploads-bucket>/          # bucket name is in the Outputs
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les options GCS Fuse et CMEK.

### D. Secret Manager {#d-secret-manager}

Le mot de passe administrateur de Flowise est stocké dans Secret Manager et injecté dans le service
au moment de l'exécution ; le texte en clair n'apparaît jamais dans la configuration. Le mot de passe de la base de données est géré
séparément par la fondation.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation.

### E. Réseau et ingress {#e-networking--ingress}

Le service est accessible par son URL `run.app` par défaut. Un équilibreur de charge HTTPS externe avec un domaine personnalisé, Cloud CDN et Cloud Armor peuvent être superposés ; les paramètres d'ingress et le contrôle d'egress VPC contrôlent la connectivité.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md).

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

Les journaux des conteneurs sont acheminés vers Cloud Logging ; les métriques Cloud Run et Cloud SQL sont acheminées vers Cloud
Monitoring, avec des tests de disponibilité et des règles d'alerte optionnels.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Flowise {#3-flowise-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job d'initialisation (`db-init`) utilisant l'image `postgres:15-alpine` crée la base de données et l'utilisateur Flowise et accorde les privilèges avant que le service ne démarre. Il est idempotent et peut être relancé en toute sécurité.
- **Sonde de santé.** Les sondes de démarrage et de vivacité ciblent l'endpoint de santé dédié de Flowise `/api/v1/ping`, qui renvoie HTTP 200 lorsque l'application est prête. La sonde de démarrage alloue un budget de démarrage maximal de 5 minutes (30 échecs × intervalle de 10 secondes) pour accommoder l'initialisation de la base de données au premier démarrage.
- **Premier compte.** Le module crée le premier compte, le propriétaire du site, avant que le site ne soit public : connectez-vous avec `admin_email` (par défaut `admin@example.com`) et le mot de passe généré dans Secret Manager (sortie `admin_password_secret`). `flowise_username` n'est que son nom d'affichage. Sans cela, le premier utilisateur à s'être inscrit sur Flowise devenait propriétaire d'un nouveau site. Un site disposant déjà d'un compte n'est jamais modifié et Flowise n'accepte aucune seconde inscription.
- **Remappage des variables de base de données.** `flowise-entrypoint.sh` mappe inconditionnellement `DB_HOST`, `DB_USER`, `DB_NAME` et `DB_PASSWORD` (injectées par la plateforme) vers `DATABASE_HOST`, `DATABASE_USER`, `DATABASE_NAME` et `DATABASE_PASSWORD` au démarrage du conteneur. Ne définissez pas directement les variables `DATABASE_*`.
- **Stockage de fichiers GCS.** `STORAGE_TYPE=gcs` et `GCLOUD_PROJECT` sont toujours injectées. Flowise écrit les fichiers importés dans le bucket GCS provisionné automatiquement. Redéfinir `STORAGE_TYPE` entraîne l'écriture des imports dans le stockage éphémère de Cloud Run, qui seront perdus à chaque nouvelle révision.
- **Considérations relatives au multi-instance.** Flowise stocke l'état d'exécution des flux en mémoire. L'exécution de plusieurs instances sans Redis entraîne l'échec des exécutions de flux lorsque les requêtes sont réparties sur une autre instance. Conservez `max_instance_count = 1` sauf si Redis est configuré.

**Liens dans les e-mails.** Flowise intègre sa propre adresse (`APP_URL`) dans les invitations et les e-mails de mot de passe oublié, et n'envoie rien sans elle. Le conteneur prend l'adresse du site. Si vous utilisez votre propre nom de domaine, définissez `APP_URL` dans `environment_variables`. Le serveur de messagerie lui-même dépend de vous : `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE` et `SENDER_EMAIL`.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Flowise sont listés ; toute autre entrée est héritée de [App_CloudRun](App_CloudRun.md) avec son comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | Adresses e-mail ayant accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Libellés appliqués à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `flowise` | Nom de base des ressources. Ne le modifiez pas après le premier apply. |
| `application_display_name` | `Flowise` | Nom convivial affiché dans la console. |
| `application_description` | _(set)_ | Description du service. |
| `application_version` | `latest` | Tag de version de l'image Flowise. |
| `flowise_username` | `admin` | Nom d'affichage du premier compte. |
| `admin_email` | `admin@example.com` | Adresse e-mail de connexion du premier compte, créé avec le mot de passe généré. Utilisé uniquement sur un nouveau site. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définir `false` pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `custom` | `custom` construit via Cloud Build ; `prebuilt` déploie une URI d'image existante. |
| `container_image` | `""` | Remplacer l'URI de l'image (utilisé uniquement lorsque `container_image_source = "prebuilt"`). |
| `cpu_limit` | `1000m` | CPU par instance. |
| `memory_limit` | `1Gi` | Mémoire par instance ; augmenter vers 2 Gio pour les grands graphes de flux. |
| `min_instance_count` | `0` | Instances minimales. Définir ≥ 1 pour éviter la latence de démarrage à froid pour les charges de travail IA. |
| `max_instance_count` | `1` | Instances maximales. Augmenter uniquement avec Redis activé. |
| `container_port` | `3000` | Flowise écoute sur le port 3000. |
| `execution_environment` | `gen2` | Gen2 est requis pour les montages de volume NFS. |
| `timeout_seconds` | `300` | Durée maximale de la requête. Augmenter pour les exécutions de flux de travail IA de longue durée (max 3600). |
| `enable_cloudsql_volume` | `true` | Sidecar Cloud SQL Auth Proxy pour les connexions socket. |

### Groupe 5 — Accès et réseau {#group-5--access--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Quels réseaux peuvent atteindre le service. Utiliser `internal` ou `internal-and-cloud-load-balancing` pour restreindre. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Comment le trafic sortant est acheminé via le connecteur VPC. |
| `enable_iap` | `false` | Exiger la connexion Google via Identity-Aware Proxy. Recommandé pour la production. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder via IAP. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres supplémentaires non secrets. Ne pas remplacer les variables gérées par la plateforme (`DATABASE_*`, `FLOWISE_*`, `STORAGE_TYPE`). |
| `secret_environment_variables` | `{}` | Mappage variable d'environnement → nom du secret Secret Manager (par exemple `{ OPENAI_API_KEY = "flowise-openai-key" }`). |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Cadence de notification de rotation. |

### Groupe 7 — Sauvegarde et restauration {#group-7--backup--restore}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Conservation ; augmentez cette valeur pour la production ou la conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | options de restauration | Restauration à partir d'une sauvegarde lors du déploiement. |
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site dans lequel vous restaurez : `{ FLOWISE_SECRETKEY_OVERWRITE = "the old site's key" }`. Voir ci-dessous. |

**La clé des identifiants enregistrés.** Flowise chiffre chaque identifiant enregistré (clés API des fournisseurs de modèles et d'outils) avec `FLOWISE_SECRETKEY_OVERWRITE`, que ce module génère et conserve dans le secret nommé par la sortie `data_key_secrets`. La clé ne figure pas dans une sauvegarde. Sur un site doté d'une autre clé, les identifiants sont répertoriés mais vides, et Flowise ne signale aucune erreur. Chaque sauvegarde consigne donc une empreinte de la clé, et une restauration sur un site doté d'une autre clé s'arrête avant de modifier quoi que ce soit et indique la marche à suivre. Conservez la clé là où vous gardez des copies de vos sauvegardes (`gcloud secrets versions access latest --secret=NAME`), et transmettez-la au site dans lequel vous restaurez lors de son premier déploiement via `restore_data_keys`. Une clé n'est prise en compte que lors de la création du secret du site ; sur un site existant, le paramètre ne modifie rien. Détails : le guide du socle, « Clés après une restauration ».

### Groupe 8 — CI/CD et Binary Authorization {#group-8--cicd--binary-authorization}

Intégration Cloud Build / Cloud Deploy standard d'App_CloudRun — voir
[App_CloudRun](App_CloudRun.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape dispose de sa propre base de données, de ses propres buckets et fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 9 — Scripts SQL personnalisés {#group-9--custom-sql-scripts}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — exécutez du SQL à partir d'un bucket GCS après le provisionnement. Voir
[App_CloudRun](App_CloudRun.md).

### Groupe 10 — Équilibreur de charge, CDN et rétention d'images {#group-10--load-balancer-cdn--image-retention}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Provisionner un équilibreur de charge HTTPS global + Cloud Armor WAF. |
| `application_domains` | `[]` | Noms d'hôtes personnalisés avec SSL géré par Google. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend de l'équilibreur de charge HTTPS. Nécessite `enable_cloud_armor = true`. |
| `admin_ip_ranges` | `[]` | CIDR autorisés à un accès privilégié. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(défini)_ | Politique de nettoyage d'Artifact Registry. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provisionner des buckets dans `storage_buckets`. Le bucket de téléchargement Flowise est toujours créé par Flowise_Common. |
| `storage_buckets` | `[{ name_suffix="data" }]` | Buckets GCS supplémentaires à provisionner. |
| `enable_nfs` | `false` | Provisionner le volume NFS Filestore. Nécessite `gen2`. |
| `nfs_mount_path` | `/mnt/nfs` | Chemin de montage à l'intérieur du conteneur. |
| `gcs_volumes` | `[]` | Montages de volume GCS Fuse. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Moteur Cloud SQL. Flowise nécessite PostgreSQL. |
| `application_database_name` | `flowisedb` | Nom de la base de données. Immuable après le premier déploiement. |
| `application_database_user` | `flowiseuser` | Utilisateur de l'application. Immuable après le premier déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | désactivé | Rotation du mot de passe de la base de données. |
| `db_host_env_var_name` / `db_name_env_var_name` / `db_user_env_var_name` / `db_port_env_var_name` / `service_url_env_var_name` | `""` | Noms de variables d'environnement supplémentaires pour les détails de connexion en plus des variables `DB_*` standard. |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[{ name="db-init", … }]` | Laisser la valeur par défaut pour utiliser le job de configuration PostgreSQL intégré. |
| `cron_jobs` | `[]` | Jobs Cloud Run récurrents déclenchés par Cloud Scheduler. |
| `additional_services` | `[]` | Services Cloud Run supplémentaires déployés avec Flowise. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` / `startup_probe_config` | HTTP `/api/v1/ping`, délai de 30 à 60 s | Sonde de démarrage ; alloue un budget de 5 minutes pour l'initialisation de la base de données. |
| `liveness_probe` / `health_check_config` | HTTP `/api/v1/ping` | Sonde de vivacité. |
| `uptime_check_config` | désactivé, chemin `/` | Test de disponibilité Cloud Monitoring ; désactivé par défaut. |
| `alert_policies` | `[]` | Règles d'alerte métrique. |

### Groupe 21 — Redis (facultatif) {#group-21--redis-optional}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Activer Redis. Non requis pour les fonctionnalités principales ; nécessaire pour les déploiements multi-instances. |
| `redis_host` | `null` | Point de terminaison Redis. Requis lorsque `enable_redis = true`. |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis facultatif (sensible). |

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Retournées en cas de déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `data_key_secrets` | Le secret qui contient la clé des identifiants enregistrés. Absent d'une sauvegarde ; conservez sa valeur avec vos copies de sauvegarde. |
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région dans laquelle le service s'exécute. |
| `stage_services` | URL du service spécifiques à l'environnement (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL du balanceur de charge HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données de l'application / utilisateur. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison / port de la base de données (sensible). |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | État de la surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs d'installation. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `cicd_configuration` | État et détails de la CI/CD. |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails du dépôt CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État de VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation des audits et état de CMEK. |
| `admin_password_secret` | Secret Secret Manager avec le mot de passe généré du premier compte |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur par défaut judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `database_type` | `POSTGRES_15` | Critique | Flowise nécessite PostgreSQL ; MySQL/`NONE` empêche le démarrage. |
| `enable_cloudsql_volume` | `true` | Critique | Sans le sidecar Auth Proxy, la connexion à la base de données est refusée. |
| `application_database_name` / `_user` | à définir une seule fois | Critique | Immuable après le premier apply ; le renommage recrée la base de données/l'utilisateur et détruit les données. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | Activer sans fichier de sauvegarde valide fait échouer le job d'importation. |
| `admin_email` | votre propre adresse | Moyen | Le premier compte se connecte avec cette adresse et le mot de passe généré ; modifiez les deux dans votre profil après la première connexion. |
| `FLOWISE_SECRETKEY_OVERWRITE` | laisser non défini après le premier apply | Élevé | Modifier ou supprimer ceci après le premier apply brouille définitivement toutes les clés API LLM et tous les identifiants de vector-store enregistrés. |
| `memory_limit` | `1Gi` | Élevé | En dessous de 512Mi, le processus Node.js est arrêté par manque de mémoire (OOM-killed) au démarrage. La production avec de grands graphes de flux nécessite 2Gi. |
| `max_instance_count` | `1` (sans Redis) | Élevé | Des instances multiples sans stockage Redis partagé font échouer l'exécution des flux lorsque les requêtes sont acheminées vers une autre instance. |
| `STORAGE_TYPE` | `gcs` (par défaut) | Élevé | Remplacer par autre chose écrit les téléversements sur le stockage éphémère, qui sont perdus à chaque nouvelle révision. |
| `ingress_settings` | restreindre pour l'interface d'administration | Élevé | Le paramètre par défaut `all` autorise le trafic provenant de n'importe quelle source ; définissez sur `internal-and-cloud-load-balancing` pour restreindre. |
| `enable_iap` | activer pour l'interface d'administration | Élevé | L'interface utilisateur de Flowise est sinon accessible publiquement sans authentification. |
| `min_instance_count` | `1` | Moyen | `0` provoque des démarrages à froid de 10 à 20 s qui dépassent fréquemment les délais d'attente des clients LLM en aval. |
| `enable_redis` | activer avec > 1 réplica | Moyen | Requis pour partager l'état de la session/file d'attente entre plusieurs instances. |
| `startup_probe.failure_threshold` | `30` (par défaut) | Moyen | Réduire en dessous de 10 amène Cloud Run à redémarrer le conteneur avant que Flowise n'ait terminé l'initialisation de sa base de données au premier démarrage. |
| `backup_retention_days` | `7` (augmenter pour la prod) | Moyen | Trop court pour la conservation exigée par la conformité. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité du service, mise à l'échelle et concurrence, trafic entrant et répartition de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_CloudRun](App_CloudRun.md)**. La configuration de l'application spécifique à Flowise partagée avec la variante GKE est décrite dans **[Flowise_Common](Flowise_Common.md)**.

<!-- related-guides -->

## Guides connexes {#related-guides}

- [Lab pratique : Flowise sur Cloud Run](../labs/Flowise_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Flowise sur GKE Autopilot](Flowise_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Flowise Common — Configuration d'application partagée](Flowise_Common.md) — la configuration partagée par les deux cibles de déploiement.
