---
title: "SparkyFitness sur GKE Autopilot"
description: "Référence de configuration pour déployer SparkyFitness sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/SparkyFitness_GKE.md @ 2ea88681 sha256:bad8b10ee492 -->

# SparkyFitness sur GKE Autopilot {#sparkyfitness-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/SparkyFitness_GKE.png" alt="SparkyFitness sur GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

SparkyFitness est un outil auto-hébergé et assisté par IA de suivi de l'alimentation, de l'activité physique, de l'eau et de la santé pour la famille. Il se compose d'un backend Node.js/Express (`codewithcj/sparkyfitness_server`) et d'un frontend React séparé servi par nginx (`codewithcj/sparkyfitness`). Ce module déploie SparkyFitness sur **GKE Autopilot** au-dessus du module socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par SparkyFitness et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toute application GKE — modèle d'espace de noms/Service, mise à l'échelle, CI/CD, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte SparkyFitness sur RAD, et comment cela se compare {#what-sparkyfitness-costs-on-rad-and-how-that-compares}

**Exécuter SparkyFitness dans votre propre projet GCP coûte environ 142,62 $/mois en frais Google Cloud ; les frais de module de RAD consistent en un paiement unique de 300 crédits (ou 270 crédits dans un projet géré par RAD), couvrant l'installation et le support — et non la facture cloud continue, que Google vous facture directement dans votre propre projet ou que RAD facture au prorata horaire en crédits dans un projet géré.**
Si un coût d'exécution réduit importe plus que la cible de déploiement, consultez le guide Cloud Run pour l'option la moins coûteuse ; sinon, si vous déployez dans un projet géré par RAD, vous pouvez tout suspendre gratuitement lorsque vous ne l'utilisez pas — consultez la section [Pause it for free](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | 300 crédits, une seule fois | 270 crédits, une seule fois (10 % de réduction) |
| Builds | Inclus dans le prix : aucun frais de build à la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, rien pour la suppression ou un build échoué (jusqu'à 10 builds échoués par jour en UTC). Les sessions de lab et les projets clients constituent l'exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût d'exécution Google Cloud | ~142,62 $/mois, facturé sur votre propre compte de facturation au tarif public de Google | ~151 crédits/jour, facturés à l'heure par RAD au tarif public majoré d'une marge |

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | US$/mois (tarif public Google, us-central1) |
|---|---|
| Pod GKE Autopilot, 2x vCPU / 2 GiB | 72,16 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ |
| Cloud NAT et réseau | 5,00 $ |
| Cloud Storage (suppléments, sauvegardes) | 1,00 $ |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre unique cluster, sinon ~73 $ |
| **Total** | **142,62 $** |

### Comment cela se compare {#how-it-compares}

- L'exécuter vous-même sur un VPS nu reste l'option la moins chère en espèces — un Hetzner CPX22 (2 vCPU/4 Go) coûte environ **24 $/mois**, un Droplet DigitalOcean 2 vCPU/4 Go coûte également **24 $/mois**, et un GCP Compute Engine e2-standard-2 (2 vCPU/8 Go) coûte environ **49 $/mois** —, sans compter le temps de l'administrateur pour les sauvegardes, les correctifs de sécurité et les mises à niveau, que les services gérés Cloud SQL, Secret Manager et la surveillance de RAD prennent en charge pour vous. Le prix de RAD n'est cependant jamais conçu pour concurrencer un VPS, mais pour remplacer le temps d'administration dont un VPS a toujours besoin.
- SparkyFitness est utilisé par quelques personnes plusieurs fois par jour, et non par un service soumis à une charge continue. Le coût d'exécution ci-dessous est donc ce qui détermine réellement la facture, et non les frais de module.

### Mettre en pause gratuitement : supprimer un projet géré par RAD, le restaurer quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

**C'est l'argument phare pour un projet géré par RAD.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet — en appliquant la suppression douce (soft delete) récupérable de 30 jours propre à Google. Contrairement à la suppression d'un seul module, cela ne détruit pas Cloud SQL, une VM ou une ressource de calcul une par une : l'ensemble du projet s'arrête simplement et rien n'est facturé pendant son inactivité, la facturation étant déjà dissociée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après leur restauration. Il ne faut donc pas compter sur la restauration comme moyen fiable de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application, et de les avoir stockées en dehors du projet. En cas d'échec de la restauration ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, réalisable dans un délai de 30 jours et uniquement par le propriétaire du projet, demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous invite à exécuter un apply sur chaque déploiement pour confirmer que tout est revenu. Étant donné qu'aucune ressource n'a été individuellement détruite, cet apply retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification et non d'un rebuild, et un apply ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.

Conditions requises : vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), vous devez effectuer vous-même la restauration dans les 30 jours — passé ce délai, Google supprime définitivement le projet —, et la restauration est assimilée à la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours respecter le plancher du palier (100 crédits pour le palier bac à sable utilisé pour la plupart des études et démos). Google indique que la plupart des services fonctionnent de nouveau pleinement dans les 36 heures suivant une restauration.

