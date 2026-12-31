---
title: "Module Stalwart GKE — Guide de configuration"
description: "Référence de configuration pour déployer Stalwart sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Stalwart_GKE.md @ cd6b5825 sha256:ec312c09b31b -->

# Module Stalwart GKE — Guide de configuration {#stalwart-gke-module--configuration-guide}

Ce guide décrit les variables de configuration disponibles dans le module `Stalwart_GKE`. `Stalwart_GKE` est un **module d'encapsulation (wrapper)** qui combine le module d'infrastructure générique [`App_GKE`](./App_GKE.md) avec la configuration d'application partagée [`Stalwart_Common`](./Stalwart_Common.md) pour déployer [Stalwart Mail Server](https://stalw.art/) — un serveur de messagerie open source qui gère SMTP, IMAP, POP3, JMAP et ManageSieve à partir d'un unique binaire Rust — sur Google Kubernetes Engine (GKE) Autopilot.

La plupart des options de configuration dans `Stalwart GKE` correspondent directement aux options équivalentes dans `App GKE`. Lorsqu'une variable a un comportement identique, ce guide renvoie au guide `App GKE` plutôt que de répéter la même documentation. Seules les variables et valeurs par défaut **propres à Stalwart** sont décrites en détail ici.

> **Note :** Les variables marquées comme *gérées par la plateforme* sont définies et maintenues par la plateforme. Vous n'avez normalement pas besoin de les modifier.

> **GKE uniquement :** Il n'existe pas de variante Cloud Run. Les protocoles de messagerie sont des protocoles textuels que Cloud Run ne peut pas acheminer, et Stalwart s'exécute normalement sur le port 443 tandis que son port 8080 ne s'ouvre que lorsqu'il n'est pas configuré ou qu'il n'a pas pu démarrer — de sorte que le contrat `$PORT` de Cloud Run serait satisfait précisément lorsque le serveur est en panne.

---

## Coût de Stalwart sur RAD et comparatif {#what-stalwart-costs-on-rad-and-how-that-compares}

**Stalwart sur le module GKE Autopilot de RAD coûte environ 110,13 $ US par mois dans un projet Google Cloud dont vous êtes propriétaire, les frais de module étant prélevés une seule fois en crédits RAD.** Il n'y a pas de variante Cloud Run — les protocoles de messagerie nécessitent les ports TCP persistants que Cloud Run ne peut pas acheminer, de sorte que GKE Autopilot est la seule façon pour RAD de déployer Stalwart. Si vous n'avez besoin d'un serveur de messagerie qu'occasionnellement (tests, formation, projet de courte durée), un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires au lieu de payer pour le laisser inactif. Voir **Le mettre en pause gratuitement**, ci-dessous. Les chiffres sont valables au 8 octobre 2026 ; les sources sont listées à la fin de cette section.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 110 crédits (11 $ US au prix de la recharge) | 99 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **110,13 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Comptabilisé heure par heure en crédits ; RAD publie **129 crédits par jour**, soit environ 3 870 par mois (environ 387 $ au prix de la recharge ; estimé à partir des prix publics de Google, frais de cluster inclus) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est conservé en réserve |

**Pourquoi les deux colonnes diffèrent.** Le chiffre géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ US par mois) et la fondation partagée du projet. Dans votre propre projet, le niveau gratuit de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que le chiffre du projet propre suppose. Il est estimé à partir des prix catalogue de Google, car il n'y a pas encore suffisamment d'historique GKE géré par RAD pour le mesurer, de sorte que la confirmation de déploiement ne le cite pas. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 $ US pour une recharge unique, et moins pour un plan mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas un deuxième ensemble de ces éléments.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 1x vCPU / 2 Gio | 39,68 $ US |
| Cloud SQL pour MySQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5,00 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ US |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ si c'est votre seul cluster, sinon ~73 $ |
| **Total** | **110,13 $US** |

### Comment cela se compare {#how-it-compares}

- Le palier payant propre à Stalwart est une *licence* Enterprise pour le même binaire auto-hébergé (tarifiée par boîte aux lettres, facturée annuellement ou mensuellement) — et non un service de messagerie hébergé géré par un tiers, ce qui n'en fait pas une alternative équivalente à RAD pour l'exécution de l'infrastructure.
- Un comparatif auto-géré pour un serveur de messagerie, qui nécessite une base de données et un serveur de fichiers en plus du processus de messagerie lui-même : Hetzner CPX22 (2 vCPU / 4 Go) coûte environ 24 $/mois, un Droplet DigitalOcean 2 vCPU / 4 Go est au même tarif de 24 $/mois, et un GCP Compute Engine e2-standard-2 (2 vCPU / 8 Go) coûte environ 49 $/mois — auxquels s'ajoute le temps passé par l'administrateur pour la configuration DKIM/SPF/DMARC, les sauvegardes, les correctifs de sécurité et le renouvellement des TLS, que les services gérés Cloud SQL, Secret Manager et de surveillance de RAD prennent en charge pour vous.
- Exécuter votre propre serveur de messagerie — sur RAD ou ailleurs — remplace les frais par utilisateur d'un fournisseur de boîtes aux lettres hébergées par les coûts d'infrastructure et le travail continu de délivrabilité (DNS inversé, réputation IP) qu'un fournisseur comme Google Workspace ou Fastmail assume autrement pour vous.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Stalwart s'exécute dans un projet géré par vous pour RAD, la suppression du projet entier dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet — ce qui correspond à la suppression différée (soft delete) récupérable de 30 jours de Google. Contrairement à la suppression d'un seul module, cela ne supprime pas un à un Cloud SQL, la VM NFS ou la ressource de calcul : le projet entier s'arrête simplement, et rien n'est facturé pendant son attente, car la facturation est déjà dissociée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration, de sorte que la restauration ne peut pas être considérée comme un moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, dans les 30 jours et uniquement par le propriétaire du projet, demande à Google de récupérer le projet et de rattacher son compte de facturation, puis vous demande d'exécuter une mise à jour sur chaque déploiement pour confirmer que tout est revenu. Comme rien n'a été détruit individuellement, cette mise à jour trouve les mêmes ressources déjà présentes — c'est une vérification, pas une reconstruction, et une mise à jour ne facture jamais les frais de module à nouveau. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), donc une restauration ne coûte normalement aucun crédit.

