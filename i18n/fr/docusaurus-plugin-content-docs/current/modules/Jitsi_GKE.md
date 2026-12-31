---
title: "Module Jitsi GKE — Guide de configuration"
description: "Référence de configuration pour le déploiement de Jitsi sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Jitsi_GKE.md @ 3ab7d334 sha256:dc26d99c3fb6 -->

# Module Jitsi GKE — Guide de configuration {#jitsi-gke-module--configuration-guide}

Ce guide décrit toutes les variables de configuration disponibles dans le module `Jitsi_GKE`. `Jitsi_GKE` est un **module wrapper** qui combine le module d'infrastructure générique [`App_GKE`](./App_GKE.md) avec la configuration d'application partagée [`Jitsi_Common`](./Jitsi_Common.md) pour déployer [Jitsi Meet](https://jitsi.org/jitsi-meet/) — une solution de visioconférence open source basée sur un navigateur, sans compte requis pour participer — sur Google Kubernetes Engine (GKE) Autopilot.

La plupart des options de configuration de `Jitsi GKE` correspondent directement aux mêmes options de `App GKE`. Lorsqu'une variable a un comportement identique, ce guide fait référence au guide `App GKE` plutôt que de répéter la même documentation. Seules les variables et les valeurs par défaut **spécifiques à Jitsi** sont décrites en détail ici.

> **Remarque :** Les variables marquées comme *gérées par la plateforme* sont définies et maintenues par la plateforme. Vous n'avez normalement pas besoin de les modifier.

> **GKE uniquement :** Le videobridge de Jitsi transporte tout l'audio et la vidéo sur le **port UDP 10000** et doit annoncer une adresse publique fixe aux navigateurs. Cloud Run ne peut pas accepter l'UDP entrant, Jitsi n'est donc proposé que sur GKE.

---

## Coût de Jitsi Meet sur RAD et comparaison {#what-jitsi-meet-costs-on-rad-and-how-that-compares}

**Jitsi Meet sur RAD coûte environ 59 $ US par mois dans votre propre projet, plus des frais de module de 110 crédits (11 $ US) une fois par déploiement — sans compte requis pour que les appelants puissent se joindre et sans frais par participant.** Si vous n'en avez besoin que pour des événements spécifiques plutôt que de manière continue, consultez la section "Mettez-le en pause gratuitement" ci-dessous pour arrêter de payer sans perdre votre configuration. Jitsi n'est livré que sous forme de module GKE sur RAD ; Cloud Run ne peut pas accepter le trafic vidéo UDP entrant dont le videobridge de Jitsi a besoin, il n'y a donc pas de variante Cloud Run.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 110 crédits (11,00 $ US) | 99 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites, puis 2 crédits chacune, et rien à supprimer ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : le temps de build est toujours facturé à la minute | Identique |
| Coût d'exécution Google Cloud | Facturé par Google à votre propre compte de facturation, environ **59,11 $ US par mois** pour la configuration par défaut (tableau ci-dessous) | Mesuré à l'heure en crédits ; RAD publie **71 crédits par jour**, soit environ 2 130 par mois (environ 213 $ US au prix de la recharge ; estimé à partir des prix catalogue de Google, et incluant les frais de cluster) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde acheté minimum est conservé en réserve |

**Pourquoi les deux colonnes diffèrent.** Le chiffre géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ US par mois) et la fondation partagée du projet. Dans votre propre projet, le niveau gratuit de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que le chiffre du projet propre suppose. Il est estimé à partir des prix catalogue de Google, car il n'y a pas encore suffisamment d'historique GKE géré par RAD pour le mesurer, de sorte que la confirmation de déploiement ne le cite pas. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 $ US pour une recharge unique, moins sur un abonnement. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas de deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 1 vCPU / 2 Gio | 39,68 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5,00 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ US |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ si c'est votre seul cluster, sinon ~73 $ |
| **Total** | **environ 59,11 $ US** |

### Comparaison {#how-it-compares}

- Jitsi Meet lui-même est gratuit et open source sans niveau payant officiel, mais 8x8 — le responsable de Jitsi —
  vend une version hébergée sous sa propre marque ; nous n'avons pas pu obtenir un prix actuel et citables pour celle-ci au
  moment de la rédaction, nous ne citons donc pas de prix ici plutôt que de deviner.
- Le propre pod de Jitsi est modeste (1 vCPU, 2 Gio) mais le videobridge a besoin d'un point de terminaison UDP routable, ce qui est
  la partie qu'un simple VPS gère facilement : un Hetzner CPX22 ou un droplet DigitalOcean de 2 vCPU/4 Go (environ
  24 $/mois) est un moyen courant pour les gens d'auto-héberger Jitsi aujourd'hui, et un GCP Compute Engine e2-standard-2
  (environ 49 $/mois) le couvre confortablement.
- Ce que RAD ajoute par rapport à un VPS nu : le cluster GKE, le réseau et l'adresse publique fixe dont le
  videobridge a besoin sont provisionnés et câblés pour vous, plutôt que configurés à la main.

