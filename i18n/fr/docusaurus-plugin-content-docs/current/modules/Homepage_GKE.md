---
title: "Homepage on GKE Autopilot"
description: "Référence de configuration pour déployer Homepage sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Homepage_GKE.md @ 3ab7d334 sha256:9727385077cd -->

# Homepage on GKE Autopilot {#homepage-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Homepage_GKE.png" alt="Homepage on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

[Homepage](https://gethomepage.dev/) (gethomepage/homepage) est un tableau de bord et lanceur de services auto-hébergé hautement personnalisable — une application Next.js 16 / Node 22 dont toute la configuration (services, favoris, widgets, disposition) tient dans quelques fichiers YAML, avec des widgets optionnels de statut/statistiques en direct pour vos autres applications auto-hébergées. Ce module déploie Homepage sur **GKE Autopilot** par-dessus le socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Homepage ainsi que sur la manière de les explorer et de les exploiter depuis la Google Cloud Console et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, entrée (ingress), mise à l'échelle automatique, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Homepage sur RAD, et comment cela se compare {#what-homepage-costs-on-rad-and-how-that-compares}

**L'exécution du pod Homepage sur GKE Autopilot dans votre propre projet Google Cloud coûte environ 40,29 $/mois en frais Google Cloud**, en plus d'un frais de module RAD unique de 40 crédits facturé une fois au moment du déploiement. Homepage est l'application la plus légère de ce lot de loin — un tableau de bord statique sans base de données propre — de sorte que son coût d'exécution dans votre propre projet est proche du plancher de ce que coûte tout déploiement Cloud Run. Dans un projet géré par RAD, les frais de module tombent à 36 crédits (10 % de moins) et le coût d'exécution est mesuré à l'heure en crédits au lieu d'être facturé directement par Google — voir [Mettez-le en pause gratuitement](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous pour le seul avantage géré par RAD qu'un VPS auto-hébergé ne peut égaler — ou voir le [guide Cloud Run](Homepage_CloudRun.md) pour l'option à moindre coût.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module (unique) | 40 crédits | 36 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût d'exécution Google Cloud | 40,29 $/mois, facturé par Google au prix catalogue | ~74 crédits/jour, mesuré au prix catalogue plus la marge de RAD |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | US$/mois (prix catalogue Google, us-central1) |
|---|---|
| Pod GKE Autopilot, 1x vCPU / 0,5 GiB | 34,29 $ |
| Cloud NAT et réseau | 5,00 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ |
| Frais de gestion de cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ si c'est votre seul cluster, sinon ~73 $ |
| **Total** | **40,29 $** |

*Les frais de gestion de cluster GKE sont exclus du total ci-dessus car ils sont partagés entre toutes les applications GKE du projet — 0 $ si c'est la seule, sinon environ 73 $/mois répartis entre le nombre d'applications que vous exécutez.*

### Comment cela se compare {#how-it-compares}

- Une comparaison auto-gérée : Hetzner CPX22 (2 vCPU/4 Go) coûte environ 24 $/mois, un Droplet DigitalOcean 2 vCPU/4 Go coûte le même prix de 24 $/mois, et un GCP Compute Engine e2-standard-2 (2 vCPU/8 Go) coûte environ 49 $/mois — substantiellement plus qu'un tableau de bord uniquement configuré sans besoins de base de données ; une micro-instance à vCPU partagé à 5-6 $/mois de l'un des mêmes fournisseurs l'exécuterait confortablement.
- Homepage n'a pas de SaaS commercial hébergé propre — il est distribué uniquement en tant que logiciel auto-hébergé configuré en YAML.
- Comme il n'y a pas de base de données ou de serveur de fichiers ici, l'écart entre la gestion RAD et un VPS nu est plus petit que pour presque tout le reste de ce lot — principalement juste le TLS géré, Secret Manager et la surveillance par rapport à le faire à la main.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

C'est l'avantage principal d'un projet géré par RAD, et cela ne coûte rien tant qu'il est en pause.
La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet — conformément à la suppression douce (soft delete) récupérable de 30 jours propre à Google. Contrairement à la suppression d'un seul module, cela ne supprime **pas** Cloud SQL, une quelconque VM, ou la ressource de calcul un par un : tout le projet s'arrête simplement, et rien n'est facturé pendant qu'il est en attente, car la facturation a déjà été dissociée.

> **Une restauration n'est pas garantie — conservez vos propres backups.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; par conséquent, on ne peut pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir pris des backups appropriés des données et de la configuration de l'application et de les avoir stockés en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces backups.

La restauration, dans un délai de 30 jours et effectuée uniquement par le propriétaire du projet, demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous demande d'exécuter un Update sur chaque déploiement pour confirmer que tout est revenu. Étant donné qu'aucun élément n'a été détruit individuellement, cet Update retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification et non d'une reconstruction, et un Update ne refacture jamais les frais de module. Les Updates sont compris dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.

Ce que cela implique : vous devez être propriétaire du projet (et non pas d'un projet dont RAD gère uniquement la facturation), vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement —, et la restauration est admise comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours atteindre le seuil plancher du palier (100 crédits pour le palier bac à sable [sandbox] utilisé pour la plupart des études et démonstrations suffisent). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.

Une lacune réelle : les backups nocturnes sont écrits dans un bucket situé à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression douce Cloud Storage, telle que définie par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même est récupérable pendant 30 jours. Si vous avez personnalisé Homepage et que vous souhaitez conserver ce travail, copiez un backup à l'extérieur (sur Google Drive ou dans un bucket hors du projet) avant la suppression. Pour une installation par défaut sans contenu irremplaçable, cela n'a aucune importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois que 30 jours se sont écoulés sur un projet géré par RAD, il n'y a pas de pause gratuite —
la suppression supprime les ressources pour de bon, et ramener Homepage signifie redéployer à partir de
zéro. Cela coûte 40 crédits (les frais de module ; les builds sont inclus).

La suppression ne permet d'économiser de l'argent que si Homepage devait rester inutilisé assez longtemps pour compenser ce
coût de redéploiement par rapport à son propre coût d'exécution — pour Homepage, c'est environ 4 jours ou
plus. La majeure partie de ce coût d'exécution est généralement la base de données (et, lorsque ce module en utilise une, la VM de serveur de fichiers partagé ou le cluster GKE) — ceux-ci ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise, donc la suppression de cette application alors que quelque chose d'autre partage le projet n'économise que sa propre part de calcul.

Conservez les données en premier : les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui,
donc copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

Sessions de lab, pour la formation : un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.

Environnements gérés, pour les sociétés de conseil : un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, afin que personne ne reçoive de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue de l'API Google Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les frais propres à RAD et les estimations de crédits quotidiens ; [documentation de Google sur la suppression/restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les affirmations de pause/restauration.

## 1. Vue d'ensemble {#1-overview}

Homepage s'exécute sous la forme d'un unique pod Node.js/Next.js sur GKE Autopilot. Comme la variante Cloud Run, il n'a **ni base de données ni cache** — l'ensemble de son état se réside dans un répertoire de fichiers YAML. Ce qui change sur GKE, c'est la couche de stockage elle-même : Cloud Run ne connaissant pas le concept de PVC, `Homepage_CloudRun` utilise toujours un volume GCS FUSE ; `Homepage_GKE` utilise par défaut la même approche GCS FUSE mais propose en plus un véritable PVC de stockage par blocs en tant qu'option explicite.

| Capacité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Pod Node.js unique, `1000m` CPU / `1Gi` mémoire par défaut |
| Base de données | aucun | Homepage n'a aucune base de données d'aucune sorte ; `database_type = "NONE"` |
| Stockage objet | Cloud Storage (par défaut) **ou** un PVC de blocs | Par défaut : un bucket `storage` monté sur `/app/config` via le pilote CSI GCS FUSE. Avec `stateful_pvc_enabled = true` : un PVC `standard-rwo` par pod (par défaut `5Gi`) sur le même chemin à la place, et la charge de travail devient un `StatefulSet` |
| Cache & file d'attente | aucun | `enable_redis = false` est codé en dur dans `main.tf`, remplaçant la valeur par défaut du socle qui est `true` |
| Secrets | aucun | Aucun secret n'est généré — Homepage n'a pas besoin de ses propres identifiants |
| Ingress | Cloud Load Balancing | Service `LoadBalancer` par défaut, avec un domaine personnalisé optionnel + un certificat géré ; `ClusterIP` est disponible pour les déploiements internes ou limités par des quotas |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Véritablement préconstruit — pas d'image personnalisée, pas de Cloud Build pour l'application.**
  `Homepage_Common` définit `image_source = "prebuilt"` et
  `container_build_config.enabled = false` ; `ghcr.io/gethomepage/homepage` est
  déployé directement. `enable_image_mirroring = true` le copie tout de même dans
  Artifact Registry (pour éviter les limites de taux de GHCR), mais il s'agit d'un miroir, pas d'un build.
- **Port 3000, chemin de santé `/robots.txt`.** `/api/healthcheck` répond également
  sur `200 "up"`, mais il refuse la vérification dès que `homepage_allowed_hosts`
  nomme vos propres hôtes.
  `GET /` renvoie le véritable HTML du tableau de bord (confirmé : `<title>Homepage</title>`).
- **Deux dispositions de stockage, choisies par `stateful_pvc_enabled`.** Le mode par défaut
  (`false`) exécute un `Deployment` sans état avec le bucket GCS `storage`
  monté sur `/app/config` — de forme identique à `Homepage_CloudRun`.
  Définir ce paramètre à `true` bascule vers un `StatefulSet` doté d'un véritable PVC de stockage par blocs sur le même chemin (le volume GCS est alors automatiquement désactivé pour éviter un double montage). Il s'agit d'une différence authentique, délibérée et pilotée par la plateforme — GKE propose des PVC, Cloud Run non —, et non d'une incohérence entre les deux variantes. **Le mode PVC par blocs est celui qui a été vérifié en direct pour ce module** (voir la section §3).
- **Pas de base de données, pas de Redis — inhabituel sur le plan architectural pour ce catalogue.**
  Presque tous les autres modules d'application connectent une instance Cloud SQL et/ou Redis via le socle ; Homepage n'a besoin de ni l'un ni l'autre. Cela signifie également qu'il est exempt des problèmes habituels de configuration de DSN, de socket par rapport au TCP ou d'encodage du mot de passe dans l'URL documentés ailleurs dans ce dépôt — il n'y a tout simplement aucune connexion de base de données à configurer de manière erronée.
- **La sécurité multi-instance dépend du mode de stockage.** En mode GCS FUSE par défaut, `max_instance_count > 1` est véritablement sûr — chaque pod lit
  le même bucket partagé en direct depuis le disque, sans cache en mémoire. Avec
  `stateful_pvc_enabled = true`, chaque ordinal de pod `StatefulSet` obtient
  **son propre PVC distinct** (sémantique Kubernetes `volumeClaimTemplates`
  standard) — exécuter plus d'un réplica dans ce mode attribue à chaque pod une configuration qui diverge de manière indépendante, au lieu d'un tableau de bord partagé. Conservez
  `max_instance_count = 1` chaque fois que le PVC de blocs est activé.
- **Pas d'authentification propre.** `HOMEPAGE_ALLOWED_HOSTS` utilise par défaut
  `"*"` — cela limite uniquement la vérification de l'en-tête `Host` sur les appels de données de widgets `/api/*` de Homepage, et non un véritable contrôle d'accès. Placez-le derrière IAP, un VPN ou un proxy inverse si vous devez restreindre l'accès à celui-ci.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et
les autres identifiants sont rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Homepage {#a-gke-autopilot--the-homepage-workload}

- **Console :** Kubernetes Engine → Charges de travail → sélectionnez la charge de travail Homepage pour les pods, les révisions et les événements. Kubernetes Engine → Services et Ingress affiche l'IP externe (si `service_type = LoadBalancer`).
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  # If stateful_pvc_enabled = true, the workload is a StatefulSet:
  kubectl get statefulset -n "$NAMESPACE"
  # Otherwise it is a Deployment:
  kubectl get deploy -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" <pod-name> --tail=100
  ```

Voir [App_GKE](App_GKE.md) pour la gestion d'Autopilot, de la mise à l'échelle et du type de charge de travail (Déploiement vs StatefulSet).

### B. Stockage — `/app/config` {#b-storage--appconfig}

Le mécanisme de stockage dépend de `stateful_pvc_enabled` :

- **Par défaut (`false`) — GCS FUSE.** Le bucket `storage` est monté à
  `/app/config` via le pilote CSI GCS FUSE. Il contient tous les fichiers de configuration YAML
  que Homepage lit (`settings.yaml`, `services.yaml`, `bookmarks.yaml`,
  `widgets.yaml`, `docker.yaml`) ainsi que les logs de Homepage.
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~homepage"
  gcloud storage ls "gs://<bucket-name>/"
  gcloud storage cat "gs://<bucket-name>/settings.yaml"
  ```
- **Optionnel (`true`) — PVC de bloc.** Un PVC `standard-rwo` par pod (`5Gi`
  par défaut) est monté à `/app/config` à la place. Inspectez-le directement :
  ```bash
  kubectl get pvc -n "$NAMESPACE"
  kubectl exec -n "$NAMESPACE" <pod-name> -- ls -la /app/config
  kubectl exec -n "$NAMESPACE" <pod-name> -- cat /app/config/settings.yaml
  ```
  Il n'y a pas de bucket GCS à inspecter dans ce mode — la sortie `storage_buckets`
  n'est renseignée que lorsque le module s'exécute dans sa disposition par défaut (sans PVC).

### C. Secret Manager {#c-secret-manager}

Rien à voir ici — Homepage ne génère aucun secret. Confirmer cela est
en soi une vérification de bon sens utile sur un nouveau déploiement :

```bash
gcloud secrets list --project "$PROJECT" --filter="name~homepage"
# expect: no results
```

### D. Réseau et ingress {#d-networking--ingress}

```bash
kubectl get svc -n "$NAMESPACE"
gcloud compute addresses list --project "$PROJECT" --filter="name~homepage"
```

Voir [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails des IP statiques.

### E. Cloud Logging et Monitoring {#e-cloud-logging--monitoring}

```bash
kubectl logs -n "$NAMESPACE" <pod-name> --tail=100
gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
  --project "$PROJECT" --limit 50
```

---

## 3. Comportement de l'application Homepage {#3-homepage-application-behaviour}

- **Pas de job de schéma de base de données au premier déploiement.** Homepage n'a pas de base de données, donc `initialization_jobs` est vide par défaut et aucun job n'est nécessaire.
- **Pas d'assistant de configuration au premier lancement.** Il n'y a pas de compte administrateur à créer ni de parcours d'accueil — Homepage génère son tableau de bord à partir de la configuration présente dans `/app/config` (les valeurs par défaut fournies par l'image amont lors d'un déploiement initial, le point d'entrée pré-remplissant automatiquement tout fichier manquant). Personnalisez le tableau de bord en modifiant directement les fichiers YAML (via le bucket GCS ou `kubectl exec`, selon le mode de stockage — voir la section 2B) ou en configurant la découverte par `docker.yaml`/étiquettes (labels) si vous la connectez à une API Docker ou Kubernetes.
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent toutes les deux `GET /robots.txt`, qui renvoie 200 quoi que dise `homepage_allowed_hosts`.

### Vérifié en direct : StatefulSet + PVC de bloc {#verified-live-statefulset--block-pvc}

Le premier déploiement de ce module a utilisé `stateful_pvc_enabled = true` (défini dans
`config/deploy.tfvars`), exerçant le chemin de stockage PVC de bloc de bout en bout :

- Le pod `<service>-0` a signalé `1/1 Running` avec **0 redémarrages**.
- Le PVC `data-<service>-0` a signalé `Bound`.
- Les logs de démarrage ont montré une séquence propre : une correction de propriété de répertoire de configuration, le
  serveur Next.js devenant prêt, puis `settings.yaml`/`kubernetes.yaml`
  s'auto-initialisant sur le PVC vide sans erreurs.
- `GET /api/healthcheck` a renvoyé `200 "up"`.
- `GET /` a renvoyé le véritable HTML du tableau de bord (`<title>Homepage</title>`), pas
  un espace réservé ou une page d'erreur.
- Les fichiers PVC étaient correctement possédés (`node:node`) — l'étape chown du point d'entrée
  au démarrage a géré cela ; le `uid=1000`/`gid=1000`
  `mount_options` GCS FUSE documenté pour `Homepage_CloudRun` et la disposition GKE par défaut
  ne sont tout simplement pas en jeu dans ce mode, car aucun volume GCS n'est
  monté lorsque `stateful_pvc_enabled = true`.

Le déploiement a également confirmé que la contrainte de quota d'IP externe du projet a conduit à
`service_type = "ClusterIP"` et `reserve_static_ip = false` pour ce
déploiement spécifique (voir `config/deploy.tfvars`) plutôt que les valeurs par défaut
`LoadBalancer`/`reserve_static_ip = true` du module — un choix au niveau du projet,
pas une exigence du module. L'accès a été vérifié via
`kubectl port-forward` plutôt qu'une IP externe.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement telles qu'elles apparaissent sur la plateforme de déploiement.
Seuls les paramètres spécifiques ou notables pour Homepage sont listés ; toute autre
entrée est héritée de [App_GKE](App_GKE.md) avec son comportement standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `homepage` | Nom de base pour les ressources. |
| `application_display_name` | `Homepage` | Nom lisible par l'homme affiché dans l'interface utilisateur de la plateforme. |
| `application_version` | `latest` | Transmis directement comme tag d'image `ghcr.io/gethomepage/homepage` — pas d'étape de build. |
| `homepage_allowed_hosts` | `*` | `HOMEPAGE_ALLOWED_HOSTS` — liste blanche d'en-têtes `Host` séparés par des virgules pour les appels `/api/*` de Homepage. Pas une véritable limite de contrôle d'accès. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `container_port` | `3000` | Port du serveur autonome Next.js de Homepage. Fixé par `Homepage_Common` ; non transféré à `App_GKE`. |
| `container_image_source` | `prebuilt` | Déploie `ghcr.io/gethomepage/homepage` directement — pas de Cloud Build pour l'application. |
| `cpu_limit` / `memory_limit` | `1000m` / `1Gi` | Léger — Homepage est un serveur autonome Next.js unique. |
| `min_instance_count` / `max_instance_count` | `1` / `3` | Plusieurs réplicas ne sont sûrs qu'en mode de stockage GCS FUSE par défaut — voir §1 et §3. Gardez `max_instance_count = 1` lorsque `stateful_pvc_enabled = true`. |
| `enable_image_mirroring` | `true` | Miroir l'image pré-construite dans Artifact Registry (évite les limites de débit de GHCR) — pas un build. |
| `enable_cloudsql_volume` | `false` | Homepage n'a pas de Cloud SQL — gardez `false`. |

### Groupe 6 — Configuration du backend GKE {#group-6--gke-backend-configuration}

| Variable | Par défaut | Description |
|---|---|---|
| `workload_type` | `null` (resolves to `Deployment`) | Se résout automatiquement à `StatefulSet` lorsque `stateful_pvc_enabled = true`. |
| `service_type` | `LoadBalancer` | Homepage est un tableau de bord destiné aux navigateurs ; utilisez `ClusterIP` et `enable_custom_domain = false` pour un accès strictement interne ou pour des projets soumis à des contraintes de quotas (la vérification en direct de ce module a utilisé `ClusterIP`). |

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `false` | `true` bascule Homepage vers un `StatefulSet` avec un véritable PVC de bloc à `/app/config` au lieu du volume GCS FUSE par défaut — le mode vérifié en direct pour ce module. |
| `stateful_pvc_size` | `5Gi` | La configuration YAML de Homepage et les logs sont minuscules ; dimensionnés au plancher de la plateforme. |
| `stateful_pvc_mount_path` | `/app/config` | Même chemin que le montage GCS FUSE par défaut — les deux sont mutuellement exclusifs, jamais doublement montés. |
| `stateful_fs_group` | `3000` | `fsGroup` au niveau du pod pour le PVC de bloc (valeur par défaut du graphique Helm en amont). |

### Groupe 11 — Automatisation de la charge de travail {#group-11--workload-automation}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Reste vide par défaut — rien à amorcer. |

### Groupe 14 — Cloud Storage et Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `gcs_volumes` | `[]` | Le montage du bucket `storage` à `/app/config` est ajouté automatiquement **uniquement** lorsque `stateful_pvc_enabled = false` ; utilisez ceci pour des volumes *supplémentaires* uniquement. |

### Groupe 16 — Base de données {#group-16--database}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | Fixé par `Homepage_Common` — Homepage n'a pas de base de données SQL, point final. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` / `liveness_probe` | HTTP `/robots.txt` | Utilise `/robots.txt`, le seul chemin qui répond 200 quoi que dise `homepage_allowed_hosts` (`/api/healthcheck` refuse alors la vérification). |

---

## 5. Sorties {#5-outputs}

| Sortie | Description |
|---|---|
| `service_name` / `service_url` | Nom du service Kubernetes et URL du tableau de bord (port 3000). |
| `namespace` | Espace de noms Kubernetes dans lequel la charge de travail s'exécute. |
| `service_cluster_ip` / `service_external_ip` | ClusterIP intra-cluster / IP externe du LoadBalancer (lorsque réservée). |
| `storage_buckets` | Le bucket `storage` supportant `/app/config` — renseigné uniquement en mode de stockage par défaut, sans PVC. |
| `statefulset_name` | Nom du StatefulSet — renseigné uniquement lorsque `stateful_pvc_enabled = true`. |
| `container_image` / `container_registry` | Référence de l'image déployée et dépôt Artifact Registry. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `initialization_jobs` | Noms des jobs d'initialisation créés (vide pour Homepage). |
| `kubernetes_ready` | Indique si le cluster/la charge de travail est prêt. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `max_instance_count` avec `stateful_pvc_enabled = true` | Conserver sur `1` | Élevé | Chaque ordinal de pod StatefulSet obtient sa propre PVC distincte (pas de stockage partagé) — un passage à plus d'un réplica en mode bloc-PVC attribue à chaque pod une configuration de tableau de bord divergente au lieu d'un partage cohérent. |
| `stateful_pvc_mount_path` / `gcs_volumes` sur `/app/config` | Laisser le montage automatique en place, quel que mode que vous utilisiez | **Critique** | La suppression ou une mauvaise configuration de ce volume entraîne la perte de tous les fichiers de configuration YAML lors du prochain démarrage à froid ou replanification du pod — Homepage n'a pas d'autre source de vérité. |
| `HOMEPAGE_ALLOWED_HOSTS` | Laisser `*` sauf si vous connaissez le nom d'hôte final, puis durcir le paramètre | Moyen | Une valeur trop restrictive renvoie des erreurs 400 sur tous les widgets reposant sur une API (l'enveloppe de la page continue de se charger) si le nom d'hôte de la requête réelle ne correspond pas ; le considérer comme une véritable limite d'authentification donne dans tous les cas un faux sentiment de sécurité. |
| Chemin de sonde | Conserver `/robots.txt` | Élevé | Un chemin de sonde authentifié ou inexistant maintiendrait le pod en état `Ready=False` de façon permanente alors même que l'application a démarré correctement. |
| `enable_redis` | Ne pas toucher à la valeur codée en dur `false` (ne pas tenter de l'imposer via `environment_variables`) | Faible | Homepage n'a rien à mettre en cache ; activer Redis ajoute une dépendance Memorystore/NFS-Redis inutile. |
| `workload_type = "Deployment"` avec `stateful_pvc_enabled = true` | Laisser `workload_type` non défini (`null`) | Faible | Une règle de validation au moment du plan rejette purement et simplement cette combinaison — un modèle de PVC (PVC template) nécessite un StatefulSet. |
| `service_type` | `LoadBalancer` sauf contrainte de quota | Moyen | `ClusterIP` nécessite `kubectl port-forward` pour l'accès — convient pour un usage interne ou des projets aux quotas limités (comme utilisé lors de la vérification en direct de ce module), mais inaccessible depuis un navigateur sans cela. |

---

Pour le comportement du socle mentionné tout au long de ce document — Workload Identity,
autoscaling, ingress et répartition de charge, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez
**[App_GKE](App_GKE.md)**. La configuration applicative spécifique à Homepage
partagée avec la variante Cloud Run est décrite dans
**[Homepage_Common](Homepage_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Homepage sur GKE Autopilot](../labs/Homepage_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Homepage sur Google Cloud Run](Homepage_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Homepage Common — Configuration d'application partagée](Homepage_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Jellyfin sur GKE Autopilot](Jellyfin_GKE.md), [Prowlarr sur GKE Autopilot](Prowlarr_GKE.md), [Seerr sur GKE Autopilot](Seerr_GKE.md), [Jellystat sur GKE Autopilot](Jellystat_GKE.md) dans la solution **Media Server**.