**Une lacune concrète :** les sauvegardes nocturnes sont écrites dans un compartiment (bucket) situé à l'intérieur du projet, et ce compartiment ne conserve les objets supprimés que pendant 7 jours (suppression douce de Cloud Storage, telle que configurée par le module). Ne comptez donc pas dessus une fois que vous avez supprimé le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé l'application et souhaitez conserver ce travail, copiez une sauvegarde vers l'extérieur (sur Google Drive ou dans un compartiment externe au projet) avant de procéder à la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.

### Payer uniquement pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet (ou une fois la période de restauration de 30 jours dépassée), l'alternative consiste à supprimer purement et simplement SparkyFitness et à le redéployer ultérieurement. Un redéploiement facture à nouveau les frais de module (les builds sont inclus) — 300 crédits.

La suppression ne permet de faire des économies que si SparkyFitness devait autrement rester inutilisé assez longtemps pour compenser ce coût de redéploiement par rapport à son propre coût d'exécution quotidien — par rapport au total dans son propre projet indiqué ci-dessus, cela représente environ 6 jours ou plus. La majeure partie du coût d'exécution provient ici généralement de la base de données et de la VM NFS/cache ; elles ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise. Par conséquent, supprimer cette application alors qu'une autre partage le projet ne permet d'économiser que la part de calcul propre à cette application.

**Conservez d'abord vos données :** les sauvegardes nocturnes vont dans un compartiment situé à l'intérieur du déploiement et sont supprimées avec lui. Veillez donc à copier la dernière sauvegarde vers l'extérieur avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab (pour la formation) :** un formateur anime une session pour une classe. Chaque participant dispose de l'application dans son propre projet Google Cloud pendant une durée de 15 minutes à 24 heures, dans la limite d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application ainsi que ses données. Soit le formateur finance l'ensemble des accès, soit chaque participant paie pour sa propre utilisation.
  Tout est supprimé à la fin de la session et les crédits non utilisés sont restitués au formateur.
- **Environnements gérés (pour les cabinets de conseil) :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il alimente, et règle directement avec le client. Si le solde du portefeuille faibli, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire cède le projet et les déploiements deviennent ceux du client.
- Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou mobile money.

**Sources (8 octobre 2026) :** prix publics de l'API Google Cloud Billing Catalog ; radmodules.dev/pricing pour les tarifs propres de RAD et les estimations de crédits journaliers ; https://cloud.google.com/resource-manager/docs/delete-restore-projects pour les mécanismes de pause/restauration.

## 1. Vue d'ensemble {#1-overview}