### Pausez gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Jitsi s'exécute dans un projet que RAD gère pour vous et que vous prévoyez d'y revenir (une pause entre deux cours, un creux saisonnier ou simplement l'incertitude quant à votre besoin le mois prochain), c'est la meilleure option, et cela ne coûte presque rien.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; on ne peut donc pas compter sur la restauration pour récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir pris des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet : c'est la suppression douce (soft delete) récupérable de 30 jours propre à Google. Contrairement à la suppression de Jitsi en tant que module unique, cela ne détruit pas un à un le cluster GKE, le pont vidéo (videobridge), le serveur de fichiers NFS et la mise en réseau : l'ensemble du projet s'arrête simplement et rien n'est facturé pendant cette attente, puisque la facturation est déjà dissociée.

La restauration, dans un délai de 30 jours et effectuée uniquement par le propriétaire du projet, demande à Google d'annuler la suppression du projet et rattaché son compte de facturation, puis vous invite à lancer un Update sur chaque déploiement pour confirmer que tout est revenu. Étant donné qu'aucun élément n'a été détruit individuellement, cet Update retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification et non d'une reconstruction, et un Update ne facture jamais à nouveau les frais de module. Les updates sont inclus dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.

Ce que cela implique : vous devez être propriétaire du projet (et non un projet dont RAD gère seulement la facturation), vous devez le restaurer vous-même dans les 30 jours (passé ce délai, Google le supprime définitivement) et la restauration est admise comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours respecter le seuil minimal du palier (100 crédits pour le palier sandbox que la plupart utilisent suffisent). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.

Une véritable lacune : les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du projet, et ce bucket conserve les objets supprimés pendant seulement 7 jours (suppression douce de Cloud Storage, telle que le module la configure), alors ne comptez pas dessus une fois que vous supprimez le projet, même si le projet lui-même reste récupérable pendant 30 jours. Jitsi Meet ne détient pas de données de réunion durables en soi — les salons sont éphémères — il y a donc de toute façon peu de risques de perdre autre chose que la configuration en supprimant le projet.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois que la fenêtre de 30 jours ci-dessus est passée, la solution de repli consiste à supprimer
Jitsi purement et simplement et à le redéployer plus tard.

- **Ce que coûte un redéploiement :** les frais de module à nouveau (les builds sont inclus) — les frais de module indiqués ci-dessus.
- **Quand cela en vaut la peine :** la suppression ne permet d'économiser de l'argent que si Jitsi restait inutilisé
  pendant environ 6 jours ou plus dans votre propre projet (environ 2 jours ou plus dans un projet géré par RAD). Les frais de gestion du cluster GKE et la VM NFS représentent la majeure partie des coûts d'exécution ici, de sorte que la suppression de Jitsi seule n'économise que sa propre part si l'un ou l'autre est partagé avec d'autres applications.
- **Conservez les données en premier.** Les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du déploiement, et
  ce bucket est supprimé avec lui — copiez la dernière sauvegarde (vers Google Drive, ou un bucket
  que vous conservez) avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant dispose
  de l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation
  définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie pour la sienne.
  Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute l'application pour un client à partir d'un
  portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible,
  la facturation est interrompue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le
  partenaire transfère le projet et les déploiements deviennent la propriété du client.
- Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR,
  par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud Billing Catalog ; frais RAD et estimation des crédits quotidiens de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Google Cloud : supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour le mécanisme de pause/restauration. Les prix changent ; vérifiez chaque source avant de vous fier à un chiffre.

---

## Référence de la configuration standard {#standard-configuration-reference}

