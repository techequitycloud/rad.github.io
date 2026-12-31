---
title: "Supabase sur GKE Autopilot"
description: "Référence de configuration pour le déploiement de Supabase sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Supabase_GKE.md @ cd6b5825 sha256:d4711f258f35 -->

# Supabase sur GKE Autopilot {#supabase-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Supabase_GKE.png" alt="Supabase on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Supabase est une alternative open source à Firebase — un backend complet en tant que service
basé sur PostgreSQL. Il fournit une base de données PostgreSQL 15 avec l'extension pgvector,
des abonnements en temps réel, l'authentification GoTrue, des API REST PostgREST, un service
de stockage compatible S3 et un tableau de bord Studio d'administration, le tout derrière une
**passerelle API Kong**. Ce module déploie Supabase sur **GKE Autopilot** au-dessus de la
fondation [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée de Google
Cloud et Kubernetes.

> **GKE uniquement.** Supabase est disponible uniquement dans la variante GKE. Son architecture
> multi-services (passerelle Kong, GoTrue, PostgREST, Realtime, Storage, Studio) nécessite des
> connexions persistantes et des primitives Kubernetes que Cloud Run ne prend pas en charge.

Ce guide se concentre sur les services cloud utilisés par Supabase et sur la manière de les
explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les
mécanismes communs à toutes les applications GKE — Workload Identity, ingress, autoscaling,
CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de
vie du déploiement — veuillez vous référer au [guide de la fondation App_GKE](App_GKE.md)
plutôt que de les répéter ici.

---

## Ce que coûte Supabase sur RAD, et comment cela se compare {#what-supabase-costs-on-rad-and-how-that-compares}

**Le module GKE Autopilot de Supabase sur RAD coûte environ 212 $ US par mois dans un projet Google Cloud que vous possédez, plus des frais de module uniques de 110 crédits (11 $ US, ou 99 crédits dans un projet géré par RAD, soit 10 % de moins).** Il n'y a pas de variante Cloud Run — l'architecture multi-services de Supabase (passerelle Kong, GoTrue, PostgREST, Realtime, Storage, Studio) nécessite des connexions persistantes et des primitives Kubernetes que Cloud Run ne fournit pas — GKE Autopilot est donc la seule façon dont RAD le déploie. Si vous n'avez besoin de Supabase qu'occasionnellement — un backend prototype, une évaluation avant de vous engager — un projet géré par RAD peut être supprimé au lieu de payer pour qu'il reste inactif, puis restauré dans les 30 jours si Google peut le récupérer (ce n'est pas garanti, gardez donc vos propres sauvegardes). Voir **Mettez-le en pause gratuitement**, ci-dessous. Les chiffres sont à jour au 8 octobre 2026, sauf les coûts d'exécution, mis à jour le 22 décembre 2026 ; les sources sont listées à la fin de cette section.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 110 crédits (11 $ US au prix de la recharge) | 99 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | Facturé par Google à votre propre compte de facturation, environ **212 $ US par mois** pour la configuration par défaut (tableau ci-dessous) | Mesuré à l'heure en crédits ; RAD publie **146 crédits par jour**, soit environ 4 380 par mois (environ 438 $ US au prix de la recharge ; une estimation pour les neuf conteneurs, frais de cluster compris) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est conservé en réserve |

**Pourquoi les deux colonnes diffèrent.** Le chiffre géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ US par mois) et la fondation partagée du projet. Dans votre propre projet, le niveau gratuit de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que le chiffre du projet propre suppose. Il est estimé à partir des prix catalogue de Google, car il n'y a pas encore assez d'historique GKE géré par RAD pour le mesurer, de sorte que la confirmation de déploiement ne le cite pas. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 $ US lors d'une recharge ponctuelle, et moins avec un plan mensuel. Dans un projet géré par RAD, la base de données et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas un deuxième ensemble de ces éléments.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot : passerelle Kong, 1 vCPU / 2 Gio | 39,68 $ US |
| Pod GKE Autopilot : le PostgreSQL 15 propre à Supabase, 1 vCPU / 2 Gio | 39,68 $ US |
| Sept pods GKE Autopilot, 0,5 vCPU / 512 Mio chacun : authentification, REST, temps réel, stockage, proxy d'images, métadonnées et Studio | 126,28 $ US |
| Cloud NAT et réseau | 5,00 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ US |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ si c'est votre seul cluster, sinon ~73 $ |
| **Total** | **environ 212 $ US** |

**Les neuf conteneurs fonctionnent en permanence.** Chacun conserve une réplique, donc rien ici ne descend à zéro.

**Aucune base de données Cloud SQL n'est nécessaire.** Supabase exécute son propre PostgreSQL au sein du cluster. Avant le 22 décembre 2026, RAD créait également une instance Cloud SQL partagée (environ 51 $ par mois) dans le projet, que Supabase n'a jamais utilisée. Un projet existant conserve cette instance, et Google continue de la facturer. Le trafic, la règle de transfert de l'équilibreur de charge externe et les deux disques de 10 Gio pour la base de données et les fichiers importés (environ 2 $ par mois au total) sont en sus.