Ce qu'il faut : vous devez être propriétaire du projet (pas un projet dont RAD gère uniquement la facturation), vous devez le restaurer vous-même dans les 30 jours — après cela, Google le supprime définitivement — et la restauration est admise comme la création d'un nouveau projet, donc votre solde de crédits achetés doit toujours dépasser le seuil du palier (100 crédits pour le palier sandbox qui convient à la plupart des utilisations d'étude/démo). Google indique que la plupart des services sont de nouveau pleinement fonctionnels dans les 36 heures suivant une restauration.

Une lacune réelle : les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression différée Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé la configuration de messagerie de Stalwart ou conservé des données de boîtes aux lettres que vous souhaitez garder, extrayez une sauvegarde (vers Google Drive ou un bucket extérieur au projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois la période de restauration de 30 jours écoulée, l'alternative consiste à supprimer Stalwart définitivement et à le redéployer ultérieurement. Un nouveau déploiement entraîne à nouveau des frais de module (les builds sont inclus) — 110 crédits (11,00 $ US) dans votre propre projet, ou 99 crédits dans un projet géré par RAD.

La suppression ne permet de faire des économies que si Stalwart devait autrement rester inutilisé assez longtemps pour compenser ce coût de nouveau déploiement par rapport à son coût d'exploitation quotidien — par rapport au total pour un projet personnel indiqué ci-dessus (environ 3,67 $ US par jour), cela représente environ 4 jours ou plus, ou environ 1 jour ou plus dans un projet géré par RAD (129 crédits par jour). La majeure partie du coût d'exploitation provient ici de la base de données et du serveur de fichiers NFS ; ils ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise, de sorte que supprimer Stalwart alors qu'une autre application partage le projet ne permet d'économiser que la partie calcul de cette application spécifique.

Conservez d'abord les données : les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, alors copiez la dernière sauvegarde avant de la supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation :** un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.
- Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix publics de l'API Billing Catalog de Google Cloud ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les frais propres à RAD et les estimations de crédits quotidiens ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de mise en pause et de restauration. Aucun SaaS de messagerie hébergé commercial actuellement vérifié ne s'exécutant sur Stalwart n'existe, aucun prix de concurrent n'est donc mentionné.

## Référence de configuration standard {#standard-configuration-reference}

Les zones de configuration suivantes sont fournies par le module sous-jacent `App_GKE`. Consultez les sections liées du [Guide de configuration App_GKE](./App_GKE.md) pour une documentation complète.

| Zone de configuration | Section d'App GKE.md | Notes spécifiques à Stalwart |
|---|---|---|
| Projet et identité | §2 IAM et contrôle d'accès | Identique. |
| Identité de l'application | §3.A Compute (GKE Autopilot) | Modifiez le nom d'affichage résiduel `Wiki.js` ; voir [Group 3](#group-3-application-identity). |
| Runtime et mise à l'échelle | §3.A Compute (GKE Autopilot) | `container_port = 443` ; conservez un réplica ; voir [Group 4](#group-4-runtime--scaling). |
| Variables d'environnement et secrets | §3 Configuration du service principal | Le module crée `STALWART_RECOVERY_ADMIN` sauf si vous mappez les vôtres ; voir [Groupe 5](#group-5-environment-variables--secrets). |
| Service Kubernetes et ports | §5 Trafic et trafic entrant (Ingress) | `LoadBalancer` L4 transportant le port 443 ainsi que six ports de messagerie ; voir [Groupe 6 et plan des ports](#group-6-kubernetes-service-workload--ports). |
| Charges de travail avec état (Stateful) | §3.A Calcul (GKE Autopilot) | StatefulSet avec un PVC sur `/var/lib/stalwart` ; voir [Groupe 7](#group-7-stateful-workloads). |
| Budgets de perturbation de pods (PDB) | §7.A Budgets de perturbation de pods | Créé uniquement lorsque `max_instance_count > 1`. |
| Observabilité et tests de santé | §3.A Calcul (GKE Autopilot) | **Sondes TCP sur le port 443** ; voir [Groupe 10](#group-10-observability--health). |
| Jobs d'initialisation et CronJobs | §3.E Jobs d'initialisation et CronJobs | Aucun job d'init — Stalwart crée son propre schéma. |
| CI/CD, Binary Authorization | §6 CI/CD et livraison, §4.C | Identique. |
| Stockage — NFS / GCS | §3.C Stockage (NFS / GCS / GCS Fuse) | Non utilisé par Stalwart ; voir [Groupes 13–14](#groups-13-and-14-storage). |
| Redis | §8.A Redis / Memorystore | Laisser de côté ; voir [Groupe 15](#group-15-redis). |
| Configuration de la base de données | §3.B Base de données (Cloud SQL) | **MySQL 8.0, fixé par `Stalwart_Common`** ; voir [Groupe 16](#group-16-database). |
| Planning de sauvegarde, import et SQL personnalisé | §3.B, §8.B, §3.E | Identique. |
| Domaine personnalisé et IP statique | §5.C Réservation d'IP statique | IP statique sur le LoadBalancer ; pas de passerelle (Gateway) ; voir [Groupe 19](#group-19-custom-domain-static-ip--network-tags). |
| IAP, Cloud Armor, CDN | §4.A, §4.B, §5.B | Fonctionnalités de la passerelle (HTTP) — elles ne couvrent pas les ports de messagerie. |
| Contrôles de service VPC | §4.D Contrôles de service VPC | Identique. |

---

## En quoi Stalwart GKE diffère d'App GKE {#how-stalwart-gke-relates-to-app-gke}

`Stalwart GKE` transmet ses variables à `App GKE` et ajoute un sous-module `Stalwart Common` qui fournit la configuration d'application spécifique à Stalwart. Les principaux effets sont les suivants :

1. **Une image wrapper écrit `config.json`.** Stalwart lit un unique fichier `--config /etc/stalwart/config.json` qui ne contient que sa définition **DataStore**, et ce fichier n'est pas inclus dans l'image. `App_GKE` ne peut pas monter de ConfigMap dans le conteneur de l'application, c'est pourquoi `Stalwart_Common` génère `FROM stalwartlabs/stalwart:<version>` doté d'un point d'entrée (entrypoint) qui restitue le fichier à partir des éléments `DB_IP`, `DB_PORT`, `DB_NAME` et `DB_USER` du socle à chaque démarrage. Le mot de passe n'est pas écrit dans le fichier — sa `authSecret` est `{ "@type": "EnvironmentVariable", "variableName": "DB_PASSWORD" }`.
2. **La base de données est MySQL 8.0, accessible via l'IP privée.** `Stalwart_Common` définit `database_type = "MYSQL_8_0"` et `enable_cloudsql_volume = false` ; le DataStore `host` correspond à l'IP privée brute Cloud SQL. Ces valeurs proviennent de `Stalwart_Common` et remplacent les propres entrées `database_type` et `enable_cloudsql_volume` du wrapper, tout comme le port du conteneur (443).
3. **Il n'y a pas de job d'initialisation.** L'étape `db-create` du socle provisionne la base de données et l'utilisateur, et Stalwart crée ses propres tables (27 lors d'une installation propre) lors de la première connexion.
4. **Le conteneur écoute sur le port 443, jamais sur le 8080.** L'écouteur HTTPS normal de Stalwart (interface d'administration, JMAP, `/healthz/live`) est le port 443. Le port 8080 ne s'ouvre que dans ses états de démarrage (« no configuration file was found ») et de récupération (« startup failed »).
5. **Les sondes sont en TCP sur le port 443.** La sonde `HEALTHCHECK` de l'image elle-même est `curl https://127.0.0.1:443/healthz/live || curl http://127.0.0.1:8080/healthz/live`, ce qui indique qu'un serveur défectueux est sain via le mécanisme de repli (fallback) sur le port 8080. Une sonde HTTP n'est pas possible non plus : la sonde HTTP de `App_GKE` ne possède pas de champ `scheme`, elle ne peut donc pas vérifier un port HTTPS.
6. **Le Service est un LoadBalancer TCP L4 auquel sont ajoutés les ports de messagerie.** `service_port = 443` plus `extra_service_ports` (25, 465, 587, 993, 995, 4190).
7. **Un seul réplica par conception.** Un deuxième réplica nécessite le coordinateur de Stalwart, qui requiert Redis ; le module évite Redis. Notez que la valeur par défaut de `max_instance_count` pour le wrapper est `3` — définissez-la sur `1`.
8. **Les domaines, les écouteurs et le TLS ne sont pas configurés.** Tous les paramètres de Stalwart autres que le DataStore résident dans la base de données et sont appliqués à l'aide de `stalwart-cli` (une image séparée). Le module n'intègre pas cette étape.

---

## Groupe 1 : Projet et identité {#group-1-project--identity}

Identique à `App_GKE`. Voir [App_GKE](./App_GKE.md#group-1--project--identity). Entrées : `project_id` (obligatoire), `tenant_id` (`"demo"`), `region` (`"us-central1"`).

---

## Groupe 2 : Environnement de déploiement {#group-2-deployment-environment}

Identique à `App_GKE` : `support_users` (`[]`) et `resource_labels` (`{}`).

---

## Groupe 3 : Identité de l'application {#group-3-application-identity}

| Variable | Valeur par défaut pour Stalwart GKE | Remarques |
|---|---|---|
| `application_name` | `"stalwart"` | Nom de base pour toutes les ressources GCP et Kubernetes. **Ne pas modifier après le déploiement.** |
| `application_display_name` | `"Wiki.js"` | Un héritage du module à partir duquel le wrapper a été copié. C'est ce qui s'affiche dans la console GCP, dans la description de l'IP statique et dans les tableaux de bord — définissez-le sur `"Stalwart Mail Server"` ou une valeur similaire. |
| `application_description` | `"Wiki.js - The most powerful and extensible open source Wiki software"` | Également un héritage, mais **non utilisé** — la description de la charge de travail provient de `Stalwart_Common` (« Stalwart — open-source mail and collaboration server… »). |
| `application_version` | `"v0.16.26"` | Tag `stalwartlabs/stalwart`, transmis au build en tant que `STALWART_VERSION`. **Épinglez une version exacte** — cette valeur remplace la valeur par défaut de `_Common`. Une reconstruction (rebuild) sous un tag inchangé ne génère aucun diff Terraform. |

> **Avant la mise à jour de la v0.16.22 vers la v0.16.26.** Effectuez d'abord une sauvegarde. Pour revenir en arrière, installez un nouveau site avec
> `application_version = "v0.16.22"` et restaurez cette sauvegarde dedans. Cette méthode de retour en arrière n'a pas été testée, et
> la mise à jour d'un ancien site vers la v0.16.26 n'est pas documentée non plus.

---

## Groupe 4 : Exécution et mise à l'échelle {#group-4-runtime--scaling}

| Variable | Valeur par défaut pour Stalwart GKE | Remarques |
|---|---|---|
| `container_port` | `443` | **Aucun effet** — `App_GKE` récupère le port du conteneur à partir de `Stalwart_Common`, ce qui le fige à 443, l'écouteur HTTPS normal de Stalwart (jamais 8080, le port de démarrage/récupération). Les sondes TCP vérifient ce port. |
| `container_resources` | `{ cpu_limit = "1000m", memory_limit = "2Gi" }` | Également transmis à `Stalwart_Common` en tant que limites du conteneur. |
| `min_instance_count` | `1` | Conservez au moins un réplica — les e-mails doivent être reçus en continu. |
| `max_instance_count` | `3` | **Défini sur `1`.** Toute valeur supérieure à 1 crée un HorizontalPodAutoscaler (min `min_instance_count`, max cette valeur, mise à l'échelle sur l'utilisation du processeur et de la mémoire) et un PodDisruptionBudget. Un deuxième réplica nécessite le coordinateur de Stalwart, qui requiert Redis, ce que ce module ne configure pas. |
| `container_image_source` | `"custom"` | Construit l'image du wrapper. `"prebuilt"` déploierait une image sans le générateur `config.json` ; Stalwart ne trouverait alors aucune configuration et ouvrirait le port 8080. |
| `container_image` | `"stalwartlabs/stalwart"` | Référence de l'image de base. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image dans Artifact Registry. |
| `enable_cloudsql_volume` | `true` | **Aucun effet** — `Stalwart_Common` la définit toujours sur `false` (pas de sidecar Auth Proxy). |
| `service_annotations` / `service_labels` | `{}` | Appliqué au Service Kubernetes **uniquement lors de la création** ; `App_GKE` ignore les modifications ultérieures apportées à ceux-ci. |

---

## Groupe 5 : Variables d'environnement et secrets {#group-5-environment-variables--secrets}

Ces variables se comportent de manière identique à `App_GKE`. Voir [App_GKE](./App_GKE.md#group-5--environment-variables--secrets).

**Comportement spécifique à Stalwart :**

`Stalwart_Common` définit deux variables d'environnement, et `environment_variables` est fusionné par-dessus :

| Variable | Valeur par défaut | Objectif |
|---|---|---|
| `STALWART_PUBLIC_URL` | `""` | URL de base publiée pour la découverte OAuth, OIDC et JMAP. Vide : l'adresse `https` propre au site est utilisée. Le wrapper n'a pas d'entrée dédiée pour cela ; définissez-la via `environment_variables` une fois que vous disposez d'un domaine (par ex. `https://mail.example.com`). |
| `STALWART_DATASTORE_TYPE` | `"MySql"` | Le DataStore `@type` généré par le point d'entrée, dérivé des provisions du moteur `Stalwart_Common`. Ne le surchargez pas. |

Le point d'entrée lit également `STALWART_DB_USE_TLS` et `STALWART_DB_ALLOW_INVALID_CERTS` (tous deux par défaut à `false`) pour la connexion au DataStore ; les valeurs par défaut conviennent pour Cloud SQL sur l'IP privée.

**Administrateur — créé pour vous :**

Stalwart lit son administrateur à partir de `STALWART_RECOVERY_ADMIN`, avec la valeur `username:password`. Le module le crée (`admin` avec un mot de passe aléatoire) dans Secret Manager et nomme le secret dans la sortie `admin_secret`. Lisez-le avec :

```bash
gcloud secrets versions access latest --secret="<admin_secret>" --project "$PROJECT"
```

Connectez-vous sur `https://<service address>/admin`. Si la page indique « Sign-in is not configured », le site a été déployé avant le 28-12-2026 : mettez-le à jour, et le script de démarrage rétablira la page propre à Stalwart 0.16. Pour utiliser la vôtre à la place, stockez-la dans Secret Manager et associez-la ; le module n'en crée alors aucune :

```bash
printf 'admin:%s' "$(openssl rand -base64 24)" | \
  gcloud secrets create stalwart-recovery-admin --data-file=- --project "$PROJECT"
```

```hcl
secret_environment_variables = {
  STALWART_RECOVERY_ADMIN = "stalwart-recovery-admin"
}
```

> **Sites déployés avant le 25-12-2026.** Sans votre propre `STALWART_RECOVERY_ADMIN`, un tel site n'a pas
> d'administrateur : Stalwart n'affiche aucun mot de passe dans cette configuration, quoi qu'aient pu dire les versions antérieures de ce guide.
> Mettez à jour le déploiement pour en obtenir un. **Avec** le vôtre, les versions précédentes l'écrivaient en clair dans le
> journal du conteneur à chaque démarrage. Après la mise à jour, stockez un nouveau mot de passe dans votre secret, redémarrez le pod, et
> n'oubliez pas que les anciennes entrées de journal restent dans Cloud Logging jusqu'à l'expiration de leur période de rétention.

Les autres variables de secrets (`secret_rotation_period`, `secret_propagation_delay`, `protect_sensitive_environment_variables`) se comportent comme décrit dans [App_GKE](./App_GKE.md#group-5--environment-variables--secrets).

---

## Group 6: Kubernetes Service, Workload & Ports {#group-6-kubernetes-service-workload--ports}

| Variable | Valeur par défaut | Notes |
|---|---|---|
| `service_type` | `"LoadBalancer"` | Un équilibreur de charge réseau (Network Load Balancer) de passthrough externe (`networking.gke.io/load-balancer-type: External`). Les protocoles de messagerie en ont besoin — une passerelle (Gateway/Ingress) ne transporte que du HTTP. |
| `service_port` | `443` | Port de Service principal (nommé `http`), ciblant le port 443 du conteneur. |
| `session_affinity` | `"ClientIP"` | Les requêtes provenant d'une même IP client vont vers le même pod. |
| `workload_type` | `"StatefulSet"` | Identité stable plus le PVC par pod du groupe 7. |
| `namespace_name` | `""` | Dérivé du nom du service lorsqu'il est vide. |
| `enable_network_segmentation` | `false` | NetworkPolicies Kubernetes. |
| `termination_grace_period_seconds` | `30` | Secondes entre SIGTERM et SIGKILL. |

**Mappage des ports.** `extra_service_ports` (une entrée gérée par la plateforme, du groupe 0) ajoute les ports de messagerie au même Service. Chacun cible le même port sur le conteneur et utilise TCP :

| Port | Nom | Protocole |
|---|---|---|
| `443` | `http` | HTTPS — interface d'administration, JMAP, `/healthz/live`. TLS est terminé par Stalwart, et non par Google. |
| `25` | `smtp` | SMTP. Entrant uniquement en pratique — Google Cloud bloque le port 25 sortant. |
| `465` | `submissions` | Soumission SMTP (SMTP submission), TLS implicite. |
| `587` | `submission` | Soumission SMTP (STARTTLS). Le port est ouvert dans l'équilibreur de charge, mais Stalwart 0.16 ne crée aucun écouteur pour celui-ci : utilisez le port 465, ou ajoutez un écouteur sous **Settings › Network › Listeners** (**Paramètres › Réseau › Écouteurs**). |
| `993` | `imaps` | IMAP, TLS implicite. |
| `995` | `pop3s` | POP3, TLS implicite. |
| `4190` | `managesieve` | ManageSieve (vérifié pour renvoyer la bannière propre à Stalwart). |

L'IMAP en clair (143) et le POP3 en clair (110) sont omis à dessein — les ports en TLS implicite effectuent le même travail sans chemin d'identification en clair. Le port 8080 n'est pas publié. GKE crée automatiquement les règles de pare-feu pour un Service `LoadBalancer`. La description de la variable indique toujours qu'il est « déclaré mais NON transféré » (declared but NOT forwarded) ; ce texte est obsolète — `main.tf` le transfère vers `App_GKE`. |

---

## Groupe 7 : Charges de travail avec état {#group-7-stateful-workloads}

| Variable | Valeur par défaut | Notes |
|---|---|---|
| `stateful_pvc_enabled` | `true` | Un PVC par pod. |
| `stateful_pvc_mount_path` | `"/var/lib/stalwart"` | Répertoire de travail et état local de Stalwart. Les e-mails eux-mêmes sont stockés dans le DataStore Cloud SQL. |
| `stateful_pvc_size` | `"10Gi"` | Taille de chaque PVC. |
| `stateful_pvc_storage_class` | `"standard-rwo"` | PD équilibré. Les modèles de PVC (PVC templates) des StatefulSet sont immuables — choisissez la classe avant le premier déploiement. |
| `stateful_fs_group` | `0` | Pod `fsGroup`. |
| `stateful_headless_service`, `stateful_pod_management_policy`, `stateful_update_strategy` | `null` | Valeurs par défaut `App_GKE` (`OrderedReady`, `RollingUpdate`). |

`/etc/stalwart` n'est délibérément **pas** conservé — `config.json` est régénéré à partir des variables de la plateforme à chaque démarrage. |

---

## Groupe 9 : Politiques de fiabilité {#group-9-reliability-policies}

`enable_pod_disruption_budget` (`true`) et `pdb_min_available` (`"1"`). `App_GKE` crée le PDB uniquement lorsque `max_instance_count > 1` ; avec la valeur recommandée `max_instance_count = 1`, aucun PDB n'existe. Voir [App_GKE](./App_GKE.md). |

---

## Groupe 10 : Observabilité et santé {#group-10-observability--health}

Contrairement aux wrappers dont les sondes proviennent des variables propres au module `_Common`, `Stalwart GKE` transmet `startup_probe_config` et `health_check_config` à `Stalwart_Common`, de sorte que **ces deux entrées constituent les sondes du conteneur Stalwart**. |

**Sonde de démarrage (Startup probe) (`startup_probe_config`) :** |

| Champ | Valeur par défaut | Remarques |
|---|---|---|
| `type` | `"TCP"` | Connexion TCP vers `container_port` (443). Ne pas passer à HTTP — la sonde ne peut pas parler HTTPS. |
| `initial_delay_seconds` | `60` | |
| `timeout_seconds` | `5` | |
| `period_seconds` | `10` | |
| `failure_threshold` | `3` | |

**Sonde de vivacité (liveness) (`health_check_config`) :** `TCP`, `initial_delay_seconds = 60`, `timeout_seconds = 5`, `period_seconds = 30`, `failure_threshold = 3`.

**Ce que la sonde détecte.** Elle fait échouer un serveur qui n'a pas démarré (seul le port 8080 est alors lié). Elle ne fait **pas** échouer un serveur qui a démarré avec son DataStore connecté mais sans configuration de serveur — le port 443 est également lié dans cet état, et sur le déploiement vérifié, les ports 443 et 8080 ont tous deux répondu à `/healthz/live` par un code 200. Vérifier que le port 8080 est fermé relève des tâches de l'opérateur :

```bash
kubectl exec -n "$NS" <pod> -- curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8080/healthz/live
```

Un serveur entièrement configuré refuse cette connexion. **Ne réorientez pas une sonde défaillante vers le port 8080.**

`uptime_check_config` a pour valeur par défaut `{ enabled = false, path = "/" }`. Sans Gateway, le test de disponibilité (uptime check) de `App_GKE` est un test en HTTP pur (sans SSL) ciblant `service_port` sur l'adresse externe — mais Stalwart dessert le port 443 exclusivement via HTTPS, laissez-le donc désactivé.

---

## Groupe 11 : Jobs et services supplémentaires {#group-11-jobs--additional-services}

Aucun job d'initialisation n'est défini — conservez `initialization_jobs = []`. `cron_jobs` et `additional_services` se comportent comme dans [App_GKE](./App_GKE.md#group-11--workload-automation).

---

## Groupe 12 : CI/CD et Binary Authorization {#group-12-cicd--binary-authorization}

Identique à `App_GKE`. Voir [App_GKE](./App_GKE.md#group-12--cicd).

---

## Groupes 13 et 14 : Stockage {#groups-13-and-14-storage}

| Variable | Valeur par défaut | Notes |
|---|---|---|
| `enable_nfs` | `true` | Monte un partage NFS sur `nfs_mount_path` (`"/mnt/nfs"`). Stalwart ne le lit ni ne l'écrit ; son état réside sur le PVC et dans Cloud SQL. |
| `create_cloud_storage` | `true` | Crée le bucket générique `data` à partir de `storage_buckets`. `Stalwart_Common` ne déclare aucun bucket propre. |
| `gcs_volumes` | `[]` | Aucun montage GCS FUSE par défaut. |

Les entrées restantes concernant le stockage et la conservation des images se comportent comme dans [App_GKE](./App_GKE.md#group-13--nfs-storage).

---

## Groupe 15 : Redis {#group-15-redis}

`enable_redis` a pour valeur par défaut `false` ; laissez-le désactivé. Redis ne serait nécessaire que pour plusieurs réplicas, et la connexion Redis de Stalwart est une URL (`redis://user:pass@host:port`) dans laquelle une chaîne d'authentification Memorystore devrait être encodée en pourcentage — ce que le module ne fait pas.

---

## Groupe 16 : Base de données {#group-16-database}

| Variable | Valeur par défaut | Notes |
|---|---|---|
| `database_type` | `"MYSQL_8_0"` | Utilisé uniquement par la validation au moment du plan. Le moteur provisionné et rendu dans `config.json` est défini par `Stalwart_Common` (MySQL 8.0) ; le wrapper ne lui transmet pas cette valeur. |
| `application_database_name` / `application_database_user` | `"stalwart"` | **Inerte** — le socle nomme la base de données et l'utilisateur d'après le service. |
| `database_password_length` | `32` | Ne pas modifier sur un déploiement en cours d'exécution — cela écrit un nouveau mot de passe dans Secret Manager sans mettre à jour l'utilisateur de la base de données. |
| `enable_postgres_extensions` | `false` | Non applicable à MySQL ; conservez `false`. |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | `false` / `90` | Stalwart lit le mot de passe dans la variable d'environnement `DB_PASSWORD`, de sorte qu'un mot de passe pivoté prend effet lors du redémarrage du pod après la rotation. |

---

## Groupe 17 : Sauvegarde {#group-17-backup}

Identique à `App_GKE` : `backup_schedule` (`"0 2 * * *"`, un CronJob Kubernetes), `backup_retention_days` (`7` : le job de sauvegarde supprime ses propres archives antérieures à cette durée après qu'une nouvelle est terminée et conserve les trois plus récentes), ainsi que les entrées de restauration `enable_backup_import` / `backup_source` / `backup_file` / `backup_format`.

**Le PVC est inclus dans la sauvegarde planifiée.** Auparavant, la sauvegarde contenait la base de données, le partage NFS et le bucket, mais pas le PVC situé à `/var/lib/stalwart` (répertoire de travail et état local de Stalwart). Il existe un seul planning, le CronJob `SERVICE-files-export`. Il exécute d'abord la sauvegarde de la base de données (un job `SERVICE-files-database`), puis prend un instantané du disque et l'archive. Une exécution écrit une paire d'archives portant le même nom : `backups/backup-TIME.tar.gz` (la base de données, où se trouvent les e-mails, et le partage NFS, que Stalwart n'utilise pas) et `disk-backups/backup-TIME.tar.gz` (le PVC). Le CronJob `SERVICE-db-export` est conservé, suspendu (`kubectl get cronjob` indique `SUSPEND True`) ; un job créé manuellement à partir de celui-ci sauvegarde uniquement la base de données. Pour lancer une sauvegarde immédiate : `kubectl create job NAME --from=cronjob/SERVICE-files-export`. Les anciennes archives sont supprimées par paire. Une restauration sur un nouveau site nécessite les deux archives dans son bucket de backups : la première étape du pod `files-import` restaure le disque à partir de l'archive du même nom, et le pod ne démarre pas si cette archive est manquante. Voir [App_GKE](App_GKE.md), Groupe 17. Validé en conditions réelles sur Vaultwarden ; non exécuté sur Stalwart.

---

## Groupe 18 : Scripts SQL personnalisés {#group-18-custom-sql-scripts}

Identique à `App_GKE`. Les scripts s'exécutent sur la base de données Stalwart via l'IP privée. Ne modifiez pas les tables qui appartiennent à Stalwart.

---

## Groupe 19 : Domaine personnalisé, IP statique et tags réseau {#group-19-custom-domain-static-ip--network-tags}

| Variable | Valeur par défaut | Notes |
|---|---|---|
| `reserve_static_ip` | `true` | Réserve une IP externe statique **régionale** et l'associe au Service LoadBalancer, afin que les enregistrements MX et DNS disposent d'une cible stable. (Elle n'est pas appliquée lorsque Cloud Deploy est activé.) |
| `static_ip_name` | `""` | Généré automatiquement sous la forme `<service-name>-lb-ip` lorsqu'il est vide. |
| `enable_custom_domain` | `false` | Conservez `false`. `true` crée un Gateway, qui est strictement HTTP et fait double emploi avec le port 443 déjà présent sur le LoadBalancer — tout en consommant une autre IP externe. |
| `application_domains` | `[]` | Utilisé uniquement avec un Gateway. |
| `network_tags` | `["nfsserver"]` | Tags réseau des nœuds/pods. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster décide des tags de ses machines. |

---

## Groupes 20 à 22 : IAP, Cloud Armor et CDN, VPC Service Controls {#groups-2022-iap-cloud-armor--cdn-vpc-service-controls}

`enable_iap`, `enable_cloud_armor` et `enable_cdn` agissent tous sur un Gateway (HTTP) ; l'activation de Cloud Armor ou du CDN en crée un. Aucun d'eux ne protège les ports de messagerie sur le LoadBalancer. Les VPC Service Controls et la journalisation de l'audit (Groupe 22) sont identiques à ceux de [App_GKE](./App_GKE.md).

> Une personne autorisée à accéder à une application protégée par IAP réussit également la connexion Google des autres applications protégées par IAP dans le même projet :
> n'en prévoyez qu'une par projet, ou les mêmes personnes pour toutes. Plus de détails dans [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

---

## Règles de validation {#validation-guards}

`validation.tf` fait échouer le plan lorsque `min_instance_count > max_instance_count` ; lorsque `enable_redis = true` sans `redis_host` ni `enable_nfs` ; lorsque `enable_iap = true` sans les deux champs du client OAuth ; ou lorsque `enable_cloudsql_volume = true` avec `database_type = "NONE"`.

---

## Exploration du déploiement {#exploring-the-deployment}

### Console Google Cloud {#google-cloud-console}

- **Kubernetes Engine → Workloads** — Le StatefulSet Stalwart et son pod.
- **Kubernetes Engine → Gateways, Services & Ingress** — le Service LoadBalancer avec ses sept ports et son IP externe.
- **VPC network → IP addresses** — l'adresse `…-lb-ip` réservée.
- **SQL** — l'instance Cloud SQL hébergeant la base de données Stalwart.
- **Secret Manager** — le mot de passe de la base de données et l'administrateur (sortie `admin_secret` ou votre propre secret).

### gcloud CLI et kubectl {#gcloud-cli-and-kubectl}

```bash
# Cluster credentials
gcloud container clusters get-credentials <cluster-name> --region "$REGION" --project "$PROJECT"

# Namespace, pod, Service and PVC
NS=$(kubectl get ns -o name | grep stalwart | head -1 | cut -d/ -f2)
kubectl get statefulset,pods,svc,pvc -n "$NS"

# The ports published on the LoadBalancer
kubectl get svc -n "$NS" -o jsonpath='{range .items[*].spec.ports[*]}{.name}{"\t"}{.port}{"\n"}{end}'

# Startup lines written by the entrypoint (DataStore target, admin state)
kubectl logs -n "$NS" statefulset/"$(kubectl get statefulset -n "$NS" -o jsonpath='{.items[0].metadata.name}')" | grep '\[startup\]'

# Health from inside the pod (443 must answer; 8080 should refuse once configured)
POD=$(kubectl get pods -n "$NS" -o jsonpath='{.items[0].metadata.name}')
kubectl exec -n "$NS" "$POD" -- curl -sk -o /dev/null -w '%{http_code}\n' https://127.0.0.1:443/healthz/live
kubectl exec -n "$NS" "$POD" -- curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8080/healthz/live

# Database password secret
gcloud secrets list --project "$PROJECT" --filter="name~stalwart"
```

---

## Sorties du module {#module-outputs}

| Sortie | Description |
|---|---|
| `service_name` | Nom du Service Kubernetes |
| `namespace` | Espace de noms Kubernetes |
| `service_cluster_ip` | ClusterIP du Service |
| `service_external_ip` | IP externe du LoadBalancer — l'adresse vers laquelle pointent les clients de messagerie et les enregistrements MX |
| `service_url` | `https://` plus l'IP externe. Le navigateur affiche un avertissement tant que Stalwart ne dispose pas d'un certificat pour votre domaine. |
| `database_instance_name` / `database_name` / `database_user` | Instance Cloud SQL, base de données et utilisateur |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données |
| `database_host` | Renvoie toujours `127.0.0.1` (la valeur par défaut du proxy du socle) ; Stalwart se connecte en réalité à l'IP privée de Cloud SQL |
| `database_port` | Port de la base de données |
| `storage_buckets` | Buckets GCS créés |
| `container_image` | Image de conteneur utilisée pour le déploiement |
| `initialization_jobs` / `db_import_job` | Noms des jobs |
| `cicd_enabled` / `github_repository_url` | Statut CI/CD |
| `kubernetes_ready` | `true` lorsque l'adresse du cluster était joignable et que les ressources Kubernetes ont été déployées |
| `admin_password_secret` | Secret Secret Manager contenant l'administrateur généré au format user:mot_de_passe (la partie après les deux-points est le mot de passe). Vide lorsque vous fournissez votre propre STALWART_RECOVERY_ADMIN. |

---

## Pièges de configuration et valeurs par défaut judicieuses {#configuration-pitfalls--sensible-defaults}

> Niveaux de risque : **Critique** (perte de données, panne totale, faille de sécurité) — **Élevé** (service indisponible ou dégradation significative) — **Moyen** (fonction dégradée ou coût accru) — **Faible** (impact mineur).

| Variable | Valeur par défaut judicieuse | Risque | Conséquence d'une valeur incorrecte |
|---|---|---|---|
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | **Ne restaure que dans une base de données vide.** Effectuez donc la restauration sur un nouveau site. Sur un site contenant des données, l'importation s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans les logs du job indique l'autorisation ponctuelle qui permet de remplacer intentionnellement les données. |
| `startup_probe_config` / `health_check_config` | `type = "TCP"` | **Critique** | Une sonde `HTTP` ne peut pas vérifier le port 443 en HTTPS uniquement de Stalwart et provoquera l'échec d'un pod sain. Le port de la sonde est fixé à 443 par `Stalwart_Common` ; ne contournez jamais une sonde en échec en ciblant le port 8080, qui répond précisément lorsque Stalwart n'est pas configuré ou n'a pas démarré. |
| `container_image_source` | `"custom"` | **Critique** | Sans le wrapper, il n'y a pas de `config.json` ; Stalwart ouvre le port 8080 en mode amorçage et ne dessert aucun e-mail. |
| `STALWART_RECOVERY_ADMIN` | Créé par le module | **Élevé** | Toute personne pouvant lire le secret contrôle le serveur de messagerie. Ne placez pas la valeur dans `environment_variables`, où elle serait lisible. |
| `max_instance_count` | `1` | **Élevé** | La valeur par défaut `3` permet au HPA d'ajouter des réplicas, qui nécessitent un coordinateur adossé à Redis que le module ne configure pas, et crée un PDB. |
| Configuration du serveur (domaines, écouteurs, TLS) | Apply avec `stalwart-cli` après le déploiement | **Élevé** | Non réalisé par le module. Tant que ce n'est pas fait, le port 8080 reste ouvert dans le pod et il a été observé que les connexions TLS externes étaient fermées sans certificat. |
| Courrier sortant | Smart host sur le port 587 | **Élevé** | Google Cloud bloque le port de sortie 25 ; la livraison directe par MX vers d'autres domaines ne peut pas fonctionner. |
| `database_password_length` | Laisser inchangé | **Élevé** | Le modifier sur un déploiement en cours rompt l'authentification de la base de données. |
| `application_version` | Un tag de version exact | **Moyen** | Un rebuild sous un tag inchangé ne crée aucun nouveau template de pod ; `kubectl rollout restart` récupère l'image reconstruite (politique de pull `Always`). |
| `enable_custom_domain` / `enable_cloud_armor` / `enable_cdn` | `false` | **Moyen** | Chacun crée une Gateway qui transporte uniquement du trafic HTTP et consomme une autre IP externe ; les ports de messagerie ne sont pas affectés. |
| `reserve_static_ip` | `true` | **Moyen** | Avec `false`, le LoadBalancer obtient une IP éphémère qui change chaque fois que le Service est recréé — les enregistrements MX deviendraient obsolètes. |
| `stateful_pvc_storage_class` | Décider avant le premier apply | **Moyen** | Un disque existant conserve sa classe ; une modification ultérieure ne s'applique pas à lui. `stateful_pvc_size` peut augmenter lors d'une mise à jour, mais pas diminuer. |
| `application_display_name` | `"Stalwart Mail Server"` | **Faible** | La valeur par défaut fournie affiche `Wiki.js` dans la Console et les tableaux de bord. |
| `enable_nfs` | `false` si rien d'autre n'en a besoin | **Faible** | Utilise par défaut `true` et monte un partage NFS que Stalwart n'utilise jamais. |

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Stalwart sur GKE Autopilot](../labs/Stalwart_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque phase.
- [Module de configuration partagée commune Stalwart](Stalwart_Common.md) — la couche applicative sur laquelle ce module s'appuie.