Les domaines de configuration suivants sont fournis par le module sous-jacent `App_GKE`. Consultez les sections correspondantes du [Guide de configuration d'App_GKE](./App_GKE.md) pour obtenir la documentation complète.

| Domaine de configuration | Section du guide App_GKE | Notes spécifiques à Jitsi |
|---|---|---|
| Project & Identity | Group 1 — Project & Identity | Identique. `region` définit également l'IP statique du pont vidéo (videobridge). |
| Application Identity | Group 3 — Application Identity | `application_version` épingle **les quatre** images ; voir [Group 3](#group-3-application-identity). |
| Runtime & Scaling | Group 4 — Runtime & Scaling | `container_image_source = "prebuilt"`, `container_port = 80` ; voir [Group 4](#group-4-runtime--scaling). |
| Environment Variables & Secrets | Group 5 — Environment Variables & Secrets | Entrées spécifiques à Jitsi `public_url`, `xmpp_domain`, `enable_auth`, `enable_guests`, `timezone` ; voir [Group 5](#group-5-environment-variables--secrets). |
| GKE Backend Configuration | Group 6 — GKE Backend Config | `service_type = "ClusterIP"` ; ajoute `jvb_port` ; voir [Group 6](#group-6-gke-backend-configuration). |
| Additional Services | Group 11 — Workload Automation | prosody, jicofo et jvb sont fournis par `Jitsi Common` ; voir [Group 11](#group-11-workload-automation). |
| Storage — NFS | Group 13 — NFS Storage | Activé par défaut mais inutilisé par Jitsi ; voir [Group 13](#group-13-nfs). |
| Storage — GCS | Group 14 — Cloud Storage | Un bucket `data` est créé par défaut mais inutilisé par Jitsi ; voir [Group 14](#group-14-cloud-storage). |
| Database Configuration | Group 16 — Database Configuration | **Pas de base de données** — moteur fixé à `NONE` ; voir [Group 16](#group-16-database). |
| Backup Schedule & Retention | Group 17 — Backup & Maintenance | Pas d'export de base de données. La sauvegarde de fichiers conserve les comptes de connexion (`enable_auth`) ; voir les groupes 17 à 18 ci-dessous. |
| Custom SQL Scripts | Group 18 — Custom SQL Scripts | Non applicable (pas de base de données). |
| Observability & Health Checks | Group 10 — Observability | `startup_probe_config` / `health_check_config` **sont** les sondes web déployées ; voir [Group 10](#group-10-observability--health). |
| Cloud Armor WAF | Group 21 — Cloud Armor & CDN | Protège uniquement le point d'entrée web, pas l'équilibreur de charge UDP du jvb. |
| Identity-Aware Proxy | Group 20 — Identity-Aware Proxy | Protège uniquement le point d'entrée web. |
| Binary Authorization | Group 12 — CI/CD | Identique. |
| VPC Service Controls | Group 22 — VPC Service Controls & Audit Logging | Identique. |
| Secrets Store CSI Driver | Group 5 — Environment Variables & Secrets | Toujours activé — aucune configuration requise. |
| Traffic & Ingress | Group 19 — Access & Networking | Web via la passerelle (Gateway) ; médias via un LoadBalancer UDP séparé. |
| Custom Domain & Static IP | Group 19 — Access & Networking | Définissez `public_url` pour faire correspondre ; voir [Group 19](#group-19-custom-domain--networking). |
| Cloud Build Triggers | Group 12 — CI/CD | Identique. |
| Cloud Deploy Pipeline | Group 12 — CI/CD | Identique. |
| Image Mirroring | Group 4 — Runtime & Scaling | S'applique à l'image web. |
| Pod Disruption Budgets | Group 9 — Reliability | Activé par défaut pour la charge de travail web. |
| Redis Cache | Group 15 — Redis Cache | Non utilisé par les composants Jitsi. |

---

## Lien entre Jitsi GKE et App GKE {#how-jitsi-gke-relates-to-app-gke}

`Jitsi GKE` transmet ses variables à `App GKE` et ajoute un sous-module `Jitsi Common` qui fournit la configuration spécifique à Jitsi. Il crée également une ressource propre. Les principaux effets sont les suivants :

1. **Quatre images, un tag.** `jitsi/web` est le conteneur principal ; `jitsi/prosody`, `jitsi/jicofo` et `jitsi/jvb` sont fournis en tant que `additional_services`. Tous quatre utilisent le tag `application_version` (par défaut `stable-11031`). Il n'est pas pris en charge de mélanger les versions — jicofo et jvb utilisent un protocole versionné pour communiquer avec prosody — et aucune des images ne possède de tag `latest`.
2. **Pas de build, pas de base de données.** `container_image_source = "prebuilt"` : les images amont sont entièrement configurées par le biais de variables d'environnement, il n'y a donc pas de Dockerfile. `database_type` est fixé à `NONE` par `Jitsi Common` ; aucune instance Cloud SQL, utilisateur de base de données ou job d'initialisation n'est créé.
3. **Une adresse réservée pour le pont vidéo.** Le wrapper crée une adresse IP externe régionale `google_compute_address` nommée `<service-name>-jvb` et la transmet à jvb en tant que `JVB_ADVERTISE_IPS` (et `DOCKER_HOST_ADDRESS`). jvb communique cette adresse aux navigateurs dans les candidats ICE, elle doit donc être connue avant le démarrage de jvb — l'adresse IP d'un LoadBalancer éphémère n'est connue qu'après. `JVB_DISABLE_STUN = "true"` car l'adresse annoncée est déjà publique.
4. **Médias sur leur propre LoadBalancer UDP.** Le Service de jvb est un `LoadBalancer` sur le **port UDP 10000** épinglé à cette adresse. GCP ne permet pas à un service LoadBalancer de mélanger TCP et UDP, jvb ne peut donc pas partager le Service web. Il n'y a pas de solution de repli (fallback) TCP dans ce build.
5. **Web derrière la passerelle (Gateway).** `service_type = "ClusterIP"` ; le navigateur atteint `jitsi/web` sur le port 80 via la passerelle L7, qui termine le trafic TLS. Le conteneur a pour instruction de ne pas effectuer lui-même le TLS (`ENABLE_LETSENCRYPT = 0`, `DISABLE_HTTPS = 1`).
6. **prosody est trouvé par le nom du Service.** Le docker-compose amont accède à prosody via un alias réseau. Kubernetes n'en propose pas, le wrapper calcule donc le nom complet du Service prosody (`<service-name>-prosody.<namespace>.svc.cluster.local`) à partir du même module `deployment_id` que celui utilisé par `App GKE` et le définit comme `XMPP_SERVER`. Le nom court ne suffit pas : nginx du conteneur web ne peut pas le résoudre et aucune réunion ne pourrait démarrer.
7. **Mots de passe de composants générés.** `Jitsi Common` génère `JICOFO_AUTH_PASSWORD` et `JVB_AUTH_PASSWORD`, les stocke dans Secret Manager (réplication régionale gérée par l'utilisateur), et les trois conteneurs backend les lisent à partir du même Secret Kubernetes, de sorte que prosody provisionne les comptes avec exactement les mots de passe utilisés par les composants.
8. **Les sondes atteignent le conteneur déployé.** Contrairement à certains wrappers, `Jitsi GKE` transmet `startup_probe_config` et `health_check_config` dans `Jitsi Common` en tant que `startup_probe`/`liveness_probe` du conteneur web, de sorte que leur modification met à jour les sondes déployées. Les conteneurs backend ne comportent aucune sonde.

---

## Groupe 1 : Projet et identité {#group-1-project--identity}

Identique à `App_GKE`. Voir [App_GKE](./App_GKE.md#group-1--project--identity).

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | *(obligatoire)* | Projet GCP dans lequel `Services_GCP` a été déployé. |
| `tenant_id` | `"demo"` | 1 à 7 caractères alphanumériques minuscules ajoutés aux noms de ressources. |
| `region` | `"us-central1"` | Région de repli lorsque la découverte de sous-réseau VPC ne peut pas en déterminer une. La région découverte (ou de repli) est également l'endroit où l'IP statique jvb et les deux réplicas Secret Manager sont créés. |

---

## Groupe 2 : Environnement de déploiement {#group-2-deployment-environment}

Identique à `App_GKE` : `support_users` (`[]`) reçoivent les alertes de surveillance ; `resource_labels` (`{}`) sont appliqués à chaque ressource.

---

## Groupe 3 : Identité de l'application {#group-3-application-identity}

| Variable | Valeur par défaut Jitsi GKE | Valeur par défaut App GKE | Notes |
|---|---|---|---|
| `application_name` | `"jitsi"` | `"gkeapp"` | Nom de base pour toutes les ressources GCP et Kubernetes. **Ne pas modifier après le déploiement.** |
| `application_display_name` | `"Jitsi Meet"` | `"App GKE Application"` | Affiché dans l'interface utilisateur de la plateforme. Peut être modifié librement. |
| `application_description` | `"Jitsi Meet — open-source video conferencing: browser-based meetings with no account required."` | — | Étiquette descriptive. |
| `application_version` | `"stable-11031"` | `"1.0.0"` | Étiquette appliquée à **toutes les quatre** images. Ne la modifiez que pour une autre `stable-NNNN` publiée qui existe pour web, prosody, jicofo et jvb. |

---

## Groupe 4 : Exécution et mise à l'échelle {#group-4-runtime--scaling}

| Variable | Valeur par défaut Jitsi GKE | Notes |
|---|---|---|
| `container_image_source` | `"prebuilt"` | Conservez `"prebuilt"`. Jitsi ne fournit pas de Dockerfile ; `"custom"` rendrait une étape Cloud Build sans Dockerfile à construire. |
| `container_image` | `"jitsi/web"` | L'image web ; l'étiquette provient de `application_version`. |
| `enable_image_mirroring` | `true` | Met en miroir l'image web dans Artifact Registry. |
| `container_port` | `80` | Fixé par `Jitsi Common` — `jitsi/web` sert du HTTP simple sur le port 80. |
| `container_resources` | `{ cpu_limit = "1000m", memory_limit = "2Gi" }` | S'applique uniquement au conteneur **web**, et seules les limites sont transmises. Les conteneurs backend ont des limites fixes : prosody `1000m`/`1Gi`, jicofo `1000m`/`2Gi`, jvb `1000m`/`2Gi`. |
| `min_instance_count` | `1` | Réplicas web minimum. |
| `max_instance_count` | `3` | Réplicas web maximum. prosody, jicofo et jvb sont fixés à **un réplica chacun** et ne sont pas mis à l'échelle par ces variables. |
| `enable_cloudsql_volume` | `false` | Pas de base de données. Le fait de le définir `true` est rejeté au moment de la planification pendant `database_type = "NONE"`. |

Les variables d'exécution restantes (`deploy_application`, `container_build_config`, `cloudsql_volume_mount_path`, `service_annotations`, `service_labels`) se comportent comme décrit dans [App_GKE](./App_GKE.md#group-4--runtime--scaling).

---

## Groupe 5 : Variables d'environnement et secrets {#group-5-environment-variables--secrets}

Ces variables spécifiques à Jitsi sont transmises à `Jitsi Common` :

| Variable | Valeur par défaut | Description |
|---|---|---|
| `public_url` | `""` | URL publique utilisée par les navigateurs, par exemple `"https://meet.example.com"`. Définie comme `PUBLIC_URL` sur web et prosody et inscrite dans la configuration servie par l'application web — une valeur incorrecte entraîne le chargement d'une page qui ne parvient ensuite pas à se connecter. Laissez vide pour utiliser l'adresse propre du site (sortie `service_url`). |
| `xmpp_domain` | `"meet.jitsi"` | Racine de la famille de domaines XMPP internes. Les sous-domaines `auth.`, `guest.`, `muc.`, `internal-muc.` et `recorder.` en découlent. Ce sont les hôtes virtuels de prosody, jamais résolus dans le DNS public. Les quatre conteneurs doivent être en accord — conservez la valeur par défaut sauf si vous savez pourquoi vous la modifiez. |
| `enable_auth` | `false` | `ENABLE_AUTH` : exiger une authentification pour **créer** une salle. |
| `enable_guests` | `true` | `ENABLE_GUESTS` : permettre à des participants non authentifiés de rejoindre des salles créées par un utilisateur authentifié. |
| `timezone` | `"UTC"` | `TZ` sur chaque conteneur. |

**Comptes pour `enable_auth = true` :** personne ne peut ouvrir de salle tant que vous n'avez pas créé de compte. Les utilisateurs se connectent avec leur nom complet, par exemple `ada@meet.jitsi` :

```bash
PROSODY="kubectl exec -it -n $NAMESPACE deploy/<service-name>-prosody -- prosodyctl --config /config/prosody.cfg.lua"
$PROSODY adduser ada@meet.jitsi      # asks for the password
$PROSODY passwd ada@meet.jitsi       # change it
$PROSODY deluser ada@meet.jitsi
```

Les comptes se trouvent sur le disque propre de prosody et survivent aux redémarrages et aux mises à jour. Ce disque est supprimé avec le déploiement, et si `xmpp_domain` est modifié, les comptes ne s'appliquent plus. Pendant le remplacement de prosody (moins d'une minute), les réunions en cours sont interrompues.

> **Sites déployés avant le 25-12-2026** conservaient ces comptes uniquement dans le conteneur. Créez-les à nouveau après la mise à jour.

**Variables d'environnement définies par le module sur `jitsi/web` :**

| Variable | Valeur |
|---|---|
| `PUBLIC_URL` | `var.public_url`, ou l'adresse propre du site si vide |
| `XMPP_DOMAIN`, `XMPP_AUTH_DOMAIN`, `XMPP_GUEST_DOMAIN`, `XMPP_MUC_DOMAIN`, `XMPP_INTERNAL_MUC_DOMAIN`, `XMPP_RECORDER_DOMAIN` | Dérivées de `xmpp_domain` |
| `XMPP_SERVER` | `<service-name>-prosody.<namespace>.svc.cluster.local` |
| `XMPP_BOSH_URL_BASE` | `http://<service-name>-prosody.<namespace>.svc.cluster.local:5280` |
| `XMPP_WEBSOCKET` | `/xmpp-websocket` (un chemin sur l'origine publique, proxifié par web) |
| `ENABLE_AUTH`, `ENABLE_GUESTS` | `"1"`/`"0"` à partir des variables ci-dessus |
| `ENABLE_LETSENCRYPT` | `"0"` |
| `DISABLE_HTTPS` | `"1"` |

Les entrées `environment_variables` sont fusionnées **par-dessus** celles-ci sur le conteneur web (elles n'atteignent pas prosody, jicofo ou jvb). `secret_environment_variables` s'ajoute aux deux mots de passe de composants générés.

**Secrets créés par `Jitsi Common` :**

| Secret | Variable d'env. | Lu par |
|---|---|---|
| `secret-<prefix>-jitsi-jicofo-auth` | `JICOFO_AUTH_PASSWORD` | prosody, jicofo |
| `secret-<prefix>-jitsi-jvb-auth` | `JVB_AUTH_PASSWORD` | prosody, jvb |

Tous deux sont des valeurs aléatoires de 32 caractères sans caractères spéciaux, répliquées uniquement dans la région du déploiement (`user_managed`), car la politique d'emplacement des dossiers sur les projets gérés par RAD refuse les secrets `global`.

Les variables restantes (`protect_sensitive_environment_variables`, `secret_propagation_delay`, `secret_rotation_period`) se comportent tel que décrit dans [App_GKE](./App_GKE.md#group-5--environment-variables--secrets).

---

## Groupe 6 : Configuration du backend GKE {#group-6-gke-backend-configuration}

| Variable | Valeur par défaut Jitsi GKE | Notes |
|---|---|---|
| `service_type` | `"ClusterIP"` | Le Service web. La passerelle a déjà une adresse externe ; un `LoadBalancer` ici alloue une **deuxième** IP externe pour la même surface HTTP, ce qui, sur un projet soumis à un quota, peut laisser les équilibreurs de charge web et jvb bloqués dans `<pending>`. |
| `service_port` | `80` | Port sur le Service web. |
| `jvb_port` | `10000` | Port UDP du Service videobridge et `JVB_PORT`. Le Service jvb est toujours `LoadBalancer` et toujours UDP. |
| `session_affinity` | `"ClientIP"` | Affinité du Service web. |
| `workload_type` | `"Deployment"` | La charge de travail web. |
| `termination_grace_period_seconds` | `30` | — |
| `deployment_strategy` | `null` | Déclaré mais non référencé — sans effet. |

`namespace_name` et `enable_network_segmentation` se comportent comme décrit dans [App_GKE](./App_GKE.md#group-6--gke-backend-config).

---

## Groupe 7 : Charges de travail avec état {#group-7-stateful-workloads}

Identique à `App_GKE`. Les seules données stockées sont les comptes de connexion, sur un disque de 1 Go propre à prosody ; par conséquent, `stateful_pvc_enabled` (par défaut `false`) doit rester désactivé.

---

## Groupe 9 : Politiques de fiabilité {#group-9-reliability-policies}

| Variable | Valeur par défaut | Notes |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Crée un PodDisruptionBudget pour la charge de travail web. |
| `pdb_min_available` | `"1"` | Avec un seul réplica web, cela signifie que les évictions volontaires (mises à niveau de nœuds) attendent un remplacement. |

---

## Groupe 10 : Observabilité et santé {#group-10-observability--health}

`startup_probe_config` et `health_check_config` sont transmis à `Jitsi Common` en tant que sondes de démarrage et de vivacité du conteneur **web**, ce sont donc les sondes qui s'exécutent réellement.

| Sonde | Chemin | Délai initial | Délai d'expiration | Période | Seuil d'échec |
|---|---|---|---|---|---|
| Démarrage (`startup_probe_config`) | `/` (HTTP) | 60 s | 5 s | 10 s | 3 |
| Vivacité (`health_check_config`) | `/` (HTTP) | 60 s | 5 s | 30 s | 3 |

prosody, jicofo et jvb n'ont pas de sondes, donc un conteneur backend qui est en cours d'exécution mais non connecté (par exemple jvb refusé par prosody) n'est pas redémarré automatiquement — vérifiez leurs journaux.

`uptime_check_config` est par défaut `{ enabled = false, path = "/" }`. `alert_policies` se comporte comme décrit dans [App_GKE](./App_GKE.md#group-10--observability).

---

## Groupe 11 : Automatisation des charges de travail {#group-11-workload-automation}

`Jitsi Common` fournit toujours trois `additional_services` ; vos propres entrées `additional_services` leur sont **ajoutées**.

| Service | Image | Type de service | Ports | Limites |
|---|---|---|---|---|
| `prosody` | `jitsi/prosody:<version>` | ClusterIP | TCP 5222, 5280 (`bosh`), 5347 (`xmpp-component`) | `1000m` / `1Gi` |
| `jicofo` | `jitsi/jicofo:<version>` | ClusterIP | TCP 8888 (requis pour construire un Service ; rien ne s'y connecte) | `1000m` / `2Gi` |
| `jvb` | `jitsi/jvb:<version>` | **LoadBalancer** sur l'IP réservée | **UDP** `jvb_port` (10000) | `1000m` / `2Gi` |

Chacun exécute un réplica. jicofo rejoint le MUC `jvbbrewery` sur le domaine MUC interne pour découvrir le pont ; prosody provisionne les comptes `focus` (jicofo) et `jvb`.

`initialization_jobs` est vide (Jitsi n'en a pas besoin) et `cron_jobs` se comporte comme décrit dans [App_GKE](./App_GKE.md#group-11--workload-automation).

---

## Groupe 12 : CI/CD et intégration GitHub {#group-12-cicd--github-integration}

Identique à `App_GKE`. Voir [App_GKE](./App_GKE.md#group-12--cicd). Variables : `enable_cicd_trigger`, `github_repository_url`, `github_token`, `github_app_installation_id`, `cicd_trigger_config`, `enable_cloud_deploy`, `cloud_deploy_stages`, `enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses buckets et ses fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

---

## Groupe 13 : NFS {#group-13-nfs}

| Variable | Valeur par défaut | Notes |
|---|---|---|
| `enable_nfs` | `true` | Monte le partage NFS `Services_GCP` dans le pod web. Aucun composant Jitsi ne le lit ou ne l'écrit. |
| `nfs_mount_path` | `"/mnt/nfs"` | — |

`nfs_volume_name`, `nfs_instance_name` et `nfs_instance_base_name` se comportent comme décrit dans [App_GKE](./App_GKE.md#group-13--nfs-storage).

---

## Groupe 14 : Cloud Storage {#group-14-cloud-storage}

`create_cloud_storage = true` avec la valeur par défaut `storage_buckets = [{ name_suffix = "data" }]` crée un bucket. Jitsi ne l'utilise pas, et `Jitsi Common` ne déclare aucun bucket propre. Les variables restantes de stockage et de rétention d'images se comportent comme décrit dans [App_GKE](./App_GKE.md#group-14--cloud-storage).

---

## Groupe 15 : Redis {#group-15-redis}

`enable_redis` (par défaut `false`), `redis_host`, `redis_port`, `redis_auth` se comportent comme dans [App_GKE](./App_GKE.md#group-15--redis-cache). Aucun composant Jitsi n'utilise Redis.

---

## Groupe 16 : Base de données {#group-16-database}

Jitsi n'a pas de base de données. `Jitsi Common` définit `database_type = "NONE"` dans la configuration de l'application, et c'est ce que `App GKE` provisionne quelle que soit la propre valeur `database_type` du wrapper (par défaut `"NONE"`), qui ne fait qu'alimenter les gardes de validation au moment de la planification. `application_database_name`/`application_database_user` (`"jitsi"`), `database_password_length`, les variables d'extension PostgreSQL/MySQL, `enable_auto_password_rotation` et les alias `db_*_env_var_name` n'ont aucun effet.

---

## Groups 17–18: Backup & Maintenance, Custom SQL {#groups-1718-backup--maintenance-custom-sql}

Il n'y a pas d'exportation de base de données ni de SQL personnalisé. Étant donné que le disque partagé (`enable_nfs`) et le bucket `data` sont activés par défaut, le socle crée tout de même le CronJob `SERVICE-files-export` sur `backup_schedule` (voir [App_GKE](App_GKE.md), groupe 17) : il archive le dossier du site sur le disque partagé et copie le bucket `data` (aucun des deux n'est utilisé par Jitsi), puis le disque du service `prosody`, qui héberge les comptes avec lesquels les utilisateurs se connectent (`enable_auth = true`), sous la forme de `disk-backups/prosody/backup-TIME.tar.gz`. `enable_backup_import = true` permet de restaurer les comptes dans un nouveau site ; sans comptes, rien ne vaut la peine d'y être restauré. `enable_custom_sql_scripts` est rejeté au moment du plan tandis que `database_type = "NONE"`. 

---

## Groupe 19 : Domaine personnalisé et réseau {#group-19-custom-domain--networking}

Identique à `App_GKE`. Voir [App_GKE](./App_GKE.md#group-19--access--networking).

| Variable | Valeur par défaut | Notes |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionne la passerelle pour le Service web. |
| `application_domains` | `[]` | Vide utilise un nom d'hôte `nip.io` gratuit dérivé de l'IP réservée de la passerelle, avec un certificat géré par Google. |
| `reserve_static_ip` | `true` | IP statique globale pour la passerelle (séparée de l'IP régionale jvb). |

> **Définissez `public_url` pour correspondre.** Lors de la diffusion sur un domaine personnalisé, définissez `public_url = "https://<your-domain>"`. Les navigateurs n'accordent l'accès à la caméra et au microphone que sur des origines sécurisées (HTTPS), testez donc les appels via l'URL HTTPS.

---

## Groups 20–22: IAP, Cloud Armor, VPC Service Controls {#groups-2022-iap-cloud-armor-vpc-service-controls}

Identique à `App_GKE` — voir [App_GKE](./App_GKE.md#group-20--identity-aware-proxy). IAP et Cloud Armor s'appliquent à la passerelle (le point d'entrée web). Ils ne se situent **pas** en amont de l'équilibreur de charge UDP jvb, qui doit accepter les flux média en provenance du réseau de chaque participant.

> Une personne autorisée à accéder à une application via IAP valide également la connexion Google des autres applications protégées par IAP dans le même projet :
> n'en prévoyez qu'une par projet, ou autorisez les mêmes personnes sur l'ensemble des applications. Plus de détails dans [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

---

## Exploration du déploiement {#exploring-the-deployment}

### Console Google Cloud {#google-cloud-console}

**Charges de travail :** **Kubernetes Engine → Charges de travail**, filtré sur l'espace de noms du déploiement, affiche quatre déploiements — la charge de travail web plus `<service-name>-prosody`, `<service-name>-jicofo` et `<service-name>-jvb`.

**Services :** **Kubernetes Engine → Passerelles, Services et Ingress** affiche le Service web (ClusterIP), les Services prosody et jicofo (ClusterIP) et le Service jvb (`LoadBalancer`, UDP).

**Adresses IP :** **Réseau VPC → Adresses IP** répertorie l'adresse régionale `*-jvb` et l'adresse globale de la passerelle.

**Secrets :** **Sécurité → Secret Manager** répertorie les secrets `*-jicofo-auth` et `*-jvb-auth`.

### gcloud CLI et kubectl {#gcloud-cli-and-kubectl}

```bash
# Cluster credentials
gcloud container clusters get-credentials CLUSTER_NAME --region=REGION --project=PROJECT_ID

# All four workloads and their Services
kubectl get deploy,pods,svc -n NAMESPACE

# The videobridge's reserved address and its UDP forwarding rule
gcloud compute addresses list --project=PROJECT_ID --filter="name~jvb"
gcloud compute forwarding-rules list --project=PROJECT_ID --filter="IPProtocol=UDP"

# jicofo has authenticated to prosody and found the bridge
kubectl logs -n NAMESPACE deploy/SERVICE_NAME-jicofo | grep -E "authenticated|addJvbAddress"

# jvb advertises the public address (StaticMappingCandidateHarvester ... mask=<public-ip>)
kubectl logs -n NAMESPACE deploy/SERVICE_NAME-jvb | grep StaticMapping

# The web front end
curl -s -o /dev/null -w "%{http_code}\n" SERVICE_URL/
```

---

## Sorties du module {#module-outputs}

`Jitsi GKE` expose les sorties standard `App_GKE`. Celles qui sont pertinentes pour Jitsi :

| Sortie | Description |
|---|---|
| `service_name` | Nom du Service Kubernetes web (également le préfixe des Services prosody/jicofo/jvb) |
| `service_url` | URL du point d'entrée web (l'URL `nip.io` de la passerelle lorsqu'aucun domaine personnalisé n'est défini) |
| `service_external_ip` | IP de l'équilibreur de charge externe (si l'IP statique est réservée) |
| `namespace` | Espace de noms Kubernetes |
| `deployment_id` / `resource_prefix` | Identifiants de nommage |
| `storage_buckets` | Buckets GCS créés |
| `container_image` | Image du conteneur web |
| `kubernetes_ready` | `true` lorsque le point de terminaison du cluster était accessible et que les ressources Kubernetes étaient déployées |

Les sorties de la base de données sont vides. Il n'y a pas de sortie pour l'adresse jvb — lisez-la à partir du Service jvb ou de l'adresse de calcul `*-jvb`.

---

## Pièges de configuration et valeurs par défaut judicieuses {#configuration-pitfalls--sensible-defaults}

> Niveaux de risque : **Critique** (perte de données, panne totale, faille de sécurité) — **Élevé** (service indisponible ou dégradation importante) — **Moyen** (fonctionnalité dégradée ou coût accru) — **Faible** (impact mineur).

| Variable / condition | Valeur par défaut judicieuse | Risque | Conséquence d'une valeur incorrecte |
|---|---|---|---|
| `project_id` | _(requis)_ | **Critique** | Pas de valeur par défaut — le déploiement échoue immédiatement. |
| UDP 10000 bloqué vers l'IP du jvb | — | **Critique** | Les appels rejoignent la session et listent les participants mais ne véhiculent ni audio ni vidéo. Il n'y a pas de solution de repli en TCP. Vérifiez les réseaux clients et tout pare-feu placé devant eux. |
| `application_version` | `"stable-11031"` | **Élevé** | Les quatre images prennent ce tag. Un tag manquant sur une seule image fait échouer le pull de ce pod ; les versions incompatibles entre composants ne sont pas prises en charge. |
| `public_url` | `""` | **Élevé** | Écrit dans la configuration servie. Une valeur qui ne correspond pas à l'URL visitée par les utilisateurs donne une page qui se charge mais ne parvient pas à se connecter. |
| `xmpp_domain` | `"meet.jitsi"` | **Élevé** | Chaque conteneur en déduit ses hôtes virtuels XMPP ; sa modification est rarement nécessaire et une incohérance empêche la liaison des composants. |
| `service_type` | `"ClusterIP"` | **Moyen** | `"LoadBalancer"` ajoute une deuxième IP externe pour la surface web et peut épuiser le quota d'adresses externes du projet, laissant l'équilibreur de charge du jvb `<pending>`. |
| `jvb_port` | `10000` | **Élevé** | Sa modification modifie conjointement le Service et `JVB_PORT` ; toute liste d'autorisation côté client doit également être mise à jour. |
| `container_image_source` | `"prebuilt"` | **Élevé** | `"custom"` n'a pas de Dockerfile à builder ; le build échoue. |
| `enable_auth` | `false` | **Moyen** | Sans authentification, quiconque peut accéder à l'URL peut créer des salons. |
| `enable_cloudsql_volume` | `false` | **Faible** | `true` est rejeté au moment du plan (pas de base de données). |
| `enable_nfs` / `create_cloud_storage` | `true` / `true` | **Faible** | Provisionné mais inutilisé par Jitsi — un coût minime et évitable. |
| `max_instance_count` | `3` | **Faible** | Met à l'échelle uniquement la couche web ; cela n'ajoute pas de capacité de passerelle vidéo. |
| `enable_pod_disruption_budget` | `true` | **Faible** | Avec un seul réplica web, le drainage des nœuds attend qu'un pod de remplacement soit prêt. |

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Jitsi sur GKE Autopilot](../labs/Jitsi_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Jitsi Common — Configuration d'application partagée](Jitsi_Common.md) — la configuration spécifique à Jitsi sur laquelle ce module s'appuie.