### Comment cela se compare {#how-it-compares}

- Le cloud hébergé de Supabase est la comparaison évidente, car c'est le même projet open source géré par son propre mainteneur. **Gratuit** est à 0 $/mois (2 projets actifs, base de données de 500 Mo, les projets se mettent en pause après une semaine d'inactivité) ; **Pro** commence à **25 $/mois** (inclut un crédit de calcul de 10 $) ; **Team** commence à **599 $/mois** pour la conformité SOC2/ISO et les SLA (source : [supabase.com/pricing](https://supabase.com/pricing)). Le chiffre du projet propre de RAD est bien supérieur au prix de départ du plan Pro, mais vous obtenez une instance dédiée dans votre propre projet GCP plutôt qu'une instance partagée et mesurée à l'usage.
- Une comparaison auto-gérée : Hetzner CPX22 (2 vCPU/4 Go) coûte environ 24 $/mois, un Droplet DigitalOcean 2 vCPU/4 Go coûte le même prix de 24 $/mois, et un GCP Compute Engine e2-standard-2 (2 vCPU/8 Go) coûte environ 49 $/mois — moins cher, mais faire fonctionner toute la pile Supabase (passerelle, authentification, temps réel, stockage, Postgres) vous-même sur l'un de ceux-ci signifie tout opérer à la main.
- Les six services de Supabase réunis représentent une empreinte plus lourde que la plupart des applications sur RAD, ce qui se reflète dans le chiffre de crédit quotidien du projet géré — le coût d'exécution ici, et non les frais de module, est ce qui fait réellement grimper la facture.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Supabase s'exécute dans un projet que RAD gère pour vous, la suppression de l'ensemble du projet délie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet — la suppression logicielle récupérable de 30 jours de Google. Contrairement à la suppression d'un module, cela ne supprime pas Cloud SQL ou la ressource de calcul un par un : l'ensemble du projet s'arrête simplement, et rien n'est facturé pendant qu'il attend, car la facturation est déjà déliée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration, de sorte que la restauration ne peut pas être considérée comme un moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, dans les 30 jours et uniquement par le propriétaire du projet, demande à Google de récupérer le projet et de rattacher son compte de facturation, puis vous demande d'exécuter la mise à jour sur chaque déploiement pour confirmer que tout est revenu. Comme rien n'a été détruit individuellement, cette mise à jour trouve les mêmes ressources déjà présentes — c'est une vérification, pas une reconstruction, et une mise à jour ne facture jamais les frais de module à nouveau. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), donc une restauration ne coûte normalement aucun crédit.

Ce qu'il faut : vous devez être propriétaire du projet (pas un projet dont RAD ne gère que la facturation), vous devez le restaurer vous-même dans les 30 jours — après cela, Google le supprime définitivement — et la restauration est admise comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours dépasser le seuil du niveau (100 crédits pour le niveau sandbox que la plupart des utilisations d'étude/démo conviennent). Google indique que la plupart des services sont de nouveau pleinement fonctionnels dans les 36 heures suivant une restauration.

**Sauvegardes des tables et des fichiers.** Supabase conserve ses tables et les fichiers importés sur leurs propres disques dans le cluster, qui survivent aux redémarrages et aux mises à jour mais sont supprimés avec le déploiement. La sauvegarde planifiée de RAD effectue un instantané de chaque disque chaque nuit, l'un peu après l'autre, et en stocke une archive dans le bucket de sauvegardes, ainsi qu'une copie des buckets Cloud Storage du module. Ce bucket se trouve dans le même projet : pour conserver une sauvegarde au-delà du projet, copiez-la ailleurs avant la suppression. Une restauration s'effectue dans un nouveau déploiement (`enable_backup_import`, Groupe 17).

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois que la fenêtre de restauration de 30 jours est passée, l'alternative est de supprimer Supabase purement et simplement et de le redéployer plus tard. Un redéploiement coûte à nouveau les frais de module (les builds sont inclus) — 110 crédits (11,00 $ US) dans votre propre projet, ou 99 crédits dans un projet géré par RAD.

La suppression ne permet d'économiser de l'argent que si Supabase resterait inutilisé assez longtemps pour compenser ce coût de redéploiement par rapport à son propre coût d'exécution quotidien — par rapport au total du projet propre ci-dessus (environ 7,05 $ US par jour), cela représente environ 2 jours ou plus, ou environ 1 jour ou plus dans un projet géré par RAD (146 crédits par jour). La majeure partie du coût d'exécution ici vient des neuf conteneurs de Supabase (environ 206 $ US par mois), et cette partie s'arrête dès que vous le supprimez.

Conservez d'abord les données : RAD ne sauvegarde pas la base de données propre à Supabase, alors exportez tout ce que vous voulez conserver avant de supprimer.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation :** un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.
- Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue de l'API Google Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les propres frais de RAD et les estimations de crédits quotidiens ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause/restauration ; [supabase.com/pricing](https://supabase.com/pricing) pour les propres plans de cloud hébergé de Supabase.

## 1. Vue d'ensemble {#1-overview}

Le déploiement Supabase exécute une passerelle API Kong comme charge de travail GKE principale,
devant un ensemble de microservices Supabase. Il relie les services Google Cloud suivants :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Passerelle API (calcul) | GKE Autopilot | Pods de passerelle Kong, 1 vCPU / 2 Gio par défaut, auto-scalés horizontalement |
| Microservices | GKE Autopilot (services additionnels) | Authentification GoTrue, PostgREST, Realtime, API Storage, Studio — chacun un déploiement séparé |
| Base de données | GKE Autopilot (dans l'espace de noms `supabase/postgres`) | Requis — Supabase est nativement PostgreSQL. Pas Cloud SQL : `main.tf` définit `database_type = "NONE"` sur la fondation et exécute `supabase/postgres` comme service additionnel |
| Stockage d'objets | Cloud Storage | Un bucket dédié suffixé par `storage` pour les téléchargements de fichiers |
| Secrets | Secret Manager | Secret de signature JWT (auto-généré), clé anonyme, clé de rôle de service, clé publiable, clé secrète et secret_key_base |
| Ingress | Cloud Load Balancing | LoadBalancer externe, domaine personnalisé optionnel + certificat géré |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** Le moteur de base de données est fixe ; l'utilisation de tout autre moteur
  interrompt le démarrage.
- **Kong s'exécute en mode déclaratif (sans base de données).** Le routage est défini dans
  `/home/kong/kong.yml` intégré à l'image du conteneur — aucune base de données Kong n'est nécessaire.
- **Les clés sont générées pour vous.** Laissez `jwt_secret`, `anon_key` et `service_role_key` vides : le module crée un secret de signature et deux clés correspondantes, et stocke les trois dans Secret Manager. L'exemple de secret de la documentation de Supabase est refusé, car tout le monde connaît la clé qui lui est associée.
- **Le mot de passe du super-utilisateur Postgres dans l'espace de noms est auto-généré.** Comme le
  Realtime `SECRET_KEY_BASE`/`DB_ENC_KEY`, c'est un `random_password` sans
  variable d'entrée correspondante — non fourni par l'utilisateur, et interne uniquement (ClusterIP,
  jamais exposé).
- **pgvector est livré avec l'image de la base de données.** `pgcrypto`, `uuid-ossp` et `pgvector`
  sont livrés avec `supabase/postgres`, de sorte que les fonctionnalités d'IA/d'intégration de Supabase fonctionnent
  dès la sortie de la boîte ; les propres jobs d'extension de la fondation sont désactivés (`enable_postgres_extensions`
  est remplacé par `false` dans `main.tf`) car ils ciblent Cloud SQL.
- **La mise en miroir d'images est toujours activée.** Les images Kong et sidecar sont mises en miroir dans
  Artifact Registry à chaque apply pour éviter les limites de débit de Docker Hub.
- **L'affinité de session est `None`.** Kong est sans état ; le routage persistant n'est pas requis
  au niveau de la passerelle.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres
identifiants sont rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — passerelle Kong et microservices Supabase {#a-gke-autopilot--kong-gateway-and-supabase-microservices}

La charge de travail GKE principale exécute la passerelle API Kong sur le port 8000. Kong achemine toutes
les requêtes entrantes vers les microservices Supabase par préfixe de chemin :

| Préfixe de chemin | Service cible | Port |
|---|---|---|
| `/auth/v1/*` | GoTrue (authentification) | 9999 |
| `/rest/v1/*` | PostgREST (API REST) | 3000 |
| `/realtime/v1/*` | Realtime (WebSocket) | 4000 |
| `/storage/v1/*` | API Storage | 5000 |

Les services Supabase supplémentaires (GoTrue, PostgREST, Realtime, Storage, Studio) sont
déployés en tant que déploiements Kubernetes distincts dans le même espace de noms via
`additional_services`.

- **Console :** Kubernetes Engine → Charges de travail → sélectionnez une charge de travail pour voir les pods, les événements et les métriques. Kubernetes Engine → Services et Ingress affiche l'adresse IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  ```

Voir [App_GKE](App_GKE.md) pour la gestion d'Autopilot, de la mise à l'échelle et du type de charge de travail (Déploiement vs StatefulSet).

### B. PostgreSQL 15 — `supabase/postgres` dans l'espace de noms {#b-postgresql-15--in-namespace-supabasepostgres}

Supabase stocke toutes les données de l'application dans un déploiement `supabase/postgres` exécuté dans
le même espace de noms (un service ClusterIP, jamais exposé en externe) — **pas** Cloud
SQL, et sans proxy d'authentification impliqué. Lors du premier déploiement, le job `db-init` s'y connecte
en tant que `supabase_admin` et définit les mots de passe des rôles de service, crée les schémas Supabase
et applique les autorisations du schéma `public`.

Les données résident sur leur propre disque (`stateful_pvc_size`, 10 Gio par défaut), monté sur `/var/lib/postgresql/disk`, et survivent aux redémarrages et aux mises à jour. La clé avec laquelle Supabase Vault chiffre les secrets (`pgsodium_root.key`) se trouve sur le même disque : une copie des tables sans ce fichier ne peut pas lire les secrets enregistrés.

> **Sites installés avant ce changement.** Leur base de données résidait dans le conteneur et était perdue à chaque redémarrage. La mise à jour dote le site d'une base de données nouvelle et **vide** (`<service-name>-db` ; auparavant, `<service-name>-postgres`). Exportez ce que vous souhaitez conserver au préalable, puis importez-le après la mise à jour :
>
> ```bash
> kubectl exec -n "$NAMESPACE" deploy/<service-name>-postgres -- sh -c \
>   'PGPASSWORD="$POSTGRES_PASSWORD" pg_dump -h localhost -U supabase_admin -d postgres -n public' > public.sql
> ```
>
> ```bash
> # After the update. One message, 'schema "public" already exists', is expected.
> kubectl exec -i -n "$NAMESPACE" deploy/<service-name>-db -- sh -c \
>   'PGPASSWORD="$POSTGRES_PASSWORD" psql -h localhost -U supabase_admin -d postgres' < public.sql
> ```
>
> Cela restitue les tables de `public` avec leurs index, règles et autorisations (grants). Les comptes et les fichiers importés ont leurs enregistrements dans les schémas `auth` et `storage`, qu'elle omet : les utilisateurs doivent s'inscrire à nouveau, et une table faisant référence à `auth.users` génère des erreurs pour les lignes de comptes qui ont disparu.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → le déploiement `<service-name>-db`.
- **CLI :**
  ```bash
  kubectl get deploy,svc,pvc -n "$NAMESPACE" | grep -- -db
  kubectl exec -n "$NAMESPACE" deploy/<service-name>-db -- \
    psql -U supabase_admin -d postgres -c '\dn'
  ```

Pour le modèle de connexion Cloud SQL de la fondation (inutilisé ici), les sauvegardes et la rotation des mots de passe, voir [App_GKE](App_GKE.md).

### C. Cloud Storage {#c-cloud-storage}

Un bucket **Cloud Storage** dédié (déclaré avec `name_suffix = "storage"`) est
provisionné pour les téléchargements de fichiers Supabase. Le compte de service de la charge de travail se voit accorder l'accès automatiquement.
La prévention de l'accès public est définie sur `inherited` afin que les ACL au niveau du bucket puissent être utilisées pour
servir des objets.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<storage-bucket>/        # bucket name is in the Outputs
  ```

Voir [App_GKE](App_GKE.md) pour les options CMEK et les montages GCS Fuse.

### D. Secret Manager — identifiants et clés JWT {#d-secret-manager--jwt-credentials-and-keys}

L'authentification Supabase est basée sur les JWT. Six secrets sont stockés dans Secret Manager :

| Suffixe du secret | Contenu | Notes |
|---|---|---|
| `-jwt-secret` | Secret de signature JWT à 32 caractères | Créé par le module si `jwt_secret` est vide |
| `-anon-key` | JWT anonyme public | Créé par le module si l'entrée est vide |
| `-service-role-key` | JWT de rôle de service | Créé par le module si l'entrée est vide |
| `-publishable-key` | Clé API opaque publiable (anonyme) | Espace réservé si non fournie |
| `-secret-key` | Clé API opaque côté serveur | Espace réservé si non fournie |
| `-key-base` | `secret_key_base` de 64 caractères pour Realtime/Supavisor | Auto-généré si `secret_key_base` est vide |

Le mot de passe de la base de données est généré et géré séparément par la fondation ; son
nom de secret est rapporté dans les Sorties (`database_password_secret`).

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  # Retrieve the JWT signing secret:
  gcloud secrets versions access latest --secret=<prefix>-jwt-secret --project "$PROJECT"
  # Update the anon key after generating a signed JWT:
  echo -n "<signed-anon-jwt>" | gcloud secrets versions add <prefix>-anon-key \
    --data-file=- --project "$PROJECT"
  ```

Voir [App_GKE](App_GKE.md) pour l'intégration et la rotation du Secret Store CSI.

### E. Réseau et ingress {#e-networking--ingress}

Par défaut, la passerelle Kong est exposée via une adresse IP externe de Cloud Load Balancing.
Un domaine personnalisé avec un certificat géré par Google peut être activé, et une adresse IP statique peut
être réservée afin que l'adresse survive aux redéploiements.

- **Console :** Services réseau → Équilibrage de charge ; Réseau VPC → Adresses IP.
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_GKE](App_GKE.md) pour les détails sur les domaines personnalisés et les adresses IP statiques.

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

Les sorties standard/erreur des pods sont acheminées vers Cloud Logging ; les métriques GKE et Cloud SQL sont acheminées vers Cloud Monitoring. Des vérifications de disponibilité et des stratégies d'alerte optionnelles sont disponibles.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Supabase {#3-supabase-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Le job `db-init` se connecte au service `supabase/postgres` dans l'espace de noms en tant que `supabase_admin` et définit de manière idempotente les mots de passe LOGIN sur les rôles de service que l'image laisse sans mot de passe (`authenticator`, `supabase_auth_admin`, `supabase_storage_admin`), crée les schémas `auth`, `storage`, `_realtime` et `realtime` avec leurs autorisations, et définit les GUC de base de données `app.settings.jwt_secret`/`jwt_exp`. Il s'exécute sans blocage (`execute_on_apply = false`) avec sa propre boucle d'attente `pg_isready`, car la fondation crée des jobs d'initialisation avant les services supplémentaires. Il peut être réexécuté en toute sécurité.
- **Lecture des clés.** `gcloud secrets versions access latest --secret=<prefix>-anon-key` fournit la clé pour les applications et les navigateurs, `<prefix>-service-role-key` celle pour les serveurs. Ne placez jamais la seconde dans une application ou une page. Pour utiliser vos propres clés, renseignez les trois entrées ensemble ; une valeur modifiée dans Secret Manager seule n'atteint pas les services. Ne collez jamais le secret de signature sur un site web.
- **Les identifiants JWT sont immuables en tant qu'ensemble.** Les `jwt_secret`, `anon_key` et `service_role_key` doivent toujours être régénérés ensemble. Modifier le secret JWT tout en laissant les clés dérivées inchangées invalide immédiatement tous les jetons émis.
- **Kong est sans état.** La passerelle lit le routage à partir du `kong.yml` déclaratif intégré à l'image. Aucune base de données Kong n'est utilisée.
- **Les sondes de santé sont TCP, pas HTTP `/health`.** Les variables `startup_probe`/`liveness_probe` (et `startup_probe_config`/`health_check_config`) déclarent toutes une valeur par défaut HTTP `GET /health`, mais la configuration déclarative sans base de données de `kong.yml` ne définit aucune route `/health` (seulement `/rest/v1`, `/auth/v1`, `/realtime/v1`, `/storage/v1`, `/pg` et `/` pour Studio) — une sonde HTTP contre elle renverrait 404. `main.tf` remplace inconditionnellement les sondes de démarrage et de vivacité du conteneur Kong déployé par **TCP** sur le port du conteneur, quelle que soit la valeur de ces variables. La sonde de démarrage permet toujours environ 5 minutes (`15 s initial delay × 30
  failures × 10 s period`) pour que la configuration de la base de données au premier démarrage soit terminée.
- **Realtime utilise PostgreSQL LISTEN/NOTIFY.** Aucun Redis n'est requis pour la pile Supabase de base ; `enable_redis` est par défaut `false`.
- **Realtime est accessible à `/realtime/v1/`.** Les bibliothèques clientes de Supabase construisent elles-mêmes cette adresse à partir de l'adresse du site et de la clé `anon`. Les messages entre clients fonctionnent immédiatement. Pour recevoir les modifications d'une table, ajoutez-la d'abord à la publication :
  `alter publication supabase_realtime add table public.my_table;`

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls
les paramètres spécifiques ou notables pour Supabase sont listés ; toutes les autres entrées sont
héritées de [App_GKE](App_GKE.md) avec son comportement et ses valeurs par défaut standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | Adresses e-mail ayant accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources pour le suivi des coûts/propriété. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `supabase` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_display_name` | `Supabase` | Nom convivial affiché dans la console. |
| `application_description` | _(défini)_ | Annotation de description de la charge de travail. |
| `application_version` | `2.8.1` | Tag de version de l'image de la passerelle Kong. Épinglez à une version testée ; évitez `latest` en production. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `container_resources` | `1000m` / `2Gi` | Limite de CPU et limite de mémoire pour le conteneur de la passerelle Kong. Augmentez le CPU à `2000m` pour le trafic de production. |
| `min_instance_count` | `1` | Réplicas minimum de pods Kong. Gardez ≥ 1 — les démarrages à froid perturbent les flux de redirection OAuth. |
| `max_instance_count` | `3` | Réplicas maximum de pods Kong (plafond de l'autoscaler). |
| `container_port` | `8000` | Port proxy HTTP de Kong. |
| `enable_cloudsql_volume` | `false` | Sidecar Cloud SQL Auth Proxy. Non utilisé par Supabase — chaque service se connecte directement à `supabase/postgres` dans l'espace de noms. |
| `enable_vertical_pod_autoscaling` | `false` | Laissez Autopilot ajuster automatiquement les requêtes de ressources. |
| `container_image_source` | `custom` | Mode source de l'image. `custom` construit via Cloud Build à partir de `Supabase_Common/scripts/Dockerfile`. |
| `enable_image_mirroring` | `true` | Toujours activé — Kong est mis en miroir de Docker Hub vers Artifact Registry. |

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres supplémentaires non secrets. Les valeurs principales de Kong/Supabase sont définies automatiquement. |
| `secret_environment_variables` | `{}` | Références Secret Manager supplémentaires injectées comme variables d'environnement. |
| `jwt_secret` | `""` | Secret de signature, 32 caractères ou plus. Vide : le module en crée un. **Ne le modifiez pas après le premier déploiement.** |
| `anon_key` | `""` | Clé pour les applications et les navigateurs. Vide : le module en crée une qui correspond au secret. |
| `service_role_key` | `""` | Clé avec accès complet à la base de données. Vide : le module en crée une. **Ne l'exposez jamais dans le code client.** |
| `publishable_key` | `""` | Clé API opaque publiable (anonyme) pour les clients Supabase plus récents. Espace réservé si vide. |
| `supabase_secret_key` | `""` | Clé API opaque côté serveur pour les clients Supabase plus récents. Espace réservé si vide. |
| `secret_key_base` | `""` | Secret de chiffrement interne de 64 caractères pour Realtime/Supavisor. Auto-généré si vide. |
| `site_url` | `""` | Adresse de votre propre application, où les utilisateurs atterrissent après s'être connectés ou après avoir cliqué sur un lien dans un e-mail. Vide : l'adresse de ce site. |
| `api_external_url` | `""` | Adresse figurant dans les liens des e-mails et pour la connexion via un fournisseur. Vide : l'adresse de ce site. |
| `supabase_public_url` | `""` | Adresse de ce site Supabase. Vide : celle attribuée par le module. |
| `jwt_expiry` | `3600` | Expiration JWT en secondes pour les jetons émis par GoTrue. |
| `pgrst_db_schemas` | `public,storage,graphql_public` | Schémas PostgreSQL exposés par PostgREST. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Comment le service Kong est exposé en externe. |
| `session_affinity` | `None` | Kong est sans état ; le routage persistant n'est pas requis. |
| `workload_type` | `null` | Par défaut `Deployment`. |
| `gke_cluster_name` | `""` | Nom du cluster GKE. Laissez vide pour la découverte automatique. |
| `namespace_name` | `""` | Espace de noms Kubernetes. Laissez vide pour générer automatiquement. |
| `termination_grace_period_seconds` | `60` | Secondes avant SIGKILL après SIGTERM. |
| `enable_network_segmentation` | `false` | Créer des ressources Kubernetes NetworkPolicy. |

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` | Activer les modèles de PVC dans le StatefulSet. S'applique uniquement à la passerelle Kong, qui ne détient aucun état. La base de données et les fichiers importés disposent toujours de leur propre disque : voir la section 2.B. |
| `stateful_pvc_size` | `10Gi` | Taille du disque de la base de données et du disque pour les fichiers importés. |

### Groupe 8 — Quota de ressources {#group-8--resource-quota}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_resource_quota` | `false` | Plafonner les comptes CPU/mémoire/objets de l'espace de noms. |
| `quota_memory_requests` / `quota_memory_limits` | `""` | **Doit utiliser des unités binaires (`4Gi`, `8192Mi`)** — les entiers bruts sont lus comme des octets et bloquent toute planification de pod. |

### Groupe 9 — Politiques de fiabilité {#group-9--reliability-policies}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protéger la disponibilité pendant les mises à niveau de nœuds. |
| `pdb_min_available` | `1` | Augmentez `min_instance_count` au-dessus de 1 si vous avez besoin d'une marge d'éviction. |
| `enable_topology_spread` | `false` | Répartir les pods sur plusieurs zones. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe_config` | HTTP `/health`, délai initial de 30 s, 18 échecs | **Ignoré.** `main.tf` code en dur la sonde de démarrage Kong déployée en TCP ; voir §3. |
| `health_check_config` | HTTP `/health`, délai initial de 60 s, 3 échecs | **Ignoré.** `main.tf` code en dur la sonde de vivacité Kong déployée en TCP ; voir §3. |
| `uptime_check_config` | désactivé | Vérification de disponibilité optionnelle de Cloud Monitoring. |
| `alert_policies` | `[]` | Politiques d'alerte métrique optionnelles. |

### Groupe 11 — Automatisation de la charge de travail {#group-11--workload-automation}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laissez vide pour utiliser le job `db-init` intégré. |
| `cron_jobs` | `[]` | Tâches de cluster planifiées (par exemple, routines de nettoyage de base de données). |
| `additional_services` | `[]` | **Microservices Supabase** (GoTrue, PostgREST, Realtime, API Storage, Studio) déployés en tant que déploiements Kubernetes supplémentaires dans le même espace de noms. Chaque entrée spécifie `name`, `image`, `port`, les limites de ressources, les variables d'environnement et la configuration de la sonde. |

### Groupe 12 — CI/CD et intégration GitHub {#group-12--cicd--github-integration}

Intégration standard App_GKE Cloud Build / Cloud Deploy — voir
[App_GKE](App_GKE.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`, `binauthz_evaluation_mode`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | NFS n'est pas nécessaire pour Supabase ; le stockage est géré par GCS. L'activer ajoute un coût inutile. |
| `nfs_mount_path` | `/var/lib/storage` | Chemin de montage si NFS est activé. |

### Groupe 14 — Cloud Storage et Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provisionner le bucket suffixé par `storage`. |
| `storage_buckets` / `gcs_volumes` | _(défini par Common)_ | Buckets supplémentaires / montages GCS Fuse. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | Laissez `NONE` : PostgreSQL s'exécute dans l'espace de noms plutôt que sur Cloud SQL. Avec toute autre valeur, RAD crée une instance Cloud SQL que Supabase n'utilise pas. |
| `application_database_name` | `postgres` | Nom de la base de données. Immuable après le premier déploiement. |
| `application_database_user` | `supabase_admin` | Utilisateur de l'application. Immuable après le premier déploiement. |
| `enable_postgres_extensions` | `false` | Installe des extensions sur une base de données Cloud SQL. Non utilisé : `pgcrypto`, `uuid-ossp` et `pgvector` sont livrés dans l'image `supabase/postgres`. |
| `postgres_extensions` | `["pgcrypto","uuid-ossp","pgvector"]` | Liste des extensions. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |
| `enable_auto_password_rotation` | `false` | Rotation du mot de passe de la base de données sans interruption de service. |

### Groupe 17 — Sauvegarde et maintenance {#group-17--backup--maintenance}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Expression cron (UTC) du CronJob `SERVICE-files-export`. Il archive le disque de la base de données sous la forme `backups/backup-TIME.tar.gz` et le disque des fichiers importés sous la forme `disk-backups/storage/backup-TIME.tar.gz`, à partir d'instantanés, et copie les buckets Cloud Storage du module vers `files/<bucket>/` dans le bucket de sauvegardes. La base de données est dans l'état d'une coupure de courant à ce moment-là ; PostgreSQL la répare au démarrage. |
| `backup_retention_days` | `7` | Nombre de jours pendant lesquels un job de sauvegarde conserve ses archives. La copie des buckets dans `files/` n'est jamais purgée. |
| `enable_backup_import` / `backup_source` / `backup_file` | options de restauration | Restaure à la fois les disques et les buckets dans un nouveau site, avant le démarrage des services. Copiez d'abord les dossiers `backups/`, `disk-backups/` et `files/` de l'ancien bucket de sauvegardes vers le nouveau. La base de données prend automatiquement le mot de passe du nouveau site. Définissez `jwt_secret`, `anon_key` et `service_role_key` avec les valeurs de l'ancien site si des applications externes utilisent ses clés ; avec d'autres valeurs, elles obtiennent de nouvelles clés et leurs utilisateurs doivent se reconnecter. |

**La sauvegarde contient la clé du coffre-fort de Supabase.** Les secrets enregistrés dans le coffre-fort sont chiffrés avec une clé que Supabase conserve sur le disque de la base de données (`pgsodium_root.key`), de sorte que la clé et les secrets chiffrés se trouvent dans la même archive. C'est fait exprès : sans la clé, un site restauré ne pourrait pas lire son coffre-fort. Cela signifie également que quiconque peut lire l'archive peut lire tous les secrets du coffre-fort, en plus des tables et des comptes. Donnez l'accès en lecture au bucket de sauvegardes uniquement aux personnes habilitées à administrer le site, et protégez chaque copie d'une archive de la même manière.

### Groupe 18 — Scripts SQL personnalisés {#group-18--custom-sql-scripts}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — exécuter du SQL à partir d'un bucket GCS après le provisionnement. Voir
[App_GKE](App_GKE.md).

### Groupe 19 — Domaine personnalisé, IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionner Ingress pour les noms d'hôtes personnalisés + certificat géré. |
| `application_domains` | `[]` | Noms d'hôtes à servir. |
| `reserve_static_ip` | `true` | IP externe stable sur les redéploiements. |
| `network_tags` | `[]` | Tags réseau appliqués aux nœuds et aux pods GKE. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les tags de ses machines. |

### Groupe 20 — Identity-Aware Proxy (IAP) {#group-20--identity-aware-proxy-iap}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Exiger la connexion Google devant la passerelle Kong. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Requis lorsque l'IAP est activé (sensible). |
| `iap_support_email` | `""` | Affiché sur l'écran de consentement OAuth. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

> Une personne autorisée à accéder à une application protégée par IAP réussit également la connexion Google des autres applications protégées par IAP dans le même projet :
> n'en prévoyez qu'une par projet, ou les mêmes personnes pour toutes. Plus de détails dans [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Groupe 21 — Cloud Armor {#group-21--cloud-armor}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Attacher une politique Cloud Armor (WAF) au backend Ingress. |
| `admin_ip_ranges` | `[]` | CIDR autorisés à un accès privilégié. |
| `cloud_armor_policy_name` | `default-waf-policy` | Nom de la politique. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend Ingress GKE. |

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen
le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes (passerelle Kong). |
| `namespace` | Espace de noms dans lequel la charge de travail s'exécute. |
| `service_cluster_ip` | ClusterIP intra-cluster. |
| `stage_service_cluster_ips` | Mappage des ClusterIPs pour les services spécifiques à chaque étape. |
| `service_external_ip` | IP externe du LoadBalancer (lorsqu'une IP statique est réservée). |
| `service_url` | URL pour atteindre l'API Supabase via la passerelle Kong. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` | Nom de la base de données de l'application (`postgres`). |
| `database_user` | Utilisateur de la base de données de l'application (`supabase_admin`). |
| `database_password_secret` | Secret Manager secret contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (127.0.0.1 via Auth Proxy) / port. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image Kong déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | État et canaux de surveillance. |
| `initialization_jobs` / `db_import_job` | Noms des jobs de configuration et d'importation (facultatif). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `cicd_configuration` | État et détails CI/CD. |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Dépôt connecté. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Pipeline de build. |
| `kubernetes_ready` | Indique si le cluster/la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État de VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | État de la journalisation d'audit et de CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré du tableau de bord, Supabase Studio (nom d'utilisateur : supabase). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé**
> (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible**
> (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `jwt_secret` | auto-généré ou fixé au premier déploiement | Critique | Le modifier après le déploiement invalide chaque JWT émis ; toutes les connexions client sont interrompues. `anon_key` et `service_role_key` doivent être régénérés ensemble. |
| `anon_key` / `service_role_key` | laisser vide ou JWT signés | Critique | Une clé qui n'est pas signée avec `jwt_secret` renvoie une erreur 401 à chaque appel. Définissez les trois ensemble ou aucun. |
| `enable_cloudsql_volume` | `false` | Faible | Inerte pour Supabase — GoTrue, PostgREST, Realtime et Storage se connectent tous à `supabase/postgres` dans l'espace de noms via leurs propres URL `postgres://`, et non via l'Auth Proxy. |
| `database_type` | `NONE` | Moyen | Avec toute autre valeur, RAD crée une instance Cloud SQL (environ 51 $ US par mois) que Supabase n'utilise jamais : PostgreSQL 15 s'exécute comme un service `supabase/postgres` dans l'espace de noms. |
| `application_database_name` / `_user` | défini une seule fois | Critique | Immuable après le premier déploiement ; le renommage recrée la base de données/l'utilisateur et détruit les données. |
| `enable_backup_import` | `false` sauf restauration | Critique | L'activation sans un `backup_file` valide fait échouer le job d'importation. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`) | Critique | Les entiers bruts sont des octets et bloquent toute planification de pod. |
| `enable_postgres_extensions` | `false` | Faible | Remplacé par `false` dans `main.tf` (les jobs d'extension de la fondation ciblent Cloud SQL, que ce module n'utilise pas) ; les extensions sont livrées dans l'image `supabase/postgres`. |
| `min_instance_count` | `1` | Élevé | Le réglage à `0` permet une mise à l'échelle à zéro ; les démarrages à froid de Kong prennent 15 à 30 s et perturbent les flux de redirection OAuth. |
| `container_resources` CPU | `2000m` pour la production | Élevé | Un CPU insuffisant entraîne une latence élevée et des délais d'attente 504 sous charge. |
| `container_resources` mémoire | `2Gi` minimum | Élevé | Trop peu de mémoire provoque des arrêts OOM sous charge concurrente. |
| `startup_probe_config` / `startup_probe` | inerte — `main.tf` code en dur la sonde déployée en TCP (`failure_threshold=30`, `period_seconds=10`, ~5 min) | Élevé | La définition de ces variables n'a aucun effet sur le conteneur Kong déployé ; ne vous fiez pas à elles pour prolonger la tolérance au premier démarrage — voir §3. |
| `site_url` | l'adresse de votre application | Moyen | Vide signifie ce site Supabase, de sorte que les personnes qui se connectent ou suivent un lien dans un e-mail arrivent là et non dans votre application. |
| `application_version` | épinglé (pas `latest`) | Moyen | Tirer `latest` risque des versions de Kong incompatibles avec la configuration déclarative fournie. |
| `enable_nfs` | `false` | Faible | NFS est inutile pour Supabase ; l'activer ajoute des coûts Filestore et une dépendance qui peut retarder le provisionnement. |
| `enable_redis` | `false` | Moyen | Redis est facultatif. Si défini sur `true`, `redis_host` doit pointer vers un point de terminaison accessible ; un hôte inaccessible provoque des délais d'attente au démarrage de Kong. |

---

Pour le comportement de la fondation référencé tout au long — IAM et Workload
Identity, autoscaling, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, sauvegardes et mise en miroir d'images — voir
**[App_GKE](App_GKE.md)**. La configuration d'application spécifique à Supabase
partagée entre les secrets, le build d'image Kong et le job d'initialisation de
la base de données est décrite dans **[Supabase_Common](Supabase_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Supabase sur GKE Autopilot](../labs/Supabase_GKE.md) —
  déployez-le étape par étape, avec les écrans de la console et les commandes à
  chaque étape.
- [Supabase Common — Configuration d'application partagée](Supabase_Common.md)
  — la configuration partagée par les deux cibles de déploiement.
- Déployé avec [Hasura sur Google Cloud Run](Hasura_CloudRun.md), [Directus sur
  Cloud Run](Directus_CloudRun.md), [Meilisearch sur GKE
  Autopilot](Meilisearch_GKE.md) dans la solution **Services de backend
  d'application**.