Contrairement à la variante Cloud Run (qui doit exécuter les deux conteneurs dans un seul service multi-conteneur en raison d'une contrainte de la plateforme Cloud Run — voir [SparkyFitness_CloudRun](SparkyFitness_CloudRun.md)), GKE n'impose aucune exigence HTTPS entre les Services au sein du cluster. SparkyFitness se déploie donc sous la forme de **deux Déploiements/Services distincts**, ce qui correspond exactement au modèle docker-compose propre à l'éditeur :

- Le **backend** (`codewithcj/sparkyfitness_server`, port 3010) est l'**application principale**
  — le câblage standard du socle Deployment/Service/job d'initialisation.
- Le **frontend** (`codewithcj/sparkyfitness`, port 80) constitue une entrée **`additional_services`**
  : son propre Deployment+Service, doté d'une **adresse IP de LoadBalancer externe statique réservée**, joignant le backend à son nom DNS interne au cluster en HTTP non sécurisé.

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot (2 Déploiements) | Backend (principal, 2 vCPU/2Go par défaut) + frontend (`additional_services`, 0,5 vCPU/512Mo) |
| Base de données | Cloud SQL pour PostgreSQL 15 | Requis — aucun autre moteur n'est pris en charge |
| Secrets | Secret Manager → Secret Kubernetes | `SPARKY_FITNESS_API_ENCRYPTION_KEY`, `BETTER_AUTH_SECRET`, `SPARKY_FITNESS_APP_DB_PASSWORD` générés automatiquement ; mot de passe de la base de données |
| Ingress | IP de LoadBalancer externe réservée (frontend) | Déterministe d'un redéploiement à l'autre — connu au moment du plan |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** Aucun autre moteur n'est pris en charge.
- **Deux rôles de base de données, un seul géré par Terraform.** `db_user` (par défaut `sparky`) est le rôle administrateur/migration créé par le job `db-init` ; `app_db_user` (par défaut : le nom de l'utilisateur de la base de données avec `_app`) est un rôle aux privilèges limités que le **backend crée et gère lui-même** à chaque démarrage.
- **Pas de job de migration séparé.** Le backend exécute ses propres migrations de base de données à chaque démarrage du conteneur.
- **Le Service du backend est toujours exposé sur le port 80**, indépendamment de `container_port` (3010) — il s'agit d'une convention générale d'App_GKE (le port du Service est fixe, targetPort pointe vers le port réel du conteneur). Le nginx du frontend est par conséquent câblé pour faire un proxy vers `:80` et non `:3010`.
- **Une IP statique est toujours réservée pour le LoadBalancer du frontend** afin que l'adresse HTTP ne change jamais d'un redéploiement à l'autre.
- **Le site bascule sur https.** Le Gateway dessert les pages et l'API sur une seule adresse https. Un nouveau site démarre sur du HTTP non sécurisé et bascule lors de la première mise à jour après que son certificat est prêt ; l'ancienne adresse ne fait alors plus que des redirections. Un site plus ancien nécessite deux mises à jour pour y parvenir. La sortie `https_status` indique pourquoi un site est ou n'est pas encore en https. Ne vous connectez pas tant que le site est en HTTP. Modifier le domaine d'un site en https l'interrompt pendant la mise à jour et le place en HTTP jusqu'à ce que le nouveau certificat soit prêt et qu'une mise à jour supplémentaire ait été exécutée.
- **L'image du frontend est préconstruite ; le backend fait l'objet d'un build personnalisé léger.** Le backend hérite de `SparkyFitness_Common` `image_source = "custom"` (un correctif Dockerfile adaptant ses constructeurs `pg.Pool` pour le SSL Cloud SQL), de sorte qu'une étape Cloud Build est exécutée pour lui ; `container_image_source` est délibérément laissé vide ici afin que la configuration se propage.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT`, `REGION` et `NAMESPACE` sont définis (le nom de l'espace de noms figure dans les [Sorties](#5-outputs) du déploiement).

### A. GKE Autopilot — les charges de travail SparkyFitness {#a-gke-autopilot--the-sparkyfitness-workloads}

Deux Déploiements s'exécutent dans le même espace de noms : le backend (application principale) et le frontend (`additional_services`).

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → filtrer par espace de noms.
- **CLI :**
  ```bash
  kubectl get deployments -n "$NAMESPACE"
  kubectl get pods -n "$NAMESPACE"
  kubectl get services -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deployment/<backend-deployment> --tail=100
  kubectl logs -n "$NAMESPACE" deployment/<frontend-deployment> --tail=100
  ```

Consultez [App_GKE](App_GKE.md) pour la mise à l'échelle, les quotas de ressources et le comportement des déploiements progressifs (rollouts).

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

SparkyFitness stocke toutes les données applicatives dans une instance gérée Cloud SQL pour PostgreSQL 15. Le backend (application principale) se connecte via le conteneur d'accompagnement (sidecar) **Cloud SQL Auth Proxy** sur `127.0.0.1` lorsque `enable_cloudsql_volume = true` (valeur par défaut).

```bash
gcloud sql instances list --project "$PROJECT"
gcloud sql instances describe <instance-name> --project "$PROJECT"
# To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs). Consultez [App_GKE](App_GKE.md) pour le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Secret Manager / Kubernetes Secrets {#c-secret-manager--kubernetes-secrets}

Trois secrets cryptographiques sont générés dans Secret Manager et matérialisés sous la forme d'un Secret Kubernetes pour le pod du backend : `SPARKY_FITNESS_API_ENCRYPTION_KEY`, `BETTER_AUTH_SECRET`, `SPARKY_FITNESS_APP_DB_PASSWORD`.

```bash
gcloud secrets list --project "$PROJECT" --filter="name~sparkyfitness"
kubectl get secret -n "$NAMESPACE"
```

### D. Networking & the frontend LoadBalancer {#d-networking--the-frontend-loadbalancer}

Le Service du frontend est un `LoadBalancer` épinglé à une IP externe statique réservée.

```bash
kubectl get service <frontend-service> -n "$NAMESPACE" -o wide
gcloud compute addresses list --project "$PROJECT" --filter="name~frontend-ip"
```

### E. Cloud Logging et Monitoring {#e-cloud-logging--monitoring}

```bash
gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
  --project "$PROJECT" --limit 50
```

---

## 3. Comportement de l'application SparkyFitness {#3-sparkyfitness-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un unique job d'initialisation `db-init` crée uniquement le rôle **administrateur** (`db_user`) et la base de données (`db_name`).
- **Les migrations s'exécutent à chaque démarrage.** Le backend applique ses propres migrations de schéma au démarrage en utilisant les identifiants du rôle administrateur `db_user`.
- **Chaque site possède son propre rôle de base de données aux privilèges limités.** Laissez `app_db_user` vide : le rôle porte le nom de l'utilisateur de la base de données du site. Les rôles appartiennent à l'ensemble du serveur de base de données ; avec le paramètre par défaut précédent `sparky_app`, un second site sur le même serveur ne démarrait jamais. Un site utilisant déjà `sparky_app` conserve ce paramètre. Le backend crée le rôle et ses droits à chaque démarrage.
- **L'administrateur est créé avant que le site ne soit public.** Sur un site ne comportant aucun compte, le script de démarrage crée `admin_email` (`admin@example.com` si vide) en tant qu'administrateur, avec le mot de passe généré issu du secret Secret Manager se terminant par `-admin-password`. Modifiez-le après la première connexion. Si les comptes ne peuvent pas être lus, rien n'est modifié et le site ne démarre pas.
- **Les inscriptions sont fermées sur un nouveau site.** Un site existant conserve son paramètre : définissez `registration = "closed"` sur celui-ci et vérifiez ses comptes pour y traquer des inconnus. Pour autoriser les utilisateurs à s'inscrire, définissez `registration = "open"`. `disable_signup = true` ferme toujours les inscriptions.
- **Chemin de santé.** `GET /api/health` sur le port 3010 (backend) — confirmé via la directive `HEALTHCHECK` propre au Dockerfile amont.
- **IP du LB frontend réservée.** `public_uri` remplace l'URL auto-dérivée `http://<reserved-ip>` par un domaine personnalisé — définissez à la fois cette variable et l'enregistrement DNS du domaine, puis redéployez.
- **Inspecter l'exécution des jobs :**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<service-name>-db-init
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour SparkyFitness sont listés ; toutes les autres entrées sont héritées d' [App_GKE](App_GKE.md) avec leur comportement standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `sparkyfitness` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Version de SparkyFitness à exécuter, sous forme de tag exact de son image. `latest` désigne la version testée `v1.14.1`, afin qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et appliquez. Le même tag est utilisé pour l'image du frontend et celle du backend ; les tags commencent par `v`. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `cpu_limit` / `memory_limit` | `2000m` / `2Gi` | Limites de ressources pour le **backend** (application principale). |
| `min_instance_count` / `max_instance_count` | `1` / `3` | Limites de mise à l'échelle des réplicas. |
| `container_port` | `3010` | Port d'écoute du backend. |

### Group 5 — SparkyFitness Application Config {#group-5--sparkyfitness-application-config}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `public_uri` | `""` | Remplacement du domaine personnalisé pour l'URL du frontend. Laisser vide pour utiliser automatiquement l'IP du LB statique réservée. |
| `app_db_user` | `""` | Rôle de base de données aux privilèges limités du site. Vide : nommé d'après son utilisateur de base de données ; un site existant conserve `sparky_app`. |
| `registration` | `auto` | `auto` : fermé sur un nouveau site, inchangé sur un site existant ; `closed` ; `open`. |
| `disable_signup` | `false` | `true` ferme les inscriptions quel que soit ce que dit `registration`. |
| `admin_email` | `""` | Premier administrateur d'un nouveau site. Sur un site existant : le compte qui devient administrateur à chaque démarrage. |
| `log_level` / `timezone` | `ERROR` / `Etc/UTC` | Verbosité des logs du backend / fuseau horaire (TZ). |

### Groupe 7 — SMTP (facultatif) {#group-7--smtp-optional}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `smtp_enabled` | `false` | Activer les e-mails de réinitialisation de mot de passe/notification ; renseigner tous les champs `smtp_*` ensemble. |

### Groupe 11 — Jobs et services {#group-11--jobs--services}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide pour utiliser le job intégré `db-init`. |
| `additional_services` | `[]` | Le frontend est déjà inclus automatiquement ; utilisez ceci pour tout service EXTRA. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` / `liveness_probe` | HTTP `/api/health`, port 3010 | Cible le backend (application principale). |

### Groupe 16 — Base de données {#group-16--database}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `db_name` | `sparkyfitness_db` | Nom de la base de données. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `sparky` | Rôle administrateur/migration. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `enable_cloudsql_volume` | `true` | Conteneur d'accompagnement (sidecar) Cloud SQL Auth Proxy — résout vers la boucle locale `127.0.0.1` (aucun TLS requis). |

### Groupe 21 — Redis (non utilisé nativement) {#group-21--redis-not-used-natively}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | SparkyFitness n'utilise pas nativement Redis ; le câblage générique Redis du socle est délibérément laissé activé en tant que capacité pour les futures versions du backend. Définissez-le sur `false` pour éviter de provisionner un cache que rien ne lit. |

**Clés après une restauration.** Une partie de ce que cette application conserve est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` la nomme) — `SPARKY_FITNESS_API_ENCRYPTION_KEY` : les identifiants des services connectés que SparkyFitness stocke (fournisseurs de données d'IA et d'alimentation, comptes d'appareils). Elle ne figure pas dans une sauvegarde. Chaque sauvegarde consigne une empreinte de celle-ci, et une restauration sur un site doté d'une autre clé s'arrête avant de modifier quoi que ce soit et indique la marche à suivre. Conservez la valeur là où vous conservez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site dans lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { SPARKY_FITNESS_API_ENCRYPTION_KEY = "..." }`. Une clé n'est créée que lors de la génération du secret du site ; sur un site existant, le paramètre ne modifie rien. Détails : guide App_GKE, section « Clés après une restauration ».

---

## 5. Sorties {#5-outputs}

| Sortie | Description |
|---|---|
| `service_name` | Nom du Service Kubernetes du backend. |
| `namespace` | Espace de noms Kubernetes. |
| `frontend_url` | URL accessible depuis le navigateur du frontend — ouvrez ceci pour accéder à l'application. |
| `backend_cluster_url` | URL interne au cluster de l'API du backend. |
| `database_instance_name` / `database_name` / `database_user` | Identifiants Cloud SQL. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe administrateur de la base de données. |
| `storage_buckets` | Compartiments Cloud Storage créés (aucun par défaut). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (connectez-vous avec admin_email, ou admin@example.com lorsque ce champ est vide). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `enable_nfs` | laisser sur `true` | Critique | Les photos et les sauvegardes effectuées au sein de l'application se trouvent sur le disque partagé. Avec `false`, elles sont conservées à l'intérieur du conteneur et perdues à chaque redémarrage. |
| `BETTER_AUTH_SECRET` (généré automatiquement) | Ne jamais faire pivoter après que les utilisateurs ont activé la 2FA | Critique | La rotation déconnecte et bloque tout utilisateur ayant activé la 2FA. |
| `SPARKY_FITNESS_API_ENCRYPTION_KEY` (généré automatiquement) | Ne jamais faire pivoter après la première connexion | Critique | La rotation invalide tous les identifiants de sources de données externes stockés. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| Port cible du proxy frontend | `80` (fixé par App_GKE), et non `container_port` | Élevé | Pointer le `SPARKY_FITNESS_SERVER_PORT` du frontend vers `3010` atteint un écouteur de Service inexistant — chaque appel `/api` se bloque. |
| `application_version` | `latest` (`v1.14.1`) ou le tag exact amont | Élevé | Version de SparkyFitness à exécuter, sous forme de tag exact de son image. `latest` désigne la version testée `v1.14.1`, afin qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et appliquez. Le même tag est utilisé pour l'image du frontend et celle du backend ; les tags commencent par `v`. |
| `admin_email` (site existant) | À définir uniquement après la création de ce compte | Moyen | Un inconnu qui enregistrerait cette adresse en premier deviendrait administrateur. |
| `registration` | `closed` sur un site existant | Élevé | Sur un site existant, les inscriptions restent ouvertes jusqu'à ce que vous les fermiez : toute personne disposant de l'URL peut créer un compte. |
| `public_uri` | À définir conjointement avec un DNS réel en cas d'utilisation d'un domaine personnalisé | Moyen | Un `public_uri` inaccessible ou non concordant rompt les vérifications CORS/origine de session. |

---

Pour le comportement du socle mentionné tout au long de ce document — modèle d'espace de noms, mise à l'échelle, ingress, CI/CD, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_GKE](App_GKE.md)**. La configuration applicative spécifique à SparkyFitness partagée avec la variante Cloud Run est décrite dans **[SparkyFitness_Common](SparkyFitness_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : SparkyFitness sur GKE Autopilot](../labs/SparkyFitness_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [SparkyFitness sur Google Cloud Run](SparkyFitness_CloudRun.md) — la même application sur Cloud Run, pour lorsque vous avez besoin de l'autre cible de déploiement.
- [SparkyFitness Common — Shared Application Configuration](SparkyFitness_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Grocy sur GKE Autopilot](Grocy_GKE.md), [Mealie sur GKE Autopilot](Mealie_GKE.md), [Homebox sur GKE Autopilot](Homebox_GKE.md), [Wallos sur GKE Autopilot](Wallos_GKE.md) au sein de la solution **Home & Life Management**.
