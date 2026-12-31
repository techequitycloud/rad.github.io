---
title: "WordPress on GKE Autopilot — Lab Guide"
description: "Lab pratique : déployez WordPress sur GKE Autopilot dans votre propre projet Google Cloud (installation guidée, vérification, opérations, observabilité et suppression)."
---

<!-- translated-from: docs/labs/Wordpress_GKE.md @ 3ab7d334 sha256:83169be9dea9 -->

# Wordpress on GKE Autopilot — Lab Guide {#wordpress-on-gke-autopilot--lab-guide}

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Wordpress_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 45 à 60 minutes, la majeure partie consistant à attendre le premier déploiement et le certificat ; chaque lab de fonctionnalité prend 15 à 40 minutes ; l'ensemble des labs de bout en bout prend environ 9 à 10 heures.

WordPress est la plateforme de publication open source qui alimente une grande partie du web. Le module **WordPress sur GKE** le déploie sous forme de Kubernetes Deployment sur le cluster GKE Autopilot partagé, exécutant Apache et PHP 8.4, adossé à **Cloud SQL for MySQL** via un sidecar Cloud SQL Auth Proxy, avec `wp-content` (thèmes, plugins et fichiers téléversés) sur le partage NFS partagé et le serveur Redis sur l'hôte NFS disponible pour un cache d'objets. Il est publié via une **Gateway** (équilibreur de charge HTTPS global) sur un nom d'hôte `<ip-with-dashes>.nip.io` avec un certificat géré par Google. Le module est un wrapper léger : les éléments spécifiques à WordPress (une image personnalisée qui télécharge la version de WordPress nommée par `application_version`, les limites PHP qui y sont intégrées, le job `db-init`, ainsi qu'un mot de passe d'installation et huit clés d'authentification et sels dans Secret Manager) proviennent de la configuration de l'application WordPress partagée, et tout le reste provient du socle App_GKE.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur l'éditeur de WordPress. C'est un lab multiple en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1–2).** Déployez une base de référence avec les valeurs par défaut et vérifiez-la, y compris l'installateur WordPress. Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes suivantes : configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploitation, observation, dépannage et suppression (Tâches 3–6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été conçu à partir de tests du code de socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous saurez faire) | Durée | Ajoute des coûts ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer WordPress avec les valeurs par défaut, exécuter l'installateur et trouver chaque ressource créée | 35–50 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers les équipes et étiqueter chaque ressource pour l'attribution des coûts, puis consulter le tableau de bord et les alertes générés | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms des ressources, et comprendre quels champs d'identité sont immuables | 10 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et apprendre quels paramètres d'exécution ne prennent effet qu'à la création | 30 min | Oui (plus de pods) | Aucune |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets Secret Manager dans le pod, et voir les valeurs ressemblant à des identifiants être automatiquement converties en Secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Isoler l'espace de noms avec une NetworkPolicy et ajuster les délais d'arrêt et de déploiement | 25 min | Non | Aucune |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir la charge de travail en StatefulSet avec un disque persistant par pod et **prouver** la persistance avec une séquence écriture-redémarrage-lecture | 35 min | Oui (un disque de 10 Gio par pod) | Aucune |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner la consommation de l'espace de noms avec un ResourceQuota dimensionné pour que les mises à jour progressives continuent de fonctionner | 15 min | Non | Aucune |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Maintenir l'application disponible lors des mises à niveau des nœuds avec un PodDisruptionBudget et répartir les réplicas sur plusieurs zones | 20 min | Oui (un deuxième pod) | Aucune |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes de démarrage, de vivacité et de disponibilité (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité ainsi qu'une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucune |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application atteint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucune |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Déplacer le montage NFS partagé, prouver que les fichiers survivaient à un redémarrage, et comprendre pourquoi NFS fournit également Redis | 20 min | Non | Aucune |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur d'application non root, et le chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucune |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Pointer l'application vers un hôte/port Redis et voir comment la définition d'un mot de passe modifie ce qui est injecté | 15 min | Non | Aucune |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Trouver la base de données MySQL de WordPress, ajouter des alias de variables d'environnement et exécuter une rotation de mot de passe de bout en bout | 30–40 min | Faible | Aucune |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Planifier le CronJob d'export de la base de données, exécuter une sauvegarde à la demande, examiner son contenu et suivre une restauration | 25 min | Faible (bucket de sauvegarde) | Aucune (un exemple `backup.sql` est préparé pour vous) |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS vers la base de données de l'application | 20 min | Négligeable | Vous préparez un bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Placer l'application derrière l'équilibreur de charge Gateway API avec un certificat HTTPS `nip.io` sans configuration (ou votre propre domaine) et contrôler son IP statique | 40 min | Oui (équilibreur de charge global + IP) | Domaine personnel optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google devant l'application avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les injections SQL et les failles XSS et applique une limitation du taux de requêtes (rate-limiting), et voir ce que fait (ou ne fait pas) `enable_cdn` | 35 min | Oui (politique Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; examiner un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer WordPress depuis la plateforme RAD, terminer l'installateur en HTTPS et identifier toutes les ressources qu'il provisionne.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a bien pris effet en consultant la charge de travail, le job, le bucket, le secret ou la politique déployés.
- Exploiter, observer, dépannner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Filestore, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable : la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1). WordPress nécessite une instance **MySQL** : sur un socle partagé `Services_GCP`, cela signifie un déploiement avec `create_mysql = true`.
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` terminés.
- Le rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet, afin de pouvoir lire le cluster, Cloud SQL, Secret Manager et Monitoring. `kubectl` nécessite au moins le rôle **Développeur Kubernetes Engine**.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Obtenir un code de vérification** (**Get verification code**), exécutez les commandes affichées en tant que Propriétaire du projet, puis cliquez sur **Vérifier** (**Verify**)) et d'attribuer le rôle **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tous les autres paramètres — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifient ensuite via **Mettre à jour** (**Update**) sur la page du déploiement après avoir coché **Activer le mode avancé** (**Enable advanced mode**), accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; toutes les tâches et tous les labs ci-dessous les réutilisent :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="wordpress"          # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

# Derived names. The module names everything after the SERVICE NAME:
#   service_name = application_name + tenant_id + an 8-character hash
# and, unless you set namespace_name, the namespace has the same name.
export NS=$(kubectl get ns -o name | cut -d/ -f2 | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export SERVICE="$NS"                       # Deployment / Service / job prefix
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, PDB, NetworkPolicy)
export WL="deploy/$SERVICE"                # becomes sts/$SERVICE in Lab 7
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Deux autres variables proviennent du déploiement en cours et sont définies à la tâche 1, étape 4 : `HOST` (le nom d'hôte HTTPS public) et `URL`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Déploiements** (**Deployments**), cliquez sur **Mettre à jour** (**Update**), cochez **Activer le mode avancé** (**Enable advanced mode**) pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis validez. La plateforme recalcule le plan (re-plans) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Sécurité des mises à jour.** Le tableau des paramètres de chaque lab comporte une colonne **Mise à jour sécurisée** (**Update-safe**) issue des métadonnées du module. Un champ marqué comme sécurisé pour la mise à jour peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce drapeau affiche un avertissement avant toute modification, car celle-ci peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est réglé sur **Appliquer la mise à jour sécurisée** (**Enforce Update Safe**), les champs non marqués sont en lecture seule : c'est la protection de la plateforme pour un déploiement de production, ce n'est pas un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis continuez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors de la mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet personnel.
- **La validation lors du plan fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue au stade du **plan** avec un message d'erreur nommant les variables, et rien n'est modifié. Plusieurs labs vous en présentent délibérément un.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis effectuez un **Retour arrière** (**Revert**, ou conservez les modifications si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause d'un changement.
- **Vérifiez en lisant la ressource déployée.** Chaque étape de vérification lit l'objet en direct : `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'adresse de terminaison, ou un cycle écriture-redémarrage-lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres sont passés au vert sans rien modifier (ce point est signalé dans la section *Attention à* de chaque lab). Une application réussie au vert ne constitue pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

La version de base correspond aux valeurs par défaut du module. Ce qu'elle vous apporte : un pod WordPress (1 vCPU / 2 Go, `min_instance_count = max_instance_count = 1`) dans un Deployment avec la stratégie de mise à jour `Recreate` (en raison de l'utilisation de NFS) ; le partage NFS monté sur `/var/www/html/wp-content` ; un sidecar Cloud SQL Auth Proxy auquel WordPress accède sur `127.0.0.1:3306` ; une base de données MySQL et un utilisateur nommés d'après le service ; une passerelle (Gateway) avec une IP globale réservée, un certificat géré par Google et un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`), devant un service `ClusterIP` ; les buckets `gcs-<service>-data` et `gcs-<service>-backups` ; et un CronJob nocturne d'export de base de données.

1. Ouvrez **Solutions → Catalogue de solutions → Modules RAD** (**Solutions → Solution Catalog → RAD modules**) dans la navigation supérieure de la plateforme RAD, ouvrez **WordPress (GKE)** depuis la liste **Modules de la plateforme** (**Platform Modules**) pour lancer la configuration, choisissez **Formulaire de configuration** (**Configuration Form**) sous *Comment souhaitez-vous configurer ce déploiement ?* (*How would you like to configure this deployment?*) (le formulaire s'ouvre sur l'**Assistant conversationnel** (**Conversational Assistant**) si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id`, puis examinez les paramètres saisis.
   Laissez tout le reste sur les valeurs par défaut pour la version de base. Si un WordPress s'exécute déjà sur le même tenant dans ce projet (y compris la variante Cloud Run — les deux variantes génèrent les mêmes noms), définissez `application_name` (Groupe 3) sur une autre valeur, telle que `wordpress-lab`, et mettez à jour `APP` dans vos variables d'environnement en conséquence.
   Cliquez sur **Déployer le module** (**Deploy Module**), examinez le coût estimé dans la boîte de dialogue de **Confirmation du déploiement** (**Deployment Confirmation**) lorsqu'elle apparaît et cliquez sur **Soumettre** (**Submit**) (si la boîte de dialogue ajoute ensuite une étape de confirmation, comme la vérification d'un projet personnel, terminez-la et cliquez sur **Confirmer** (**Confirm**)), ce qui ouvre la page d'état du déploiement affichant les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'inclus pas, puis compile l'image WordPress avec Cloud Build, crée le mot de passe de la base de données, le mot de passe d'installation et les huit secrets de clés/sels, l'espace de noms, les secrets Kubernetes synchronisés depuis Secret Manager, les buckets, et exécute les jobs uniques : `nfs-setup` et `db-create` du socle, puis `db-init` de WordPress (crée la base de données et l'utilisateur). Enfin, elle crée le Deployment et la Gateway. Un premier déploiement prend environ **25 à 40 minutes**.

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un deuxième apply compatible avec Kubernetes — attendez-vous simplement à deux phases d'apply dans les journaux.

3. Lorsque le déploiement indique qu'il a réussi, réexécutez le bloc de variables d'environnement de la section **Prérequis** (**Prerequisites**) afin que `NS`, `SERVICE` et `PREFIX` soient renseignés, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get deploy,pods,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Attendez-vous à trouver un Deployment nommé `$SERVICE` avec un pod `2/2` prêt (Ready) (WordPress et le proxy), les jobs terminés `…-nfs-setup`, `…-db-create` et `…-db-init`, un CronJob `…-db-export`, un service `ClusterIP` et une passerelle (Gateway) `${PREFIX}-gateway`.

4. Recherchez l'adresse publique. Les sorties (**Outputs**) du déploiement affichent `service_url` ; vous pouvez également la déduire de l'adresse de la passerelle :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

Paramètres du Groupe 1 (affichés dans le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Mise à jour sécurisée | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID de projet d'un projet Google Cloud dans lequel le module GCP_Services a été déployé. Tous les noms de ressources, attributions IAM et activages d'API sont délimités à ce projet. (par ex., 'my-project-123') |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par ex., 'us-central1'). Utilisée comme solution de repli lorsque la découverte réseau ne parvient pas à déterminer la région à partir des sous-réseaux VPC existants. |
| `tenant_id` | `"demo"` | **Non** | Identifiant du tenant utilisé pour nommer les ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter entre 1 et 7 caractères alphanumériques minuscules, sans tirets (par ex., prod, dev, t1) — la limite est fixée par la contrainte de GCP limitant l'ID de compte de service à 30 caractères. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Health.** Un WordPress fraîchement installé redirige chaque page vers son installateur. La page de l'installateur elle-même
   renvoie `200` et constitue le chemin utilisé par la sonde de vivacité (liveness) et le test de santé de la Gateway :

   ```bash
   curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "${URL}/"                  # 302 …/wp-admin/install.php
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/wp-admin/install.php"             # 200
   ```

   > Un certificat géré par Google et une Gateway flambant neufs peuvent prendre **5 à 15 minutes** après la fin du déploiement
   > avant que le HTTPS ne réponde (`000`, `404` ou `502` entre-temps). Testez directement le pod pendant que
   > vous attendez : `kubectl port-forward -n "$NS" "$WL" 8080:80` et `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8080/wp-admin/install.php`.

2. **Exécuter l'installateur.** Ouvrez `${URL}/wp-admin/install.php`. La page demande d'abord le **mot de passe de configuration**, que seules
   les personnes ayant accès aux secrets du projet peuvent lire :

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" --secret="$(gcloud secrets list \
     --project="$PROJECT" --filter='name~wordpress AND name~setup-password' --format='value(name)' --limit=1)"
   ```

   Choisissez ensuite une langue, saisissez le titre d'un site, un nom d'utilisateur administrateur, un mot de passe fort et un e-mail.
   Il n'y a **pas d'administrateur précréé** : quiconque dispose du mot de passe de configuration et termine l'installation devient propriétaire du site. Après l'affichage de *Succès !* (Success!), connectez-vous sur `${URL}/wp-login.php`.

3. **L'adresse du site suit le déploiement.** WordPress construit chaque lien à partir de `WP_HOME`, que
   cette image définit à chaque requête à partir de la variable `GKE_SERVICE_URL` injectée par la plateforme :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- printenv GKE_SERVICE_URL     # https://<a-b-c-d>.nip.io
   curl -s "${URL}/" | grep -o "<title>[^<]*</title>"                    # your site title, from MySQL
   ```

4. **Le chemin de la sonde, la manière dont le kubelet et l'équilibreur de charge l'appellent.** Le test de santé de la Gateway
   a besoin d'un littéral `200` ; une redirection marquerait le backend comme non sain alors que le pod semble correct :

   ```bash
   POD_IP=$(kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].status.podIP}')
   kubectl run probe-check -n "$NS" --rm -i --restart=Never --image=curlimages/curl:8.11.1 -- \
     curl -s -o /dev/null -w "%{http_code}\n" -H "Host: $POD_IP" "http://$POD_IP/wp-admin/install.php"   # 200
   ```

   Il renvoie 200 avant l'exécution de l'installateur comme après, car la page du mot de passe de configuration arrive en premier.
   Cette page n'interroge pas la base de données.

5. **Voir ce que le socle a provisionné :**

   ```bash
   kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'      # Recreate
   kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'
   kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /var/www/html/wp-content              # an NFS export, not overlay
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo "$DB_HOST $DB_NAME $DB_USER"'   # 127.0.0.1 <service> <service>
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" --filter="name~${SERVICE//-/_}"
   kubectl get secretsync,secret -n "$NS"
   ```

   `df` doit afficher `<nfs-ip>:/share/…` sur `wp-content`. `DB_HOST = 127.0.0.1` est le sidecar proxy
   — sur Cloud Run, la même variable est un chemin de socket ; les deux variantes diffèrent ici intentionnellement.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des étiquettes d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms, un Deployment et un compartiment (bucket) **déjà existants**.
**Durée :** 15 min · **Coût :** aucun en dehors des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `support_users` | `[]` | Oui | Destinataires par e-mail des alertes Cloud Monitoring. Une liste non vide active également la surveillance : un canal de notification par e-mail par adresse, des alertes d'utilisation du CPU et de la mémoire, ainsi qu'un tableau de bord GKE. N'accorde aucun accès IAM. |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module. À utiliser pour faire respecter les politiques organisationnelles de marquage telles que le centre de coûts, l'environnement ou l'équipe propriétaire (par ex. &#123; environment = "dev", team = "platform" &#125;). |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que les canaux de notification, deux politiques d'alerte et un tableau de bord soient **créés**, et que les étiquettes soient **mises à jour sur place** sur l'espace de noms, le Deployment, les objets de compte de service et les compartiments (buckets). Rien n'est remplacé. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

```bash
# Labels reached the live Kubernetes objects (they existed before this update)
kubectl get ns "$NS" --show-labels | tr ',' '\n' | grep -E "env=|cost-team="
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.labels}{"\n"}'          # contains cost-team: platform

# ...and a GCS bucket
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(labels)"

# Monitoring objects created by support_users
gcloud beta monitoring channels list --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,type,labels.email_address)"
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,enabled)"                                      # cpu- and memory-utilization-alert
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "GKE Dashboard"
```

Résultat attendu : les deux étiquettes présentes sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `App_GKE Application - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/" >/dev/null; done`) pour voir bouger les panneaux de requêtes et de CPU.

#### Points de vigilance {#watch-out-for}

- Les étiquettes doivent être des clés/valeurs en minuscules (règles des étiquettes GCP). Une étiquette invalide fait échouer l'apply sur la première ressource GCP qui la rejette.
- `support_users` sert uniquement aux alertes. L'accès à l'application est contrôlé par IAP (Lab 20), et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

La réversion supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité ou `alert_policies` — maintient la surveillance activée).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** Modifier ce que les opérateurs voient de l'application sans perturber aucun nom de ressource, et savoir quel champ d'identité ne doit jamais changer.

**Vous allez :** définir un nom d'affichage et une description et trouver où ils s'affichent · comprendre pourquoi `application_name` est fixe · voir ce que fait `application_version` sur un build personnalisé.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** `support_users` du Lab 2 permet l'existence du tableau de bord, qui est l'endroit où le nom d'affichage apparaît.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `application_name` | `"wordpress"` | **Non** | Base de chaque nom de portée application (`SERVICE`, espace de noms, base de données, compartiments, nom d'image). Le modifier crée un tout nouveau déploiement à côté de l'ancien avec une base de données vide. À définir uniquement lors de la création. |
| `application_display_name` | `"Wordpress"` | Oui | Nom lisible par l'humain utilisé dans le titre du tableau de bord de surveillance et la description de l'IP statique. |
| `application_description` | `"Wordpress CMS on GKE"` | Oui | Description en texte libre pour la plateforme et la documentation. |
| `application_version` | `"latest"` | Oui | Tag d'image. Avec `container_image_source = "custom"`, une nouvelle valeur déclenche un job Cloud Build et un déploiement progressif (rollout). |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Lab GKE App"                       # shows up in the dashboard title
application_description  = "App_GKE lab deployment"            # documentation only
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Seul le tableau de bord est mis à jour sur place ; aucune modification de la charge de travail. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab GKE App"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

#### Pour aller plus loin {#explore-further-1}

- **Montée de version :** `application_version` est la version de WordPress que l'image télécharge ; `latest` signifie `7.2`. Définissez une version exacte plus récente que celle que vous exécutez, jamais plus ancienne, et effectuez d'abord une sauvegarde (Lab 17). Surveillez **Cloud Build → History** pour un nouveau build, puis confirmez le nouveau tag : `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. Les pods utilisent `imagePullPolicy: Always` pour les images personnalisées, de sorte qu'une image reconstruite sous un tag réutilisé est tout de même récupérée (pulled).

#### Points de vigilance {#watch-out-for-1}

- Une montée de version reconstruit l'image — elle teste Cloud Build autant que le module. Si le build échoue, la charge de travail conserve l'image précédente.
- Le socle utilise la stratégie **Recreate** (le NFS est monté), de sorte qu'un déploiement de version entraîne une brève interruption pendant que l'ancien pod s'arrête avant que le nouveau ne démarre.

#### Rétablir {#revert-1}

```hcl
application_display_name = "Wordpress"
application_description  = "Wordpress CMS on GKE"
application_version      = "latest"     # means 7.2: skip this if you moved to a newer release
```

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** contrôler le nombre de pods en cours d'exécution et leur taille, choisir entre l'autoscaling horizontal (HPA) et vertical (VPA), et découvrir quels paramètres d'runtime ne sont appliqués que lors de la création de la charge de travail.

**Vous allez :** augmenter le seuil minimal et maximal du HPA et observer l'apparition d'un deuxième pod · allonger le délai d'expiration (timeout) de l'équilibreur de charge · modifier la taille du pod et le voir remplacé · constater que le plan refuse un VPA avec un minimum supérieur à 1.
**Temps :** 30 min · **Coût :** chaque pod supplémentaire est facturé pour ses demandes de CPU et de mémoire (Autopilot facture les requêtes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | `false` provisionne l'infrastructure sous-jacente (base de données, stockage, espace de noms) sans la charge de travail. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Active l'autoscaling vertical (VPA), qui ajuste automatiquement les requêtes de CPU et de mémoire pour les pods en fonction de l'utilisation observée. Recommandé pour les clusters GKE Autopilot, qui facturent selon la consommation réelle des ressources — des requêtes correctes réduisent les coûts. Laissez à false pour gérer manuellement les requêtes de ressources via container_resources. |
| `container_image_source` | `"custom"` | **No** | `custom` compile avec Cloud Build ; `prebuilt` déploie `container_image` tel quel (le plan échoue s'il est vide). |
| `min_instance_count` | `1` | Yes | HPA `minReplicas`. Le seuil minimal du HPA n'est jamais inférieur à 1 — `0` est traité comme 1 sur GKE. |
| `max_instance_count` | `1` | Yes | HPA `maxReplicas` ; représente également le plafond de coûts. Doit être supérieur ou égal au minimum (vérification au moment du plan). |
| `container_image` | `""` | Yes | Substitution d'URI d'image de conteneur. Par défaut, vide depuis Wordpress_Common (ce qui implique un build personnalisé). |
| `container_port` | `80` | Yes | Port sur lequel le conteneur écoute ; le Service le cible. Doit correspondre à l'application : Apache écoute sur le port 80 dans cette image. |
| `container_resources` | `null` | Yes | Requêtes et limites de ressources en CPU, mémoire et stockage éphémère optionnel pour le conteneur. Les limites plafonnent les ressources maximales qu'un conteneur peut consommer ; les requêtes informent la planification et la facturation de GKE Autopilot. Remplace les valeurs par défaut de l'application. Exemple : &#123; cpu_limit = "1000m", memory_limit = "2Gi", cpu_request = "500m", mem_request = "1Gi" }. |
| `timeout_seconds` | `300` | Yes | Délai d'expiration (timeout) du backend écrit dans le `GCPBackendPolicy` de la Gateway (`timeoutSec`). Prend effet une fois que la Gateway existe (Labs 19–21). |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP utilisée par le backend du Service Kubernetes. Utilisez 'http1' pour le protocole HTTP/1.1 standard (valeur par défaut pour la plupart des applications), ou 'h2c' pour HTTP/2 cleartext (requis pour les services gRPC). |
| `container_build_config` | voir `variables.tf` | Yes | Paramètres Cloud Build : `dockerfile_path`, `dockerfile_content`, `context_path`, `build_args`, `artifact_repo_name`, `base_image`. |
| `enable_image_mirroring` | `true` | **No** | Copie une image externe dans Artifact Registry avant le déploiement (évite les limites de taux de Docker Hub). |
| `enable_cloudsql_volume` | `true` | Yes | Ajoute le sidecar Cloud SQL Auth Proxy ; l'application accède à la base de données sur `127.0.0.1`. Doit être `false` lorsque `database_type = "NONE"` (vérification au moment du plan). |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Paramètre du chemin de socket. Sur GKE, le proxy écoute sur le TCP de bouclage (loopback) et ce chemin n'est pas monté dans le conteneur de l'application, il n'a donc aucun effet visible. |
| `service_annotations` | `{}` | Yes | Annotations personnalisées appliquées à la ressource Service Kubernetes. À utiliser pour une configuration avancée de GKE ou de l'équilibreur de charge qui n'est pas exposée en tant d'attribut Terraform direct. (par ex., &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }) |
| `service_labels` | `{}` | Yes | Labels personnalisés appliqués spécifiquement à la ressource Service Kubernetes. Ceux-ci s'ajoutent à resource_labels et peuvent être utilisés pour l'attribution des coûts au niveau du service ou le regroupement opérationnel. (par ex., &#123; category = "production", tier = "frontend" }) |
| `cpu_limit` | `"1000m"` | Yes | Limite de CPU allouée à chaque instance de conteneur WordPress. Spécifiée en millicores (par ex., '1000m' = 1 vCPU) ou en nombres entiers (par ex., '2'). À augmenter pour les sites à fort trafic ou lorsque WooCommerce ou des plugins lourds sont utilisés. (par ex., '1000m', '2000m') |
| `memory_limit` | `"2Gi"` | Yes | Limite de mémoire allouée à chaque instance de conteneur WordPress. Spécifiée en Mi ou Gi (par ex., '512Mi', '2Gi'). WordPress avec les plugins courants nécessite généralement au moins 512Mi ; à augmenter pour les bibliothèques multimédias volumineuses ou les sites à forte concurrence. (par ex., '2Gi', '4Gi') |
| `php_memory_limit` | `"512M"` | Yes | Limite de mémoire PHP pour le processus WordPress. À augmenter lors de l'exécution de plugins gourmands en mémoire tels que des constructeurs de pages (page builders) ou WooCommerce avec de grands catalogues. Doit être inférieure ou égale à memory_limit. (par ex., '256M', '512M') |
| `upload_max_filesize` | `"64M"` | Yes | Taille maximale d'un fichier unique pouvant être téléchargé via le chargeur de médias WordPress ou pour les images de produits WooCommerce. Doit être inférieure ou égale à post_max_size. (par ex., '64M', '256M') |
| `post_max_size` | `"64M"` | Yes | Taille maximale d'un corps de requête HTTP POST complet accepté par PHP. Doit être supérieure ou égale à upload_max_filesize pour permettre le téléchargement de médias de la taille configurée. (par ex., '64M', '256M') |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
min_instance_count = 2          # HPA floor: a second pod starts
max_instance_count = 5          # HPA ceiling / cost cap
timeout_seconds    = 600        # LB backend timeout (visible from Lab 19 on)
container_resources = {
  cpu_limit    = "2000m"        # the pod is replaced with this size (see Verify)
  memory_limit = "1Gi"
  cpu_request  = "500m"
  mem_request  = "512Mi"        # mem_request — a misspelt key is silently dropped
}
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. Le HPA est mis à jour en place et met à l'échelle le Deployment à 2 pods en une minute ou deux. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 5  REPLICAS 2
kubectl get pods -n "$NS" -l app="$APP"                               # two pods, 2/2 Running

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Attendu : le HPA indique `2/5` et deux pods s'exécutent. Les colonnes de ressources affichent les tailles que vous avez définies (Autopilot peut arrondir une taille à une valeur qu'il autorise) : les pods sont remplacés par la nouvelle taille. *À lire à partir du code (`App_GKE/container_sizes.tf`) ; l'enregistrement lié est plus ancien.*

#### Pour aller plus loin {#explore-further-2}

- **Prouver la protection du plan :** définissez `enable_vertical_pod_autoscaling = true` alors que `min_instance_count = 2`. La mise à jour échoue au moment du plan avec le message *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Essayez ensuite `min_instance_count = 1` avec le VPA activé : l'apply passe, `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa`, et `kubectl get hpa -n "$NS"` affiche **No resources found**.
- **Image pré-construite :** `container_image_source = "prebuilt"` avec un `container_image` vide fait échouer le plan — essayez pour voir le message. Une véritable image pré-construite doit écouter sur le port `container_port` et répondre au chemin de la sonde, sinon le déploiement ne devient jamais Ready.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` ne s'appliquent qu'**au moment de la création** sur un déploiement en cours : apply vert, pas de diff, aucun changement.
- Sur Autopilot, vous payez pour les **requêtes**. Laisser les requêtes non définies les rend égales aux limites.
- `max_instance_count` multiplié par les connexions BDD par pod doit rester inférieur au `max_connections` de Cloud SQL.

#### Rétablir {#revert-2}

```hcl
min_instance_count = 1
max_instance_count = 1
timeout_seconds    = 300
container_resources = null
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

Le HPA redimensionne à un seul pod.

---

**Paramètres propres à WordPress dans ce groupe.**

- `cpu_limit` et `memory_limit` (par défaut `1000m` / `2Gi`) dimensionnent le conteneur WordPress ; le test du module a lu `1` CPU / `2Gi` renvoyés par le pod. Comme pour `container_resources`, une modification ultérieure remplace le pod par la nouvelle taille.
- `php_memory_limit`, `upload_max_filesize` et `post_max_size` (par défaut `512M`, `64M`, `64M`)
  sont des **arguments de build** écrits dans `php.ini`, de sorte que la modification de l'un d'eux reconstruit l'image. Essayez :

  ```hcl
  php_memory_limit = "768M"
  ```

  ```bash
  kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.metadata.generation}{"\n"}'      # note it
  # after the Update:
  kubectl rollout status deploy/"$SERVICE" -n "$NS" --timeout=900s
  kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.metadata.generation}{"\n"}'      # one higher
  kubectl exec -n "$NS" "$WL" -c "$APP" -- php -r 'echo ini_get("memory_limit"), PHP_EOL;'   # 768M
  ```

  La nouvelle image se déploie d'elle-même : le modèle de pod (pod template) transporte un hash du build, donc une image reconstruite remplace le pod. Dans le test du module, avant que cela ne soit corrigé, l'image était reconstruite mais le pod continuait d'exécuter l'ancienne ; avec le correctif, `768M` → `1024M` a redéployé le Deployment et PHP a rapporté `1024M` sans intervention manuelle. Maintenez `post_max_size` à ou au-dessus de `upload_max_filesize`.
  Remettez-le à `512M` par la suite.

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objective :** Transmettre la configuration et les secrets au pod en toute sécurité — les valeurs en clair sous forme de variables d'environnement, les secrets Secret Manager via la synchronisation GKE Secret Manager, et les valeurs en clair aux allures d'identifiants automatiquement retirées de la configuration du pod (pod spec).

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement en clair · observer une valeur nommée comme un jeton devenir un `secretKeyRef` · lire le calendrier de rotation.
**Temps :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en clair sur le conteneur de l'application. `$(GKE_SERVICE_URL)` dans une valeur est remplacé par l'URL du service. |
| `secret_environment_variables` | `{}` | Oui | Nom de la variable d'environnement → **nom de secret** Secret Manager. La valeur est synchronisée dans le Secret `<PREFIX>-secrets` de l'espace de noms et injectée avec `secretKeyRef` ; le compte de service (SA) de la charge de travail se voit accorder l'accès à chaque secret nommé. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de notification de rotation sur les secrets gérés par le module (le suffixe `s` est obligatoire). Publie une notification ; ne fait rien tourner par lui-même — voir le lab 16 pour la rotation réelle des mots de passe de base de données. |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création ou la mise à jour d'un secret avant l'exécution des étapes dépendantes. |

#### Étape 1 — Configurer {#step-1--configure-3}

Créez d'abord le secret (une référence à un secret manquant fait échouer le déploiement). Éinglelez la réplica sur votre région — les projets gérés par RAD refusent les secrets répliqués globalement :

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Ensuite dans **Update** :

```hcl
environment_variables = {
  LAB_GROUP     = "5"                       # plain config, visible in the pod spec
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/wp-login.php"   # sentinel replaced with the service URL
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
secret_propagation_delay = 45
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Update**. Le secret est ajouté au SecretSync, les Secrets Kubernetes sont mis à jour et le pod fait l'objet d'un retour arrière (roll). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / https://<a-b-c-d>.nip.io/wp-login.php / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/wp-login.php
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

Un pod qui est `2/2 Running` constitue lui-même une preuve ici : un `secretKeyRef` indéchiffrable empêche un pod de démarrer.

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes effectue une rotation toutes les **120 s** environ, donc d'ici 1 à 2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom comportant un double tiret bas (`LAB__KEY`) et observez le rejet de la synchronisation.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan (plan) ou le démarrage du pod échoue.
- `secret_rotation_period` ne fait tourner rien du tout — il programme uniquement des notifications.
- Les valeurs ayant fait l'objet d'une rotation atteignent le Secret Kubernetes en 2 minutes environ, mais n'atteignent le **pod** qu'au redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — Backend GKE et cluster (Groupe 6) {#lab-6--gke-backend--cluster-group-6}

> **Objective :** isoler l'espace de noms WordPress avec une NetworkPolicy et ajuster les délais d'arrêt et de déploiement, tout en maintenant le fonctionnement du chemin du répartiteur de charge (load balancer).

**You will :** activer la segmentation réseau ; prouver que WordPress accède toujours à Cloud SQL et que le chemin Internet fonctionne toujours ; ajuster la période de grâce et le délai d'expiration du déploiement.
**Temps :** 25 min · **Coût :** aucun · **Prérequis / configuration externe :** Multi-Cluster Services nécessite un fleet enregistré ; le service mesh nécessite Cloud Service Mesh — tous deux sont optionnels et non requis pour ce lab.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Oui | Active les services multi-clusters (MCS) en créant un ServiceExport pour l'application. Permet au service d'être consommé à partir d'autres clusters GKE du même fleet. Nécessite l'activation de la fonctionnalité GKE Hub Multi-Cluster Services sur le cluster. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `configure_service_mesh` | `false` | **Non** | Active l'injection de maillage de services Istio pour l'espace de noms de l'application. Lorsqu'il est défini sur true, le module ajoute le label 'istio-injection: enabled' à l'espace de noms, ce qui pousse Istio à injecter un sidecar Envoy dans chaque pod. Nécessite l'installation de Cloud Service Mesh ou d'Anthos Service Mesh sur le cluster. |
| `service_type` | `"LoadBalancer"` | **Non** | `LoadBalancer` (IP L4 externe), `ClusterIP` (interne), `NodePort`. Tant qu'une passerelle (Gateway) est utilisée (Lab 19, CDN ou Cloud Armor), `LoadBalancer` est créé en tant que `ClusterIP`, de sorte que la passerelle constitue le seul point d'entrée public. |
| `workload_type` | `null` | **Non** | `Deployment` ou `StatefulSet`. Voir le lab 7. |
| `termination_grace_period_seconds` | `30` | Oui | Période de grâce SIGTERM → SIGKILL (0–3600). |
| `enable_network_segmentation` | `false` | **Non** | Crée la NetworkPolicy `<PREFIX>-namespace-isolation` restreignant le trafic entrant et sortant (ingress et egress). |
| `gke_cluster_name` | `""` | **Non** | Cluster cible ; vide = découvrir le cluster Services_GCP. |
| `namespace_name` | `""` | **Non** | Espace de noms explicite ; vide = `SERVICE`. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site ainsi que ses disques. Pour le déplacer, créez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `session_affinity` | `"ClientIP"` | Oui | `ClientIP` (persistant par IP client) ou `None`. |
| `deployment_timeout` | `1800` | Oui | Durée pendant laquelle l'apply attend la fin du déploiement. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du déploiement Kubernetes : 'RollingUpdate' (zéro interruption, deux pods se chevauchent brièvement) ou 'Recreate' (arrêter complètement l'ancien pod avant de démarrer le nouveau). Laissez à null pour déduire : Recreate pour les applications reposant sur NFS, RollingUpdate sinon. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 60      # let in-flight requests finish
deployment_timeout               = 2400    # first boots and big images take time
session_affinity                 = "ClientIP"
service_type                     = "LoadBalancer"
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Crée une NetworkPolicy ; le modèle de pod change (période de grâce), WordPress redémarre donc. 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# WordPress can still reach the database through the proxy, and the LB path still works
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/wp-admin/install.php"              # 200 (Apache and PHP answer; MySQL is the next check)
kubectl exec -n "$NS" deploy/"$SERVICE" -c "$APP" -- php -r \
  '$m = new mysqli(getenv("DB_HOST"), getenv("DB_USER"), getenv("DB_PASSWORD"), getenv("DB_NAME")); echo $m->query("select 1")->fetch_row()[0], PHP_EOL;'   # 1
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 60
```

La règle autorise le trafic à l'intérieur de l'espace de noms, depuis les plages du répartiteur de charge et des sondes de santé de Google, le DNS, l'IP privée de l'instance Cloud SQL, le serveur NFS et Redis.

#### Pour aller plus loin {#explore-further-4}

- Démarrez un pod jetable dans un autre espace de noms et essayez d'atteindre WordPress directement — cela devrait expirer (timeout) :
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/wp-admin/install.php`.
- Lisez les règles de trafic sortant (egress) et notez que la règle Cloud SQL cible la véritable IP privée de l'instance.

#### Points de vigilance {#watch-out-for-4}

- `gke_cluster_name` et `namespace_name` ne sont pas sécurisés pour les mises à jour (update-safe) : les modifier déplace l'application (et recrée la passerelle ainsi que son IP réservée). Si vous décidez de les épingler, faites-le sur les valeurs dérivées visibles aujourd'hui (`$CLUSTER`, `$NS`).
- `deployment_strategy = "RollingUpdate"` exécute brièvement deux pods WordPress sur le même partage NFS et la même base de données lors d'une mise à jour ; WordPress s'en sort, mais un plugin ou une mise à jour principale exécutée sur l'un pendant que l'autre dessert le trafic peut laisser `wp-content` à moitié écrit. L'élément déduit `Recreate` évite précisément cela ; ne le surchargez (override) que si vous acceptez le chevauchement. Vérifiez le résultat avec `kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}'`.
- Activer `configure_service_mesh` ou `enable_multi_cluster_service` sans la fonctionnalité de plateforme sous-jacente fait échouer l'apply ou n'a aucun effet utile.

#### Rétablir {#revert-4}

`enable_network_segmentation = false`, `termination_grace_period_seconds = 30`, `deployment_timeout = 1800`.

---

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** Donner à chaque réplica son propre disque de bloc persistant en basculant la charge de travail vers un StatefulSet, et prouver que les données survivent au remplacement d'un pod.

**Vous allez :** convertir le Deployment en un StatefulSet avec un PVC HDD de 10 Gio · ajouter un Service sans tête (headless) · écrire un fichier marqueur, supprimer le pod, puis relire le marqueur depuis le remplaçant.
**Durée :** 35 min · **Coût :** un disque persistant standard de 10 Gio par réplica (conservé jusqu'à ce que vous le supprimiez) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **Non** | `true` ajoute un modèle de PVC par pod et sélectionne automatiquement `StatefulSet` (le plan échoue si `workload_type = "Deployment"`). |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille du PVC, par ex. `"10Gi"` — requis lorsqu'il est activé (vérification au moment du plan). |
| `stateful_pvc_mount_path` | `"/data"` | **Non** | Emplacement de montage du PVC — requis lorsqu'il est activé ; doit différer de `nfs_mount_path` et de tout montage GCS (vérification au moment du plan). |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes utilisée pour provisionner les PVC du StatefulSet. Détermine le type de disque et le mode d'accès. Laissez vide pour utiliser la StorageClass par défaut du cluster. Pour GKE Autopilot, 'standard-rwo' (Balanced PD, ReadWriteOnce) est la valeur par défaut. (ex. 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée `<SERVICE>-headless` (`clusterIP: None`) pour un DNS stable par pod. |
| `stateful_pod_management_policy` | `null` | Oui | `OrderedReady` ou `Parallel`. |
| `stateful_update_strategy` | `null` | Oui | `RollingUpdate` ou `OnDelete`. |
| `stateful_fs_group` | `0` | Oui | Pod `fsGroup` : Kubernetes rend le volume accessible en écriture par le groupe pour ce GID et l'ajoute aux groupes de chaque conteneur, afin qu'une application non-root puisse écrire. |

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
workload_type                  = "StatefulSet"   # explicit, though stateful_pvc_enabled implies it
stateful_pvc_enabled           = true
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/srv/appdata"  # NOT /mnt/nfs — one path, one volume
stateful_pvc_storage_class     = "rad-hdd-rwo"      # HDD: keeps SSD_TOTAL_GB quota free
stateful_headless_service      = true
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
stateful_fs_group              = 1000            # app runs as uid 999; any non-zero GID makes the PVC writable
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Le formulaire avertit : `workload_type` et `stateful_pvc_enabled` ne sont pas sécurisés pour les mises à jour. Le Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé, attendez-vous donc à une brève interruption. ~10 minutes. Ensuite :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 1000
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /srv/appdata /mnt/nfs   # a real block device + the NFS share

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /srv/appdata/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/appdata/marker.txt   # lab7-marker
curl -s "$URL/" | grep -o "<title>[^<]*</title>"   # still serving
```

#### Pour aller plus loin {#explore-further-5}

- Essayez `stateful_pvc_mount_path = "/mnt/nfs"` (le chemin NFS) : le plan échoue — *"A container cannot mount two volumes at one path."*
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue ainsi que les compagnons de taille/chemin s'ils sont manquants.
- Augmentez `min_instance_count` à 2 : un second pod `$SERVICE-1` ne démarre qu'après que `-0` est Ready (`OrderedReady`) et obtient son **propre** PVC `data-$SERVICE-1` — le stockage par pod n'est pas un stockage partagé (utilisez NFS, Lab 13, pour cela).

#### Points de vigilance {#watch-out-for-5}

- `stateful_fs_group` ne s'applique qu'à la création sur un StatefulSet : le modifier ultérieurement applique un changement vert sans rien modifier.
- Modifier `stateful_pvc_storage_class` ultérieurement n'affecte que les nouveaux PVC ; les disques existants conservent leur classe sans différence dans le plan.
- La classe par défaut utilise des SSD et le quota régional `SSD_TOTAL_GB` est faible sur les projets de lab ; réduire l'échelle à zéro **conserve** les PVC.
- **Pour WordPress, le PVC est monté par défaut au mauvais emplacement.** `stateful_pvc_mount_path`
  utilise par défaut le chemin générique `/data` du socle, et WordPress n'y écrit rien : ses données sont dans
  `wp-content`, que le partage NFS contient déjà. Activer le PVC tel quel crée et facture un disque
  qui reste vide. Pour conserver `wp-content` sur un disque de bloc au lieu du NFS, définissez
  `stateful_pvc_mount_path = "/var/www/html/wp-content"` **et** `enable_nfs = false` (un chemin
  ne peut pas porter deux montages) — ainsi que `enable_redis = false` ou un `redis_host` personnel, car
  Redis réside sur le serveur NFS — sur un nouveau déploiement, le contenu d'un site existant n'est pas copié.
  Cette variante WordPress du lab n'a pas été testée lors du test du module ; vérifiez avec `df -h
  /var/www/html/wp-content` dans le pod.
- Une mise à jour de StatefulSet échoue parfois avec l'erreur *"Missing Resource Identity After Update"* (un bug du provider). Le changement a généralement bien eu lieu : relancez **Update** sans modification ; l'opération se termine.

#### Rétablir {#revert-5}

```hcl
workload_type                  = null       # back to Deployment
stateful_pvc_enabled           = null
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/data"
stateful_pvc_storage_class     = "standard-rwo"
stateful_headless_service      = null
stateful_pod_management_policy = null
stateful_update_strategy       = null
stateful_fs_group              = 0
```

Le StatefulSet est remplacé par un Deployment (`export WL="deploy/$SERVICE"`). **Les PVC ne sont pas supprimés avec le StatefulSet** — supprimez-les pour stopper la facturation : `kubectl delete pvc -n "$NS" -l app="$APP"` (ou `kubectl delete pvc data-$SERVICE-0 -n "$NS"`).

---

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** Plafonner le total du CPU, de la mémoire et du nombre d'objets que l'espace de noms peut utiliser, dimensionné de sorte que les déploiements normaux (rollouts) rentrent toujours dans les limites.

**Vous allez :** créer un ResourceQuota avec une marge de sécurité (headroom) · lire l'utilisation en direct par rapport à celui-ci · voir le plan rejeter une valeur de mémoire en entier brut.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée le ResourceQuota `app-quota` dans l'espace de noms. |
| `quota_cpu_requests` | `""` | Oui | Total des requêtes CPU pour tous les pods (vide = pas de limite). |
| `quota_cpu_limits` | `""` | Oui | Total des limites CPU ; ≥ aux requêtes. |
| `quota_memory_requests` | `""` | Oui | Total des requêtes mémoire. **Suffixe binaire requis** — un entier brut représente des octets et est rejeté au moment du plan. |
| `quota_memory_limits` | `""` | Oui | Total des limites mémoire ; ≥ aux requêtes. Suffixe binaire requis. |

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
enable_resource_quota = true
quota_cpu_requests    = "4"       # >= 2x what the app + sidecar + jobs request,
quota_cpu_limits      = "8"       # so a surge pod or a Job can still be admitted
quota_memory_requests = "8Gi"     # binary suffix: "8Gi", never "8"
quota_memory_limits   = "16Gi"
quota_max_pods        = "20"
quota_max_services    = "10"
quota_max_pvcs        = "5"
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Un objet ResourceQuota est créé ; les pods ne sont pas affectés. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Attendu : `Used` montre le ou les pods en cours d'exécution — application plus sidecar proxy — bien en deçà de `Hard`.

#### Pour aller plus loin {#explore-further-6}

- Définissez `quota_memory_requests = "8"` : le plan échoue sur la validation de la variable avant que quoi que ce soit ne change.
- Réduisez le quota juste au-dessus de l'utilisation actuelle (par ex. `quota_cpu_requests` égal à la valeur utilisée) et effectuez une montée de version ou un `kubectl rollout restart "$WL" -n "$NS"`. Avec une stratégie RollingUpdate, le pod de surplus est refusé (`kubectl get events -n "$NS" | grep -i quota` affiche `exceeded quota`) ; c'est pourquoi le lab dimensionne le quota à environ deux fois l'état stable.

#### Points de vigilance {#watch-out-for-6}

- Le quota compte **chaque** pod de l'espace de noms, y compris les Jobs d'initialisation, le CronJob de sauvegarde et les services supplémentaires (Lab 11). Dimensionnez pour le pic, pas pour l'état stable.
- Un quota qui correspond exactement à l'ensemble en cours d'exécution bloque les mises à jour progressives (rolling updates).

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
```

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objective :** Maintenir l'application accessible pendant les perturbations volontaires telles que les mises niveau de nœuds Autopilot, et répartir les réplicas entre domaines de défaillance.

**Vous allez :** exécuter deux réplicas avec un PDB qui autorise exactement une éviction · ajouter des contraintes de répartition topologique (topology spread constraints) et les observer sur le spec du pod · apprendre quelles valeurs de PDB bloquent indéfiniment les drains de nœuds.
**Durée :** 20 min · **Coût :** un deuxième pod · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_pod_disruption_budget` | `false` | Oui | Crée un PodDisruptionBudget (PDB) Kubernetes qui limite le nombre de pods pouvant être indisponibles simultanément lors de perturbations volontaires telles que les mises à niveau de nœuds ou la maintenance du cluster. Empêche l'application de devenir totalement hors ligne lors d'opérations de rolling update. Désactivé par défaut car le max_instance_count par défaut est de 1, et un PDB avec un min_available égal au nombre de réplicas bloque définitivement les drains de nœuds. |
| `pdb_min_available` | `"1"` | Oui | Nombre ou pourcentage qui doit rester opérationnel. Un nombre doit être strictement inférieur à `max_instance_count` (vérification au moment du plan). |
| `enable_topology_spread` | `false` | Oui | Ajoute les contraintes de zone et de nœud `topologySpreadConstraints` au spec du pod. |
| `topology_spread_strict` | `false` | Oui | `true` = `DoNotSchedule` (les pods peuvent rester dans l'état Pending) ; `false` = `ScheduleAnyway`. |

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
min_instance_count           = 2      # Group 4: two replicas so one can be evicted
max_instance_count           = 5
enable_pod_disruption_budget = true
pdb_min_available            = "1"    # 1 of 2 must stay up -> 1 disruption allowed
enable_topology_spread       = true
topology_spread_strict       = false  # safe with few replicas/zones
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Le PDB est mis à jour, le modèle de pod reçoit les contraintes de répartition (un rollout) et le HPA effectue un scale à 2. Comptez environ 5 à 10 minutes. Sur un StatefulSet (si vous avez conservé le Lab 7), il est possible que vous rencontriez l'erreur "Missing Resource Identity" du fournisseur — relancez **Update**.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

#### Pour aller plus loin {#explore-further-7}

- Définissez `pdb_min_available = "50%"` avec `min_instance_count = 1` : `ALLOWED DISRUPTIONS` équivaut à `0` — 50 % d'un réplica arrondi à l'unité supérieure donne un, de sorte qu'un seul pod ne peut jamais être évincé volontairement.
- Définissez `pdb_min_available = "5"` avec `max_instance_count = 5` : le plan échoue — un PDB exigeant chaque réplica bloquerait définitivement les drains de nœuds.
- `topology_spread_strict = true` avec deux réplicas se planifie généralement sans problème sur Autopilot ; avec plus de réplicas que de zones, surveillez les événements `FailedScheduling`.

#### Points de vigilance {#watch-out-for-7}

- Un PDB dont le minimum est égal au nombre de réplicas bloque chaque drain et chaque mise à niveau GKE. Conservez une marge.
- `pdb_min_available = "1"` sur un réplica unique autorise zéro perturbation ; c'est pourquoi le module omet le PDB lorsque `max_instance_count` vaut 1.

#### Rétablir {#revert-7}

```hcl
min_instance_count     = 1
max_instance_count     = 1
pdb_min_available      = "1"
enable_topology_spread = false
```

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objective :** configurer les sondes de WordPress (qui pilotent également la sonde de santé du répartiteur de charge), obtenir
> un test de disponibilité (uptime check) qui vous alerte, et ajouter votre propre métrique d'alerte.

**Vous allez :** modifier la sonde de vivacité et la relire sur le pod et le Gateway · créer un
test de disponibilité et une alerte sur le processeur (CPU) · identifier les champs de sonde du formulaire qui n'ont aucun effet sur ce module.
**Durée :** 20–30 min · **Coût :** faible (Monitoring) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Sondes de vivacité **et** de disponibilité (readiness) (mêmes champs ; valeurs par défaut 15/5/30/3). Lorsque le Gateway est actif (Labs 19–21), il pilote également la sonde `HealthCheckPolicy` du répartiteur de charge. Lorsque App_GKE est déployé directement, il s'agit de la variable active. |
| `startup_probe_config` | voir `variables.tf` | Oui | Sonde de démarrage (startup probe) : `type` (`HTTP`/`TCP`), `path`, `initial_delay_seconds` (10), `timeout_seconds` (5), `period_seconds` (10), `failure_threshold` (3). |
| `uptime_check_config` | voir `variables.tf` | **Non** | Test de disponibilité Cloud Monitoring : `enabled`, `path`, `check_interval` (`"60s"`), `timeout` (`"10s"`). Créé uniquement lorsqu'il existe un hôte public stable (voir Attention). |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (valeur par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Kubernetes, qui détermine à quel moment le conteneur WordPress est prêt à recevoir du trafic après son démarrage. Kubernetes ne route pas les requêtes vers le pod tant que cette sonde n'a pas réussi. WordPress requiert un failure_threshold généreux pour laisser le temps d'établir la connexion à la base de données et d'effectuer la configuration initiale lors du premier démarrage. Exemple : &#123; enabled = true, type = "TCP", path = "/", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 15, failure_threshold = 20 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Kubernetes, qui vérifie périodiquement si le conteneur WordPress en cours d'exécution est sain. Si la sonde échoue failure_threshold fois consécutives, Kubernetes redémarre le conteneur. Le chemin '/wp-admin/install.php' confirme que WordPress est entièrement initialisé et qu'il sert des requêtes. Exemple : &#123; enabled = true, type = "HTTP", path = "/wp-admin/install.php", initial_delay_seconds = 300, timeout_seconds = 60, period_seconds = 60, failure_threshold = 3 }. |

**Deux de ces champs n'ont aucun effet sur WordPress.** `health_check_config` et `startup_probe_config`
figurent dans le formulaire, mais le socle récupère les sondes à partir des sections **`liveness_probe`**
et **`startup_probe`** propres au module. Modifiez ces deux derniers ; les modifications apportées aux deux autres s'affichent en vert sans rien changer.
`liveness_probe` pilote les sondes de vivacité **et** de disponibilité (readiness) du conteneur **ainsi que** la sonde de santé
du Gateway, de sorte qu'un seul paramètre corrige les trois.

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
startup_probe = {                       # the default, restated: TCP so a slow first boot is not killed
  enabled = true, type = "TCP", path = "/"
  initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 15, failure_threshold = 20
}
liveness_probe = {
  enabled = true, type = "HTTP", path = "/wp-admin/install.php"   # public, 200, does not query MySQL
  initial_delay_seconds = 30          # default 300; the startup probe already guards the boot
  timeout_seconds = 10, period_seconds = 30, failure_threshold = 3
}
uptime_check_config = {
  enabled        = true
  path           = "/wp-login.php"       # a real page; note the field name check_interval
  check_interval = "60s"
  timeout        = "10s"
}
alert_policies = [{
  name               = "lab-cpu-limit"
  metric_type        = "kubernetes.io/container/cpu/limit_utilization"   # a GAUGE metric
  comparison         = "COMPARISON_GT"
  threshold_value    = 0.85
  duration_seconds   = 300
  aggregation_period = "60s"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-8}

**Update**. Le modèle de pod est modifié (un rollout), la HealthCheckPolicy du Gateway est mise à jour, et
un test de disponibilité ainsi qu'une règle d'alerte sont créés. Comptez environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: path /wp-admin/install.php, initialDelaySeconds 30, periodSeconds 30
# startup:            tcpSocket port 80, periodSeconds 15, failureThreshold 20
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'
# requestPath /wp-admin/install.php

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /wp-login.php   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** indique que le test réussit depuis plusieurs régions.

**Pourquoi ce délai plus court est important.** Avec la valeur par défaut `initial_delay_seconds = 300`, un pod qui
redémarre — suite à un plantage, un déplacement de nœud ou la rotation du mot de passe de la base de données au Lab 16 — reste exclu
du Service pendant cinq minutes, même lorsque WordPress est prêt en quelques secondes. Le test effectué par le module l'a clairement démontré : un conteneur redémarré était de nouveau opérationnel en une minute environ, mais n'a signalé l'état `Ready` qu'après le délai de 300 secondes. La sonde de démarrage protégeant déjà un premier démarrage lent, le délai de vivacité peut être court.

#### Pour aller plus loin {#explore-further-8}

- Rompez volontairement la sonde de vivacité (`path = "/nope"`) : WordPress renvoie une erreur 404, le kubelet redémarre
  le conteneur toutes les `failure_threshold × period_seconds`, et le Gateway signale que le backend
  est non sain. Rétablissez-la immédiatement.
- Pointez la sonde vers `/` et lisez le résultat au niveau du pod : avant l'exécution du programme d'installation, il s'agit d'une redirection 302 (acceptable pour le kubelet, mais fatale pour la sonde de santé du Gateway, qui exige un code 200 littéral).

#### Points de vigilance {#watch-out-for-8}

- **La page d'erreur de base de données de WordPress renvoie un code 200.** Un test de disponibilité réussit alors même que WordPress affiche le message *Error establishing a database connection*. La sonde de vivacité sur `/wp-admin/install.php` ne
  s'en aperçoit pas non plus : cette page demande le mot de passe d'installation et n'effectue aucune requête vers MySQL. Vérifiez plutôt le titre de
  votre site.
- Un test de disponibilité n'est créé que lorsque l'endpoint dispose d'un hôte public stable, ce que fournit le Gateway du socle de base.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées
  sans générer d'erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.

#### Rétablir {#revert-8}

```hcl
liveness_probe = {
  enabled = true, type = "HTTP", path = "/wp-admin/install.php"
  initial_delay_seconds = 300, timeout_seconds = 60, period_seconds = 60, failure_threshold = 3
}
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

Ou conservez ce délai plus court : c'est le meilleur paramètre.

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs de configuration ponctuels dans un ordre contrôlé, un CronJob planifié et un service auxiliaire (sibling) que l'application atteint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'initialisation à côté de ceux du module · ajouter un CronJob et l'exécuter à la demande · ajouter un service auxiliaire `nginx` et l'appeler depuis le conteneur de l'application.
**Temps :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'il fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Kubernetes Jobs `<SERVICE>-<name>`. Champs : `name`, `image`, `command`, `args`, `script_path`, `env_vars`, `secret_env_vars`, `cpu_limit`, `memory_limit`, `timeout_seconds`, `max_retries`, `task_count`, `mount_nfs`, `mount_gcs_volumes`, `depends_on_jobs`, `execute_on_apply`, `needs_db` (par défaut true), `needs_secrets` (par défaut true). **Une liste que vous fournissez remplace la valeur par défaut.** |
| `cron_jobs` | `[]` | Oui | CronJobs `<SERVICE>-<name>` : `schedule` (UTC), `image`, `command`, `args`, ressources, `concurrency_policy` (`Forbid`), limites d'historique, `suspend`, `mount_nfs`, `mount_gcs_volumes`, `script_path`. |
| `additional_services` | `[]` | **Non** | Deployments + Services `<SERVICE>-<name>` supplémentaires dans l'espace de noms. L'application obtient `<NAME>_URL = http://<SERVICE>-<name>:<port>` (ou `output_env_var_name`). Les champs incluent `image`, `port`, `env_vars`, `secret_env_vars`, les ressources, le dimensionnement, `persistent_volume`, les sondes. La suppression d'une entrée dotée d'un persistent_volume supprime ce disque ainsi que ses données. |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
initialization_jobs = [
  {
    name             = "lab-base"
    image            = "curlimages/curl:8.11.1"
    command          = ["sh", "-c"]
    args             = ["echo base start; sleep 45; echo base done"]
    execute_on_apply = true           # Terraform WAITS for it -> dependents start after it COMPLETES
    needs_db         = false          # no Cloud SQL proxy / DB env needed
    needs_secrets    = false
  },
  {
    name            = "lab-dependent"
    image           = "curlimages/curl:8.11.1"
    command         = ["sh", "-c"]
    args            = ["echo dependent start"]
    depends_on_jobs = ["lab-base"]
    needs_db        = false
    needs_secrets   = false
  }
]
cron_jobs = [{
  name     = "lab-cron"
  schedule = "0 3 * * *"              # daily 03:00 UTC
  image    = "curlimages/curl:8.11.1"
  command  = ["sh", "-c"]
  args     = ["echo gke cron ran"]
}]
additional_services = [{
  name  = "nginx"                     # -> Service <SERVICE>-nginx, env NGINX_URL
  image = "nginx:alpine"
  port  = 80
}]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

**Mise à jour**. De nouveaux jobs, un CronJob, un Deployment + Service pour `nginx`, ainsi qu'un déploiement progressif (rollout) de l'application (qui gagne `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. Environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
kubectl get jobs -n "$NS" -o custom-columns=NAME:.metadata.name,START:.status.startTime,DONE:.status.completionTime
# <SERVICE>-lab-dependent START is after <SERVICE>-lab-base DONE
kubectl logs -n "$NS" job/"$SERVICE"-lab-base --all-containers

kubectl get cronjob "$SERVICE-lab-cron" -n "$NS"                         # SCHEDULE 0 3 * * *
kubectl create job lab-cron-manual --from=cronjob/"$SERVICE"-lab-cron -n "$NS"
kubectl wait --for=condition=complete job/lab-cron-manual -n "$NS" --timeout=180s
kubectl logs -n "$NS" job/lab-cron-manual                                # gke cron ran

kubectl get deploy,svc -n "$NS" | grep nginx                             # <SERVICE>-nginx
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $NGINX_URL'         # http://<SERVICE>-nginx:80
kubectl exec -n "$NS" "$WL" -c "$APP" -- php -r \
  'echo substr(file_get_contents(getenv("NGINX_URL")), 0, 60), PHP_EOL;'
# <!DOCTYPE html> ... Welcome to nginx!
```

#### Pour aller plus loin {#explore-further-9}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son `args` pour que le Job soit recréé). Les deux jobs démarrent désormais dans la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` fait en sorte que Terraform attende leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle entraîne l'échec du plan en nommant les jobs non positionnés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- Le propre `db-init` du module s'exécute toujours ; votre liste y est ajoutée. L'un de vos jobs nommé `db-init` **remplace** celui-ci, utilisez donc d'autres noms.
- **Un cron job pour WP-Cron.** WordPress exécute les articles planifiés et les jobs de plugins lors des affichages de page ; sur un site peu fréquenté, ils s'exécutent en retard. Un CronJob avec `curlimages/curl` et `args = ["-fsS", "http://<SERVICE>.<NS>.svc.cluster.local/wp-cron.php?doing_wp_cron"]` toutes les 15 minutes lui donne une horloge.
- Les jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply sans modification laisse les jobs terminés tranquilles.
- Les pods auxiliaires (sibling) comptent dans le ResourceQuota (Lab 8) et sont facturés comme n'importe quel pod.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Revenir en arrière {#revert-9}

```hcl
initialization_jobs = []             # the module's own db-init stays
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** Activer Binary Authorization pour cette application, observer ce qu'il fait et ne fait pas, et comprendre comment sont configurés le pipeline Cloud Build déclenché par GitHub et le pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre du cluster ainsi que la politique du projet · constater que la politique par défaut ne bloque rien · parcourir les paramètres CI/CD et Cloud Deploy.
**Temps :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous possédez un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un jeton d'accès personnel GitHub (Personal Access Token, `repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'il fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Crée une connexion GitHub Cloud Build et un déclencheur (trigger) qui compile et déploie lors d'un push. Nécessite `github_repository_url` (vérification au moment du plan). |
| `github_repository_url` | `""` | Oui | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Oui | PAT utilisé pour créer la connexion lors du premier apply ; stocké dans Secret Manager (`secret-<SERVICE>-github-token`) et réutilisé. |
| `github_app_installation_id` | `""` | Oui | Installation de l'application GitHub Cloud Build (préférée pour les organisations). |
| `cicd_trigger_config` | voir `variables.tf` | Oui | `branch_pattern`, `included_files`, `ignored_files`, `trigger_name`, `description`, `substitutions`. |
| `enable_cloud_deploy` | `false` | **Non** | Remplace les déploiements directs par un pipeline Cloud Deploy. Nécessite `enable_cicd_trigger` (vérification au moment du plan). |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Étapes (stages) : `name`, `target_name`, `namespace` (par défaut `<SERVICE>-<stage>`), `cluster`, `project_id`, `region`, `require_approval`, `auto_promote`. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) laisse s'exécuter toutes les images. Les images ne sont refusées que lorsque le cluster les vérifie et que la politique du projet exige des attestations. Les deux sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_binary_authorization = true
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour** (le formulaire avertit : non modifiable en toute sécurité). Attendez-vous à ce que l'attestateur, la note et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations **et** que le cluster vérifie les images. Les deux sont configurés dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), et s'appliquent ensuite à chaque pod du cluster.

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un jeton, vous configureriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, poussez un commit, et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) et un espace de noms par étape ; les promotions vers `prod` attendent une approbation.

#### Pour aller plus loin {#explore-further-10}

- Une politique qui exige des attestations (`REQUIRE_ATTESTATION`, définie dans `Services_GCP`) refuse toute image qui n'a pas été signée par chaque attestateur de la politique, y compris les retours arrière (rollbacks). `Services_GCP` possède son propre attestateur, l'image de cette application est donc refusée tant que celui-ci ne l'a pas signée également. Ne testez ceci que dans un projet jetable, et consultez `kubectl get events -n "$NS"` pour les refus liés à `image policy webhook`.

#### Points de vigilance {#watch-out-for-10}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte toutes les charges de travail de tous les espaces de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur CI/CD (trigger) est refusé au moment du plan — les releases proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms dédiés par étape.

#### Revenir en arrière {#revert-10}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Monter le partage NFS mutualisé où l'application écrit, prouver que les fichiers survivre au remplacement d'un pod et comprendre que la VM NFS fournit également Redis.

**Vous allez :** déplacer le point de montage vers un nouveau chemin et nom de volume · écrire, redémarrer, lire · comparer `NFS_SERVER_IP` avec `REDIS_HOST` · définir le délai limite du job.
**Durée :** 20 min · **Coût :** nul (serveur NFS mutualisé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `true` | **Non** | Monte le partage NFS de Services_GCP (sous-arbre propre à l'application `/share/<SERVICE>`) dans le pod et les jobs qui le demandent. Rend également l'hôte Redis par défaut disponible. |
| `nfs_mount_path` | `"/var/www/html/wp-content"` | **Non** | Chemin de montage dans le conteneur. Ne doit pas être égal à `stateful_pvc_mount_path` (vérification au moment du plan). |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom de volume Kubernetes pour le montage. |
| `nfs_instance_name` | `""` | **Non** | Utilise une VM NFS spécifique au lieu d'en découvrir une. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour une VM NFS intégrée (inline) (déploiements autonomes uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est détecté ou créé par la plateforme. |

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_nfs                  = true
nfs_mount_path              = "/srv/shared"        # where this app should write shared files
nfs_volume_name             = "lab-nfs-vol"
job_active_deadline_seconds = 1800
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour**. Le modèle de pod change et le pod est recréé (stratégie Recreate). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker

# NFS also carries Redis
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'   # equal
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

#### Explorer plus en détail {#explore-further-11}

- Définir `enable_nfs = false` alors que `enable_redis = true` et aucun `redis_host` : le plan échoue, car l'hôte Redis par défaut **est** le serveur NFS. Des valeurs `NFS_SERVER_IP` et `REDIS_HOST` égales signifient que le NFS joue un rôle critique, même si le partage est vide.
- Avec `enable_nfs = false` (et Redis désactivé ou pointant ailleurs), la stratégie déduite devient `RollingUpdate` — vérifiez `.spec.strategy.type`.

#### Pièges à éviter {#watch-out-for-11}

- Montez le partage là où l'application **écrit réellement**. Un montage au mauvais chemin donne un partage sain et vide tandis que les données restent sur le disque éphemère du pod — seule une séquence écriture-redémarrage-lecture le prouve.
- Les stockages basés sur le verrouillage (SQLite, LevelDB, bbolt, LMDB) se comportent mal sur NFS ; utilisez un disque par pod (Lab 7) pour ceux-ci.

#### Revenir en arrière {#revert-11}

```hcl
nfs_mount_path              = "/var/www/html/wp-content"
nfs_volume_name             = "nfs-data-volume"
job_active_deadline_seconds = 3600
```

Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lorsque le déploiement est supprimé.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** Provisionner un bucket pour l'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur d'application non root et le chiffrer avec une clé gérée par le client.

**Vous allez :** créer un bucket `assets` avec versionnement · le monter à `/srv/gcs` avec les options de montage des droits d'propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer le CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage de bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Interrupteur principal pour les buckets dans `storage_buckets`. |
| `storage_buckets` | voir `variables.tf` | **Non** | Buckets nommés `gcs-<SERVICE>-<name_suffix>` : `location`, `storage_class`, `force_destroy` (par défaut **true**), `versioning_enabled`, `lifecycle_rules`, `public_access_prevention`, `uniform_bucket_level_access`, `cors`. **La suppression d'une entrée détruit ce bucket et ses objets.** |
| `gcs_volumes` | `[]` | **Non** | Montages GCS Fuse : `name`, `bucket_name` (vide = l'entrée `storage_buckets` dont le `name_suffix` est égal à `name`), `mount_path`, `readonly`, `mount_options` (par défaut `implicit-dirs`, `stat-cache-ttl=60s`, `type-cache-ttl=60s`). |
| `manage_storage_kms_iam` | `false` | **Non** | Crée (ou réutilise) un trousseau de clés KMS et `storage-key`, accorde l'accès à l'agent de service GCS et définit le CMEK comme clé par défaut des buckets. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Crée une clé Artifact Registry ; elle n'est appliquée qu'à un registre que ce module crée lui-même, ce qu'il ne fait pas sur un socle Services_GCP. |
| `max_images_to_retain` | `7` | Oui | Protection de la rétention des images — uniquement pour un registre créé par le module ; aucun effet sur le registre partagé Services_GCP. |
| `delete_untagged_images` | `true` | Oui | Même portée que ci-dessus. |
| `image_retention_days` | `30` | Oui | Même portée que ci-dessus. |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
create_cloud_storage = true
storage_buckets = [{
  name_suffix        = "assets"        # -> gs://gcs-<SERVICE>-assets
  versioning_enabled = true
}]
gcs_volumes = [{
  name       = "assets"                # matches name_suffix, so bucket_name is derived
  mount_path = "/srv/gcs"
  readonly   = false
  # mount_options REPLACES the defaults, so restate them; uid/gid make the mount
  # writable by Apache, which serves WordPress as www-data (uid 33)
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=33", "gid=33", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne sont pas modifiables sans risque). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le conteneur secondaire (sidecar) Fuse. Environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

L'écriture doit atteindre le **bucket**, et pas seulement réussir dans le conteneur — la dernière commande le prouve.

#### Explorer plus en détail {#explore-further-12}

- Supprimez les options `uid`/`gid`/mode et réécrivez. Sur un déploiement, le montage appartient alors à root et le processus uid-999 obtient généralement `Permission denied` — le pilote GKE Fuse ne définit pas par défaut un propriétaire accessible en écriture pour les utilisateurs non root. (Sur un StatefulSet avec `stateful_fs_group` défini, le fsGroup le rend accessible en écriture pour le groupe à la place — c'est ainsi que cela fonctionnait lors des tests.)
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache stat (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Pièges à éviter {#watch-out-for-12}

- `storage_buckets` n'est **pas** modifiable sans risque et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **avec son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé possède sa propre politique.
- Un chemin de montage GCS ne doit pas être égal au chemin de montage du PVC (vérification au moment du plan).

#### Revenir en arrière {#revert-12}

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé reste (inutilisée) dans le projet.

---

**WordPress n'utilise pas le montage supplémentaire de lui-même.** Les médias vont vers `wp-content/uploads` sur le
partage NFS. Pour conserver les téléversements dans Cloud Storage, vous installeriez un plugin de déchargement qui communique avec
l'API du bucket ; un montage GCS FUSE est un mauvais choix pour `uploads`, que WordPress écrit et redimensionne
sur place. Utilisez le montage pour les fichiers que vous copiez vous-même (exportations, actifs statiques).

---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** pointer l'application vers un serveur Redis et comprendre exactement quelles variables le module injecte, avec et sans mot de passe.

**Vous allez :** modifier le port Redis · définir `redis_auth` et voir `REDIS_URL` disparaître et `REDIS_AUTH` apparaître sous forme de secret.
**Durée :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun (WordPress n'utilise Redis qu'à travers un plugin de cache d'objets que vous installez ; voir ci-dessous).

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_redis` | `true` | Yes | Active Redis comme backend de cache d'objets WordPress. Lorsque cette option est définie sur true, configurez redis_host et redis_port pour pointer vers votre instance Redis. Fortement recommandé pour les déploiements WordPress en production afin de réduire la charge sur la base de données et d'améliorer les temps de chargement des pages via la mise en cache persistante des objets. |
| `redis_host` | `""` | Yes | Nom d'hôte ou adresse IP du serveur Redis utilisé par WordPress pour la mise en cache des objets. Requis lorsque enable_redis est à true. Laissez vide pour utiliser la configuration Redis par défaut. Remplacez par un hôte Redis externe tel qu'une instance Memorystore (par ex. '10.0.0.5', 'redis.example.internal'). |
| `redis_port` | `"6379"` | Yes | Port TCP sur lequel le serveur Redis est à l'écoute. Doit correspondre au port configuré sur l'instance Redis. WordPress l'utilise pour se connecter aux opérations de cache d'objets (par ex. '6379'). |
| `redis_auth` | `""` | Yes | Mot de passe d'authentification du serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements en production utilisant Memorystore avec AUTH activé, définissez cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux (logs), mais une copie peut être stockée dans l'état Terraform, restreignez donc l'accès à cet état. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que variable d'environnement classique et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_redis = true
redis_port   = "6380"                      # visible change in the pod env
redis_auth   = "lab-redis-password"        # switches REDIS_URL -> REDIS_AUTH secret
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Update**. Le Secret explicite (explicit-secrets) est mis à jour et le pod subit un redémarrage progressif (roll). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6380
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL)
```

Comparez avec la référence, où `REDIS_URL` était présent (l'adresse du serveur NFS avec le numéro de base de données de ce site ; un secret lorsque le Redis du tenant possède un mot de passe) et `REDIS_AUTH` absent.

#### Pour aller plus loin {#explore-further-13}

- Définissez `enable_redis = false` : toutes les variables `REDIS_*` disparaissent. C'est le réglage approprié pour les applications qui n'utilisent pas Redis.
- Pointez `redis_host` vers l'adresse IP privée d'une instance Memorystore (`gcloud redis instances list --region="$REGION"`) pour utiliser un Redis managé.

#### Points de vigilance {#watch-out-for-13}

- Une application qui lit `REDIS_URL` doit le construire elle-même une fois que `redis_auth` est défini, car le module cesse de composer une URL afin de n'y intégrer aucun mot de passe.
- Pointer `redis_host` vers une adresse inexistante se déploie sans erreur et ne provoque d'échec qu'au sein de l'application. Si la segmentation réseau (Lab 6) est active, la NetworkPolicy autorise le trafic sortant (egress) vers l'hôte Redis configuré.

#### Rétablir {#revert-13}

```hcl
redis_port = "6379"
redis_auth = ""
```

---

**Ce que WordPress fait avec Redis.** L'image inclut l'extension PHP pour Redis, et le script
de démarrage définit `WP_REDIS_HOST` et `WP_REDIS_PORT` dans `wp-config.php` à partir de `WP_REDIS_HOST` (que
le module définit sur l'adresse du serveur NFS) et `redis_port`. Cela ne met rien en cache pour autant : installez
et activez un plugin de cache d'objets (par exemple **Redis Object Cache**, puis **Settings → Redis →
Enable Object Cache**), qui lit ces constantes. Vérifiez ce qui a été transmis à WordPress avec
`kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $WP_REDIS_HOST $WP_REDIS_PORT'`. L'étape du
plugin n'a pas été exécutée lors du test du module.
Le même fichier attribue à ce site sa propre base de données Redis et son propre préfixe de clés, limite le vidage (flush) du plugin aux clés de ce site et
transmet le mot de passe Redis lorsqu'il y en a un.

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** identifier l'instance MySQL de WordPress, l'exposer sous des noms de variables d'environnement supplémentaires et faire pivoter
> son mot de passe automatiquement — tout en observant précisément ce qui se passe sur le site en cours d'exécution lors de cette opération.

**Vous allez :** confirmer quelles variables nomment réellement la base de données · ajouter des alias de variables d'environnement · activer
la rotation automatique, exécuter une rotation et observer le site pendant le remplacement du pod.
**Durée :** 30–40 min · **Coût :** faible (un job de rotation et un petit service de répartition) ·
**Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `database_type` | `"MYSQL_8_0"` | **No** | Moteur de base de données Cloud SQL à provisionner. WordPress prend en charge MySQL. Utilisez 'MYSQL' ou 'MYSQL_8_0' pour des déploiements à version figée, ou 'NONE' pour ignorer le provisionnement de la base de données. |
| `application_database_name` | `"wp"` | Yes | **Inert** : la base de données est toujours nommée d'après `SERVICE`. |
| `application_database_user` | `"wp"` | Yes | **Inert** : l'utilisateur est toujours nommé d'après `SERVICE`. |
| `database_password_length` | `32` | **No** | Longueur du mot de passe généré (16–64). **Le modifier sur un déploiement en cours d'exécution rompt l'authentification à la base de données** jusqu'à ce que le job `db-create` soit relancé. |
| `enable_postgres_extensions` | `false` | Yes | Active l'installation des extensions PostgreSQL listées dans postgres_extensions après le provisionnement de la base de données. S'applique uniquement lorsque database_type est une variante PostgreSQL (par ex. 'POSTGRES', 'POSTGRES_15'). |
| `postgres_extensions` | `[]` | Yes | Liste des extensions PostgreSQL à installer dans la base de données de l'application. Utilisé uniquement lorsque enable_postgres_extensions est à true et que database_type est une variante PostgreSQL (par ex. ['postgis', 'uuid-ossp', 'pg_trgm']). |
| `enable_mysql_plugins` | `false` | Yes | Active l'installation des plugins MySQL listés dans mysql_plugins après le provisionnement de la base de données. S'applique uniquement lorsque database_type est une variante MySQL (par ex. 'MYSQL', 'MYSQL_8_0'). |
| `mysql_plugins` | `[]` | Yes | Liste des plugins MySQL à installer dans la base de données de l'application. Utilisé uniquement lorsque enable_mysql_plugins est à true et que database_type est une variante MySQL (par ex. ['audit_log', 'validate_password']). |
| `enable_auto_password_rotation` | `false` | Yes | Déploie un Cloud Run Job de rotation `<SERVICE>-pw-rotator`, un service de répartition (dispatcher) et un déclencheur Eventarc activé par le calendrier de rotation du secret (`secret_rotation_period`). |
| `rotation_propagation_delay_sec` | `90` | Yes | Nombre de secondes pendant lesquelles le service de rotation attend après l'ajout de la nouvelle version du secret avant de désactiver l'ancienne. |
| `db_host_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire transportant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire transportant le nom de la base de données. |
| `db_port_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire transportant le port de la base de données. |
| `db_user_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire transportant l'utilisateur de la base de données. |

**Trois de ces champs ne s'appliquent pas à WordPress.** `application_database_name` et
`application_database_user` (par défaut `wp`) ne nomment rien : la base de données et l'utilisateur sont toujours
nommés d'après le service, et `printenv DB_NAME` dans le pod indique le nom réel. Lors du test du module,
définir les deux sur `labgkewp` n'a créé aucune base de données ou utilisateur de ce type. La paire `postgres_extensions` est réservée
à PostgreSQL uniquement. `mysql_plugins` installe des plugins pour le serveur MySQL ; WordPress n'en a pas besoin, et cette option n'a pas été
testée.

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
db_host_env_var_name           = "WPLAB_DB_HOST"
db_name_env_var_name           = "WPLAB_DB_NAME"
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Update**. Ajoute les alias (provoquant un déploiement progressif), relance `db-init` (son environnement a changé ; l'opération est
idempotente) et crée le job de rotation, le service de répartition, le déclencheur Eventarc ainsi qu'un compte de service
dédié à la rotation. Comptez environ 8 à 15 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
# Aliases equal the standard variables (both point at the proxy sidecar)
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo "$DB_HOST=$WPLAB_DB_HOST $DB_NAME=$WPLAB_DB_NAME"'
# 127.0.0.1=127.0.0.1 <service>=<service>
# Rotation plumbing
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~${SERVICE}"
```

Contrairement à Cloud Run, où `DB_HOST` est un chemin de socket et où un alias véhicule l'adresse IP privée, sur GKE les deux
correspondent à `127.0.0.1` : l'application communique avec le sidecar Cloud SQL Auth Proxy présent dans son propre pod.

Exécutez maintenant une rotation de bout en bout et observez le site :

```bash
DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
  --filter="name~cloudsql.*-${SERVICE}$" --format="value(name)" --limit=1)
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3
gcloud run jobs execute "${SERVICE}-pw-rotator" --region="$REGION" --project="$PROJECT" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3     # a new ENABLED version, the old one DISABLED

# Watch the public site and the pod for a few minutes
for i in $(seq 12); do
  printf '%s  ' "$(date +%T)"
  curl -s -o /dev/null -w "%{http_code}  " "${URL}/"
  kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].status.containerStatuses[*].ready} restarts={.items[0].status.containerStatuses[*].restartCount}{"\n"}'
  sleep 30
done
```

**À quoi s'attendre.** Le job modifie le mot de passe dans MySQL et Secret Manager, attend que le Secret
Kubernetes contienne le nouveau, puis redémarre WordPress lui-même (`App restarted on the new password` dans son
journal). MySQL 8 et versions ultérieures acceptent également l'ancien mot de passe jusqu'à la fin du job, de sorte que l'ancien pod continue
de fonctionner jusqu'à son remplacement. Avec la stratégie `Recreate`, il y a alors une interruption : le nouveau pod indique
`Ready` uniquement après le délai initial de 300 secondes de la sonde de disponibilité (readiness) (raccourcissez-le au Lab 10). Le test du module
s'est déroulé avant que le job n'effectue ce redémarrage, cette séquence n'a donc pas été enregistrée sur WordPress.

Uniquement si le journal indique que le redémarrage ne s'est pas terminé, redémarrez la charge de travail vous-même :

```bash
kubectl rollout restart deploy/"$SERVICE" -n "$NS" && kubectl rollout status deploy/"$SERVICE" -n "$NS" --timeout=900s
curl -s "${URL}/" | grep -o "<title>[^<]*</title>"     # your site title
```

#### Pour aller plus loin {#explore-further-14}

- Comparez les empreintes (fingerprints) plutôt que les valeurs pour vérifier que le Secret Kubernetes suit Secret Manager :
  `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT" | sha256sum`
  par rapport à la clé `DB_PASSWORD` du Secret synchronisé (`kubectl get secret -n "$NS"`).
- La rotation s'exécute également selon le calendrier Eventarc, avec le même effet sur le site en cours d'exécution.

#### Points de vigilance {#watch-out-for-14}

- **Une rotation remplace le pod, le site est donc indisponible pendant quelques minutes** (stratégie `Recreate` et
  délai de la sonde de disponibilité (readiness)). Raccourcissez d'abord le délai (Lab 10) ou désactivez la rotation.
- **Ne modifiez pas `database_password_length` sur un déploiement en cours d'exécution.** Cela écrit un nouveau mot de passe dans
  Secret Manager alors que la base de données conserve l'ancien ; les connexions échouent jusqu'à ce que le job de configuration de la base de données
  soit relancé (Tâche 3). La rotation est la méthode préconisée pour modifier le mot de passe.
- **Ne modifiez pas `database_type`.** WordPress prend uniquement en charge MySQL.

#### Rétablir {#revert-14}

Remettez les deux champs `*_env_var_name` à leurs valeurs `""` et `enable_auto_password_rotation = false`, puis
lancez apply. Le job de rotation, le répartiteur, le déclencheur et le compte de service de rotation sont supprimés ; la base de données conserve le
mot de passe le plus récent, qui correspond à la dernière version du secret.

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** planifier des sauvegardes WordPress, en lancer une à la demande, voir exactement ce
> que contient une sauvegarde et savoir comment en restaurer une.

**Vous allez :** modifier le planning et la durée de rétention du CronJob de sauvegarde · lancer un export immédiat et ouvrir
l'archive · parcourir (ou exécuter) une restauration.
**Temps :** 25 min · **Coût :** faible (stockage du bucket de sauvegarde) · **Prérequis / configuration externe :** une
restauration nécessite un fichier préalablement placé dans `gs://gcs-$SERVICE-backups/`. WordPress ne fournit aucun dump de validation,
de sorte que la restauration utilise une sauvegarde effectuée dans ce lab, et elle **s'effectue par-dessus la base de données en production**.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression Cron (UTC) du CronJob d'export `<SERVICE>-db-export`. |
| `backup_retention_days` | `7` | Oui | Nombre de jours pendant lesquels le job de sauvegarde conserve ses archives dans `gcs-<SERVICE>-backups` : une fois qu'une nouvelle sauvegarde est terminée, il supprime les plus anciennes et conserve les trois plus récentes. Ne constitue pas une règle de cycle de vie du bucket. |
| `enable_backup_import` | `false` | **Non** | Exécute le Job d'import `<SERVICE>-db-import`, restaurant `backup_file` **par-dessus la base de données en production**. Nécessite une base de données et `backup_file` (vérifications lors du plan). |
| `backup_source` | `"gcs"` | Oui | Laisser sur `gcs` : sur GKE, l'import lit uniquement le bucket de sauvegardes. `gdrive` est refusé lors du plan. |
| `backup_file` | `"backup.sql"` | Oui | Un simple **nom de fichier** dans le bucket de sauvegardes — le module construit lui-même l'URI `gs://`. |
| `backup_format` | `"sql"` | Oui | `sql`, `tar`, `gz`, `tgz`, `tar.gz`, `zip`, `auto`. |

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Update**. Modifie sur place le planning du CronJob et le paramètre de rétention du job de sauvegarde (environ 2
minutes) ; le pod WordPress n'est pas touché.

#### Étape 3 — Vérifier {#step-3--verify-15}

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now (it is written under backups/, so list recursively)
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
gcloud storage ls -r -l "gs://gcs-$SERVICE-backups/"

LATEST=$(gcloud storage ls -r "gs://gcs-$SERVICE-backups/backups/" | grep tar.gz | sort | tail -1)
gcloud storage cp "$LATEST" ./wp-backup.tar.gz
tar -tzf wp-backup.tar.gz | head -20
tar -xzOf wp-backup.tar.gz ./database.sql | grep -c "CREATE TABLE"      # 12 on a fresh site
```

Attendu : un `.tar.gz` contenant `database.sql` — un dump MySQL de chaque table `wp_*` — ainsi que le
contenu du partage NFS. Lors du test du module, le dump contenait les douze tables `wp_*` ainsi que la table
et la ligne créées par un script SQL personnalisé (Lab 18). Un site WordPress a besoin des deux parties ; une
sauvegarde de la seule base de données restaure des articles qui pointent vers des images manquantes.

**Restauration (optionnelle, déploiements de lab uniquement).** Appliquez une deuxième mise à jour avec le chemin de l'archive à l'intérieur
du bucket :

```hcl
enable_backup_import = true
backup_source        = "gcs"                              # Google Drive is not supported on GKE
backup_file          = "backups/<archive-name>.tar.gz"
backup_format        = "tar.gz"
```

Le job `…-db-import` charge `database.sql` dans la base de données WordPress et recopie les fichiers
sur le partage. La restauration elle-même n'a pas été exécutée lors du test du module. Définissez ensuite à nouveau `enable_backup_import = false` lors de la mise à jour suivante. Pour restaurer uniquement
la base de données, placez un simple fichier `.sql` et utilisez `backup_format = "sql"`.

#### Pour aller plus loin {#explore-further-15}

- Déplacer un site : exportez un `.sql` depuis un autre WordPress, téléchargez-le sur
  `gs://gcs-$SERVICE-backups/` et restaurez-le comme indiqué ci-dessus. WordPress continue de diffuser l'adresse de
  ce déploiement (Tâche 2, étape 3), mais les liens à l'intérieur des articles conservent l'ancienne adresse tant que vous ne les avez pas
  recherchés et remplacés.

#### Points de vigilance {#watch-out-for-15}

- Un import ne remplace jamais de lui-même les données d'un site en cours d'exécution : il s'arrête avec le message *"already has … tables, so the backup was not restored"*, et la mise à jour échoue. Restaurez dans un nouveau site. Pour remplacer intentionnellement les données, accordez l'autorisation unique mentionnée par l'erreur ; tout ce qui a été enregistré depuis la sauvegarde est alors perdu. Le même fichier n'est pas restauré deux fois : une note dans le bucket de sauvegardes l'empêche. Définissez `enable_backup_import = false` une fois la restauration effectuée.
- **Un import s'effectue par-dessus la base de données en production.** Effectuez d'abord un export et désactivez
  l'import une fois qu'il a eu lieu.
- `backup_file` est un chemin à l'intérieur du bucket de sauvegardes, et non un URI ; un fichier manquant fait échouer l'import.
- Le bucket de sauvegardes est supprimé avec le déploiement. Copiez les archives que vous souhaitez conserver avant la Tâche 6.
- Supprimez votre Job manuel ensuite : `kubectl delete job lab-export-now -n "$NS"`.

#### Rétablir {#revert-15}

```hcl
enable_backup_import  = false
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données WordPress dans le cadre d'un
> déploiement.

**Vous allez :** placer deux scripts MySQL interdépendants · les exécuter via le job du module · prouver
qu'ils ont été exécutés dans l'ordre, en tant qu'utilisateur de l'application, en constatant le changement sur le site.
**Temps :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** un bucket pour les scripts.
Ce lab utilise le propre bucket de sauvegardes du module, qui existe toujours.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute le Job `<SERVICE>-custom-sql-scripts`, en exécutant chaque fichier `.sql` situé sous le préfixe dans l'ordre lexicographique. Nécessite une base de données, un bucket et un chemin (vérifications lors du plan). |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket contenant les scripts ; le module accorde `roles/storage.objectViewer` sur celui-ci au compte de service de la charge de travail. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe à l'intérieur du bucket ; une valeur vide est refusée car elle n'exécuterait silencieusement rien. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécuter en tant qu'utilisateur DB root (pour `CREATE EXTENSION`, les rôles…) au lieu de l'utilisateur de l'application. |

#### Étape 1 — Configurer {#step-1--configure-16}

```bash
printf 'CREATE TABLE IF NOT EXISTS lab_order (id INT AUTO_INCREMENT PRIMARY KEY, note VARCHAR(100));\n' > 01-create.sql
printf "INSERT INTO lab_order (note) VALUES ('ran second');\nUPDATE wp_options SET option_value = 'My Lab Site (sql)' WHERE option_name = 'blogname';\n" > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://gcs-$SERVICE-backups/sql/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "gcs-<service>-backups"   # paste the real bucket name ($SERVICE expanded)
custom_sql_scripts_path     = "sql/"
custom_sql_scripts_use_root = false                     # run as WordPress's own database user
```

#### Étape 2 — Appliquer {#step-2--apply-16}

**Update**. Crée et exécute le Job SQL personnalisé, qui se connecte via son propre sidecar Cloud SQL Auth Proxy. Environ 2 à 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-16}

```bash
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                          # COMPLETIONS 1/1
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers | grep -E "Found|Executing|✓|✗|ERROR|shutdown"
curl -s "${URL}/" | grep -o "<title>[^<]*</title>"                             # My Lab Site (sql) …
```

Attendez-vous à voir `Found 2 SQL script(s)`, `Executing scripts as application user`, `01-create.sql` avant
`02-insert.sql`, chacun avec `✓ … executed successfully`, puis `Cloud SQL Proxy shutdown signal
sent`. Le titre de la page commence par **My Lab Site (sql)**.

Lors du test du module, ce job a d'abord **échoué après six minutes d'attente "Waiting for database"** : la connexion par défaut de MySQL 8.4 `caching_sha2_password` refuse une connexion TCP standard (la boucle locale du proxy)
à moins que le client ne demande la clé publique du serveur, ce que le client du job ne faisait pas. Cela a été corrigé dans
les scripts partagés ; grâce à cette correction, le même job s'est terminé en 40 secondes et le titre a changé. Si vous
voyez un jour `ERROR 2061 … Authentication requires secure connection`, c'en est la cause.

#### Pour aller plus loin {#explore-further-16}

- Ajoutez `03-user.sql` avec `CREATE USER IF NOT EXISTS 'labreader'@'%' IDENTIFIED BY '<pw>';` et exécutez-le
  avec `use_root = false`, puis `true`, pour voir quelles instructions nécessitent l'utilisateur root.

#### Points de vigilance {#watch-out-for-16}

- Chaque fichier `.sql` situé sous le préfixe est exécuté lors de chaque apply où le job s'exécute. Écrivez des scripts idempotents.
- Les scripts s'exécutent sur les tables en production de WordPress. Ne modifiez `wp_options` que pour des valeurs simples telles que
  `blogname` ; les options sérialisées doivent être modifiées dans WordPress.
- `use_root = true` exécute du SQL arbitraire avec des privilèges valables pour toute l'instance sur une instance **partagée**.

#### Rétablir {#revert-16}

Définissez `enable_custom_sql_scripts = false` et effacez le bucket et le chemin ; effectuez un apply. Supprimez les fichiers placés avec
`gcloud storage rm "gs://gcs-$SERVICE-backups/sql/**"` et renommez le site dans
**Settings → General**. La table `lab_order` reste dans la base de données.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** comprendre la passerelle (Gateway) que le socle exécute déjà, déplacer WordPress vers votre propre domaine et voir WordPress suivre son adresse.

**Vous allez :** inspecter la passerelle, le certificat et la sonde de santé ; passer éventuellement à votre propre domaine et observer l'émission d'un nouveau certificat ; confirmer que l'adresse du site WordPress suit.
**Durée :** 15 min pour l'inspection ; 40 min avec votre propre domaine (émission du certificat). **Coût :** aucun au-delà du socle. **Prérequis / configuration externe :** pour votre propre domaine, la capacité à créer un enregistrement DNS `A`.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Balises réseau appliquées aux nœuds et pods GKE. Utilisées pour cibler les règles de pare-feu VPC. La balise par défaut 'nfsserver' est requise pour la connectivité NFS lorsque enable_nfs est à true. Ajoutez des balises supplémentaires selon les besoins pour des règles de pare-feu personnalisées (par exemple, ['allow-ingress', 'nfsserver']). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster décide des balises de ses machines. |
| `enable_custom_domain` | `true` | **No** | Active la passerelle (`gke-l7-global-external-managed`) avec des écouteurs HTTP et HTTPS et un certificat Certificate Manager. Sans `application_domains`, l'hôte est le nom en tirets `<a-b-c-d>.nip.io` de l'IP de la passerelle. |
| `application_domains` | `[]` | **No** | Vos noms d'hôtes ; chacun nécessite un enregistrement DNS `A` pointant vers l'IP de la passerelle avant que le certificat ne puisse être émis. |
| `reserve_static_ip` | `true` | Yes | Réserve une IP statique : `<SERVICE>-lb-ip` (régionale) pour un LoadBalancer simple, `<SERVICE>-gateway-ip` (globale) pour la passerelle. |
| `static_ip_name` | `""` | **No** | Remplace le nom de la ressource IP. Le renommage libère l'ancienne adresse et en réserve une **nouvelle** — l'IP et l'hôte `nip.io` changent. |

**WordPress active la passerelle par défaut.** `enable_custom_domain` prend la valeur `true` par défaut sur ce module, de sorte que le socle dispose déjà d'une IP globale `$SERVICE-gateway-ip`, d'une passerelle `$PREFIX-gateway`, d'un HTTPRoute, d'un `HealthCheckPolicy`, d'un `GCPBackendPolicy` et d'un certificat géré pour l'hôte `<a-b-c-d>.nip.io`. Tant que la passerelle est active, le paramètre `LoadBalancer` est créé en tant que `ClusterIP`, de sorte que rien n'atteint les pods autour d'IAP (Lab 20) ou de Cloud Armor (Lab 21).

#### Étape 1 — Configurer {#step-1--configure-17}

Inspectez d'abord (Étape 3) sans rien modifier. Ensuite, si vous disposez d'un domaine, créez un enregistrement DNS `A` pour `blog.<your-domain>` pointant vers l'IP de la passerelle (`$GW_IP` ci-dessous) et faites un apply :

```hcl
application_domains = ["blog.<your-domain>"]
```

#### Étape 2 — Appliquer {#step-2--apply-17}

**Update**. Un nouveau certificat géré est demandé pour votre domaine et attaché à la passerelle ; les pods redémarrent car l'URL de service qui leur est fournie change. Le certificat reste `PROVISIONING` jusqu'à ce que le DNS se résolve vers l'IP de la passerelle, généralement en 10 à 60 minutes.

#### Étape 3 — Vérifier {#step-3--verify-17}

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
kubectl get svc "$SERVICE" -n "$NS"                         # ClusterIP, EXTERNAL-IP <none>

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE (a new one PROVISIONING after Step 2)

# The Gateway health check mirrors the liveness probe (Lab 10)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /wp-admin/install.php

# The address WordPress uses for every link
kubectl exec -n "$NS" "$WL" -c "$APP" -- printenv GKE_SERVICE_URL
curl -s "${URL}/" | grep -o 'href="https://[^/"]*' | sort | uniq -c | head -3
```

Attendu : `GKE_SERVICE_URL` est l'URL `nip.io` (ou votre domaine après l'étape 2), et les liens de la page utilisent le même hôte. WordPress récupère l'adresse de son site à partir de cette variable à chaque requête, de sorte que l'adresse suit le déploiement sans modifier **Settings → General**.

#### Pour aller plus loin {#explore-further-17}

- Votre propre domaine étant actif, demandez la page sur les deux hôtes : l'hôte `nip.io` répond toujours, mais les liens et redirections de WordPress pointent vers votre domaine.
- **Renommage d'IP statique (non compatible avec update-safe) :** `static_ip_name = "lab-gke-ip"` réattribue la passerelle — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat.

#### Points de vigilance {#watch-out-for-17}

- **Le contenu conserve les anciennes adresses.** Les images et les liens insérés dans les articles stockent l'URL complète au moment de leur création. Après le passage à votre propre domaine, effectuez une recherche-remplacement de l'ancien hôte dans le contenu (via un plugin WordPress ou WP-CLI `search-replace`) ; le thème et les menus suivent automatiquement.
- Le paramètre `enable_custom_domain = false` supprime la passerelle : le Service devient un `LoadBalancer` régional en HTTP simple et l'adresse de WordPress change pour `http://<ip>`. Ne le faites que si vous comprenez que chaque lien stocké change d'hôte et perd le HTTPS.
- Utilisez la forme **avec tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec points se résout également mais n'a pas de certificat.

#### Rétablir {#revert-17}

```hcl
application_domains = []
static_ip_name      = ""
```

Le certificat de votre domaine est supprimé et WordPress revient à l'adresse `nip.io`. Supprimez l'enregistrement DNS que vous avez créé.

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth ; activer IAP sur le backend de la passerelle ; voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée aboutir.
**Durée :** 30 min. **Coût :** faible. **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est dépréciée) ; la passerelle active (`enable_custom_domain = true` du Lab 19 ou `enable_cloud_armor = true` du Lab 21) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les vérifications lors du plan de l'étape 2 se déclenchent sans celle-ci.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Ajoute `iap` au `GCPBackendPolicy` et accorde `roles/iap.httpsResourceAccessor` au niveau du **projet** aux identités listées (ainsi qu'à l'identité qui déploie). |
| `iap_authorized_users` | `[]` | Yes | `user:…` ou `serviceAccount:…` (un e-mail simple se voit ajouter `user:`). |
| `iap_authorized_groups` | `[]` | Yes | `group:…`. Au moins un utilisateur ou groupe est requis (vérification au plan). |
| `iap_oauth_client_id` | `""` | Yes | ID client OAuth. Requis (vérification au plan). |
| `iap_oauth_client_secret` | `""` | Yes | Stocké sous forme de Secret Kubernetes `<SERVICE>-iap-oauth`. Requis (vérification au plan). |
| `iap_support_email` | `""` | Yes | Contact de support pour l'écran de consentement. Requis (vérification au plan). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services → OAuth consent screen** : configurez-le (type *Internal* si votre projet se trouve dans une organisation, sinon *External*), avec votre e-mail de support.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID**, type **Web application**. Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisée `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant par le nouvel ID client).
3. Copiez l'ID client et le secret.

#### Étape 2 — Configurer {#step-2--configure}

```hcl
enable_custom_domain    = true                       # Gateway with HTTPS (from Lab 19)
enable_cdn              = false                      # IAP and CDN are mutually exclusive
enable_iap              = true
iap_authorized_users    = ["user:<your-email>"]
iap_authorized_groups   = []
iap_oauth_client_id     = "<client-id>.apps.googleusercontent.com"
iap_oauth_client_secret = "<client-secret>"
iap_support_email       = "<your-email>"
```

Essayez d'abord **sans** l'ID client et le secret : le plan échoue avec le message *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* — ainsi que la vérification associée pour une identité autorisée. Renseignez-les ensuite et faites un **Update**. Comptez ~5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion, vous voyez le site WordPress. Un utilisateur ne figurant pas sur la liste voit une page d'accès refusé d'IAP.

#### Pour aller plus loin {#explore-further-18}

- IAP convient à un intranet ou à un WordPress de staging, pas à un blog public : chaque visiteur doit être une identité Google autorisée, et WordPress demande toujours aux éditeurs leur propre connexion derrière. Les pages, les flux et l'API REST se trouvent tous derrière IAP, de sorte que les services externes qui appellent le site (webhooks, pingbacks) cessent de fonctionner. Une application peut vérifier l'en-tête signé `X-Goog-Iap-Jwt-Assertion` ajouté par IAP ; WordPress ne le fait pas sans plugin.
- Essayez `enable_cdn = true` avec IAP activé : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."*

#### Points de vigilance {#watch-out-for-18}

- IAP protège uniquement le chemin de la **passerelle**. Lorsque la passerelle est active, un Service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de seconde adresse (voir *Explore further* du Lab 19) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, ce qui ouvre également d'autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'accès vide est refusée au moment du plan plutôt que de bloquer tout le monde.

#### Rétablir {#revert-18}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` vers `https://$HOST/` renvoie à nouveau 200. Supprimez le client OAuth dans la Console si vous n'en avez plus besoin.

---

---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le débit des clients, et voir précisément ce que fait `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor (ce qui active la Gateway avec un certificat `nip.io` même sans le lab 19) · trouver la stratégie associée au service de backend de la Gateway · observer le passage des sondes SQLi/XSS de 200 à 403 · activer le CDN hors bande.
**Durée :** 35 min (propagation des règles ~5–10 min) · **Coût :** une stratégie Cloud Armor (frais mensuels et par règle) et l'équilibreur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Crée la stratégie `<SERVICE>-waf-policy` (SQLi, XSS, LFI, RCE aux priorités 1000–1003 ; blocage basé sur le débit de 500 req/min par IP à 2000 ; autorisation par défaut) et l'associe via `GCPBackendPolicy`. Active la Gateway. Requiert `service_type = "LoadBalancer"` ou `enable_custom_domain` (vérification au moment du plan). |
| `admin_ip_ranges` | `[]` | Oui | CIDR autorisés à la priorité 100, en amont des règles du WAF. Également utilisés comme niveau d'accès administrateur VPC-SC (lab 22). |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours sa propre `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune stratégie n'est associée. |
| `enable_cdn` | `false` | Oui | Active uniquement le chemin de la Gateway. La `GCPBackendPolicy` n'a pas de champ CDN, le service de backend conserve donc `enableCDN: false` jusqu'à ce que vous activiez le CDN vous-même. Exclusif avec IAP. |

#### Étape 1 — Configurer {#step-1--configure-18}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-18}

**Mise à jour** (attention : `enable_cloud_armor` n'est pas update-safe). Si la Gateway n'était pas déjà active (lab 19 ramené en arrière), elle est créée maintenant avec un certificat `nip.io` et l'IP du LB régional est libérée. ~10 minutes, plus le temps de génération du certificat.

#### Étape 3 — Vérifier {#step-3--verify-19}

```bash
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules.priority,rules.action,rules.description)"
# 100 allow (admin), 1000-1003 deny(403), 2000 rate_based_ban, 2147483647 allow

BS=$(gcloud compute backend-services list --project="$PROJECT" --global \
  --filter="securityPolicy~$SERVICE-waf-policy" --format="value(name)")
echo "Backend service: $BS"
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="yaml(securityPolicy,enableCDN)"
# securityPolicy: .../<SERVICE>-waf-policy   enableCDN: false

export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

Activez le CDN vous-même (le module ne peut pas le faire), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Pour aller plus loin {#explore-further-19}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/"; done | sort | uniq -c`) — dès que la règle basée sur le débit se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) comme `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles du WAF.

#### Points de vigilance {#watch-out-for-19}

- Les règles mettent **5 à 10 minutes** à se propager ; un code 200 immédiat sur une sonde d'attaque ne signifie pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de stratégie — seule la propre stratégie du module est toujours associée.
- Armor protège uniquement la Gateway. Une IP L4 externe restante sur le Service (lab 19 *Explore further*) n'est pas protégée.
- Un paramètre CDN ajouté hors bande est géré par le contrôleur Gateway de GKE, qui peut le réinitialiser lors d'une réconciliation — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-19}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La stratégie est dissociée et supprimée. La Gateway reste en place, car `enable_custom_domain` (lab 19) la maintient sur ce module. WordPress utilise déjà l'hôte de la Gateway, l'adresse du site ne change donc pas.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet, et comprendre comment le module construit — ou refuse honnêtement de construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé ou non.
**Durée :** 15 min · **Coût :** augmentation du volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, l'auteur du déploiement a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. La journalisation d'audit ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-20}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Crée un périmètre classique avec des niveaux d'accès pour le VPC, les IP admin, IAP et la CI/CD. Ignore l'action avec un avertissement (et signale `vpc_sc_enabled = false`) lorsqu'aucune organisation n'est trouvée, que `admin_ip_ranges` est vide ou que l'auteur du déploiement n'a pas les permissions. |
| `vpc_cidr_ranges` | `[]` | Oui | CIDR VPC pour le niveau d'accès réseau ; vide = découvert (valeur de repli `10.0.0.0/8`). |
| `vpc_sc_dry_run` | `true` | Oui | Journalise les violations sans bloquer. Conservez `true` tant que les journaux ne sont pas propres. |
| `organization_id` | `""` | Oui | Nécessaire pour les projets imbriqués dans un dossier ; découvert automatiquement sinon. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge dans le projet. Capture les événements DATA_READ, DATA_WRITE et ADMIN_READ en plus de l'événement par défaut ADMIN_WRITE. Recommandé pour les environnements sensibles soumis à la conformité. Augmente le volume des journaux et les coûts de stockage Cloud Logging associés. |

#### Étape 1 — Configurer {#step-1--configure-19}

```hcl
enable_audit_logging = true
# Only in a bring-your-own project inside an organisation:
# enable_vpc_sc    = true
# vpc_sc_dry_run   = true
# admin_ip_ranges  = ["<your-ip>/32"]     # Group 21 field; required for VPC-SC
# organization_id  = "<your-org-id>"      # if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-19}

**Mise à jour** (avertissement sur `enable_audit_logging`). ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-20}

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

curl -s "$URL/" >/dev/null     # generate a secret read on the next pod start, or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'application contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme indiquent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et violations en mode simulation sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-20}

- Dans **IAM et administration → Journaux d'audit**, consultez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violations avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-20}

- Les configurations d'audit sont **globales au projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux de simulation peut immédiatement bloquer le téléchargement d'images, le proxy Cloud SQL et les lectures dans Secret Manager.

#### Rétablir {#revert-20}

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

## Task 3 — Opérer et maintenir en condition opérationnelle (Jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — contrôleur, pods, autoscaler, budget de perturbation et volumes :

   ```bash
   kubectl get deploy,sts,pods,hpa,pdb,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory per container
   ```

2. **Mettre à l'échelle** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** (Mettre à jour) sur la page des détails du déploiement. Le module gère la spécification de la charge de travail et le HPA ; la mise à l'échelle relève donc d'une modification de configuration et non d'un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou par le apply suivant). Le HPA ne réduit jamais la taille en dessous d'1 réplica ; `min_instance_count = 0` ne parque donc pas l'application. Pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (tâche 6).

3. **Mettre à jour la version de l'application** en modifiant `application_version` via **Update** (Mettre à jour) sur la page des détails du déploiement ; une nouvelle image est construite et les pods sont remplacés (Recreate tant que NFS est monté, prévoyez donc une courte interruption).

4. **Redémarrer les pods** pour prendre en compte des secrets pivotés ou une image re-publiée :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # init jobs, db-export, your cron jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Relancer un job de configuration de la base de données** (par exemple après un changement de mot de passe manuel) en le recréant à partir de sa définition :

   ```bash
   kubectl get job "$SERVICE-db-create" -n "$NS" -o json \
     | python3 -c "import json,sys; j=json.load(sys.stdin); m=j['metadata']; [m.pop(k,None) for k in ('uid','resourceVersion','creationTimestamp','managedFields','ownerReferences')]; m['name']+='-rerun'; s=j['spec']; s.pop('selector',None); s['template']['metadata'].get('labels',{}).pop('controller-uid',None); s['template']['metadata'].get('labels',{}).pop('batch.kubernetes.io/controller-uid',None); j.pop('status',None); print(json.dumps(j))" \
     | kubectl apply -f -
   kubectl logs -n "$NS" job/"$SERVICE"-db-create-rerun --all-containers | tail -5
   kubectl delete job "$SERVICE-db-create-rerun" -n "$NS"
   ```

7. **Inspecter la base de données** — l'instance partagée utilise une adresse IP privée, vérifiez-la donc depuis la propre vue de l'application plutôt qu'en vous connectant depuis votre station de travail :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- php -r \
     '$m = new mysqli(getenv("DB_HOST"), getenv("DB_USER"), getenv("DB_PASSWORD"), getenv("DB_NAME")); echo $m->query("select count(*) from wp_posts")->fetch_row()[0], " posts", PHP_EOL;'
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Task 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Apache access/error log
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="gkeapp"` pour l'application seule, ou `severity>=ERROR` pour les échecs.

2. **Surveillance** — avec `support_users` configuré (Lab 2), ouvrez **Monitoring → Dashboards → App_GKE Application - GKE Dashboard**, et consultez **Alerting → Policies** (utilisation du processeur et de la mémoire, ainsi que votre alerte du Lab 10) et **Uptime checks** (tests de disponibilité, Lab 10). La page **Kubernetes Engine → Workloads** indique le processeur, la mémoire et le nombre de redémarrages par pod.

3. **Vue de l'équilibreur de charge** — une fois la passerelle (Gateway) active (Labs 19–21), **Network services → Load balancing** affiche le taux de requêtes, la latence et l'intégrité des backends, et les décisions de Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Task 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les modes de défaillance observés lors des tests de ce module groupe par groupe sur un projet en direct.

- **Le apply a réussi mais il n'y a pas de charge de travail (pas d'espace de noms, pas de pods).** Le module découvre le cluster et lit son statut en empruntant l'identité de `resource_creator_identity`. Si cet emprunt d'identité est refusé, la lecture du statut échoue. Les versions précédentes considéraient cela comme « pas de cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan (fail the plan)** avec le message *"Cluster '…' was discovered … but its status could not be read"* et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'attribution de l'emprunt d'identité ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` indique une **interruption par sonde (probe kill)**, et non un dépassement de mémoire (out-of-memory, qui signale `OOMKilled`). Vérifiez que le chemin de la sonde renvoie littéralement un code 200 au niveau du pod (tâche 2, étape 3).
- **WordPress affiche *Error establishing a database connection* (souvent avec une réponse HTTP 200) :** après une rotation de mot de passe dont le redémarrage ne s'est pas terminé, redémarrez la charge de travail (Lab 16). Sinon, vérifiez que le sidecar `cloud-sql-proxy` s'exécute (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que les jobs `db-create`/`db-init` ont réussi et que `$PREFIX-secrets` existe. Si la segmentation réseau est activée (Lab 6), vérifiez la règle Cloud SQL de la NetworkPolicy. Après une rotation de mot de passe, redémarrez les pods (Lab 16).
- **Le job d'initialisation a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` renvoie `DeadlineExceeded`. Sur un cluster Autopilot froid, le provisionnement de nœuds est décompté du budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de s'exécuter silencieusement en arrière-plan.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (Lab 8 ; augmentez le quota ou utilisez des suffixes binaires pour la mémoire), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota de processeur du projet — réduisez la taille d'autres applications). Une PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'adresse IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La passerelle renvoie 503 / 404 / pas de TLS :** patientez 5 à 15 minutes après `PROGRAMMED`, et jusqu'à une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du pod — la vérification d'intégrité de la passerelle nécessite un code littéral `200`, tandis que kubelet accepte les redirections. `gcloud compute backend-services get-health` affichant `EMPTY` n'apporte aucune information utile ; fiez-vous à la réponse HTTP renvoyée par l'équilibreur de charge.
- **Un paramètre a été « appliqué » mais rien n'a changé :** consultez la section *Attention à* (Watch out for) du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (création uniquement), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (sans effet sur un socle), et les clés d'objet mal orthographiées (ignorées silencieusement).
- **La mise à jour du StatefulSet échoue avec l'erreur « Missing Resource Identity After Update » :** un bug du fournisseur. Relancez **Update** sans modifier les paramètres ; lors des tests, la deuxième exécution a fonctionné dans les deux cas.
- **La construction ou la mise en miroir de l'image a échoué :** consultez **Cloud Build → History** ; la charge de travail conserve sa version d'image précédente.
- **Erreurs 403 / d'autorisation provenant de l'application :** le pod s'exécute avec le compte de service (SA) Kubernetes lié via Workload Identity à `gke-sa-<PREFIX>`. Chaque secret lu par l'application doit accorder à ce SA l'autorisation `secretAccessor` (le module s'en charge pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du guide de configuration pour connaître les spécificités de chaque paramètre.

---

## Task 6 — Tout nettoyer [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela amène RAD à oublier le déploiement). Cette opération supprime tout ce que le module a créé : la charge de travail et l'espace de noms Kubernetes, la base de données et son utilisateur, les secrets Secret Manager, les buckets GCS, les jobs Kubernetes, la passerelle et les adresses IP statiques, la règle Cloud Armor et les objets de surveillance. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, le serveur Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne sont pas supprimées ici.

**Ce que laissent les labs de fonctionnalités — supprimez-les vous-même :**

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées ou inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 18 | Votre bucket SQL préparé (staged) | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les auprès de votre fournisseur DNS |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** |
| Lab 21 | CDN activé hors bande | Supprimé avec le service backend lors de la suppression de la passerelle |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; politique de projet | Partagé avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, vérifiez que :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

Une adresse IP statique ou une adresse VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son équilibreur de charge. Si la suppression échoue sur une adresse encore utilisée, patientez et réessayez.

### Notes propres à WordPress pour les tâches 3 à 6 {#wordpress-specific-notes-for-tasks-36}

- **Mise à niveau de WordPress.** Définissez `application_version` sur la nouvelle version (Groupe 3). L'image est reconstruite et le réplica pod est remplacé ; WordPress demande à un administrateur de mettre à jour sa base de données lors de sa prochaine connexion. Effectuez d'abord une sauvegarde (lab 17) et ne rétrogradez jamais vers une version antérieure. Les extensions et les thèmes résident sur le partage NFS et survivent au remplacement du pod ; mettez-les à jour depuis le tableau de bord de WordPress.
- **Une modification des paramètres PHP reconstruit l'image** (lab 4) et remplace le pod ; aucune autre action n'est requise.
- **Suppression.** La suppression du déploiement supprime la base de données WordPress et son utilisateur de l'instance MySQL partagée (vérifié dans le test du module) et supprime les compartiments (buckets), y compris les sauvegardes. Exportez d'abord (lab 17) et copiez l'archive hors de `gs://gcs-$SERVICE-backups/` si vous avez à nouveau besoin du site.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Elles ne s'affichent jamais dans le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif et les fonctionnalités du module. Utilisé pour la documentation et l'affichage dans l'UI. À modifier uniquement lors de la personnalisation du module pour votre organisation. |
| `module_documentation` | voir `variables.tf` | **Non** | URL pointant vers la documentation externe de ce module. Affiché dans l'UI de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre des déploiements. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'UI de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet cible. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le parcours de déploiement automatisé : la machine virtuelle NFS+Redis gratuite de Compute Engine (create_network_filesystem) est ce que reçoit tout déploiement automatisé ; passer à Cloud Memorystore / Filestore géré est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. |
| `credit_cost` | `175` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. (par ex. 100) |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si défini à true, les utilisateurs doivent disposer de suffisamment de crédits pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Définissez à true pour qu'il soit répertorié publiquement dans le catalogue ; false le restreint aux seuls utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Impose que le module Services_GCP soit déployé avant ce module. Lorsque la valeur est true, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez à false pour autoriser un déploiement autonome avec des ressources préalables intégrées. |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module quel que soit le paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | E-mail du compte de service utilisé par Terraform pour créer et gérer les ressources. Doit disposer des autorisations IAM nécessaires dans le projet cible. Remplacez ceci par un compte de service spécifique au projet pour les déploiements en production. (par ex. 'deployer@my-project.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont l'identité doit être empruntée lors de l'appel des API GCP à partir de scripts shell (scripts de découverte, mise en miroir des images, configuration NFS, etc.). Requis pour les déploiements inter-projets où l'exécuteur Terraform ne dispose pas d'autorisations directes sur le projet. Laissez vide pour utiliser les propres informations d'identification de l'exécuteur. (par ex. 'deployer@my-project.iam.gserviceaccount.com') |
| `explicit_secret_values` | `{}` | Oui | Valeurs sensibles brutes à injecter directement dans les Kubernetes Secrets, en contournant les lectures de sources de données Secret Manager. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `scripts_dir` | `""` | Oui | Chemin d'accès au répertoire contenant les scripts d'initialisation et utilitaires. Par défaut, utilise le répertoire de scripts intégré au module si laissé vide. À remplacer lors de la fourniture de scripts personnalisés à partir d'un module enveloppe (wrapper). Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `network_name` | `""` | Oui | Nom du réseau VPC à utiliser pour ce déploiement. Laissez vide pour découvrir automatiquement un unique réseau géré par Services_GCP. Requis lorsqu'il existe plus d'un réseau géré par Services_GCP dans le projet. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Sélection de cluster. Stratégie de choix du cluster cible. (par ex. 'explicit', 'round-robin' ou 'primary') Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pods` | `""` | Oui | Nombre maximal de pods autorisés dans l'espace de noms. Laissez vide pour ne pas appliquer de quota de nombre de pods. Utilisé uniquement lorsque enable_resource_quota est à true. (par ex. '20') Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_services` | `""` | Oui | Nombre maximal de Kubernetes Services autorisés dans l'espace de noms. Laissez vide pour ne pas appliquer de quota de nombre de services. Utilisé uniquement lorsque enable_resource_quota est à true. (par ex. '10') Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pvcs` | `""` | Oui | Nombre maximal de PersistentVolumeClaims autorisés dans l'espace de noms. Laissez vide pour ne pas appliquer de quota de PVC. Utilisé uniquement lorsque enable_resource_quota est à true et que workload_type est 'StatefulSet'. (par ex. '5') Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `sql_instance_name` | `""` | **Non** | Nom d'une instance Cloud SQL existante à utiliser. Lorsqu'il est défini, le déploiement cible directement cette instance au lieu d'en découvrir une automatiquement. Laissez vide pour découvrir automatiquement une instance gérée par Services_GCP ou utiliser l'instance intégrée créée par ce déploiement. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base de l'instance Cloud SQL intégrée créée lorsqu'aucune instance existante n'est trouvée. L'ID de déploiement est ajouté pour garantir l'unicité entre les déploiements. (par ex. 'app-sql') Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **Non** | Plage CIDR pour le sous-réseau GKE intégré créé lorsqu'un VPC Services_GCP existe mais qu'aucun cluster GKE n'est présent. Ne doit pas chevaucher d'autres sous-réseaux du VPC. Chaque déploiement App_GKE partageant le même VPC doit utiliser un CIDR distinct. (par ex. '10.201.0.0/24') Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour la politique Binary Authorization. Utilisez 'ALWAYS_ALLOW' (par défaut) pour la configuration initiale, 'REQUIRE_ATTESTATION' pour imposer des images signées, ou 'ALWAYS_DENY' pour le verrouillage. Utilisé uniquement lorsque enable_binary_authorization est à true et que Services_GCP n'a pas préconfiguré la politique. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le mot de passe de la base de données. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend que le job de configuration de la base de données (db-create) se termine avant d'avorter, afin qu'un job bloqué fasse échouer rapidement l'apply au lieu de stagner jusqu'au délai d'attente global (timeout) du build. Définissez-le au moins sur la durée d'exécution propre du job augmentée d'une marge. |
| `prereq_subnet_cidr_override` | `""` | **Non** | Remplacement du sous-réseau VPC intégré. Intégré uniquement. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le Kubernetes Service, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reprend la variable App_GCP pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, sa définition n'a donc aucun effet ici. Par défaut, une liste vide, ce qui restitue exactement le Service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | Plan de contrôle du cluster intégré `/28`. Intégré uniquement. |
| `job_active_deadline_seconds` | `3600` | Oui | Budget de temps réel (wall-clock) pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB et non du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, le premier job après une période d'inactivité attend donc qu'un nœud soit approvisionné, et cette attente est déduite de ce budget avant qu'aucun travail ne commence. Il s'agit également d'un budget unique partagé entre toutes les nouvelles tentatives backoff_limit. Déclaré ici pour refléter le module socle (Foundation) ; main.tf ne le transmet pas, c'est donc la valeur par défaut propre à App_GKE qui s'applique — le même modèle inerte que job_execution_wait_timeout. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Identité de déploiement | Router les alertes de surveillance vers les équipes et apposer des libellés d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes générées |
| Lab 3 — Identité de l'application | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans modifier les noms de ressources, et comprendre quels champs d'identité sont immuables |
| Lab 4 — Runtime et mise à l'échelle | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et apprendre quels paramètres de runtime ne prennent effet qu'à la création |
| Lab 5 — Variables d'environnement et secrets | Injecter de la configuration en clair et des secrets Secret Manager dans le pod, et observer le déplacement automatique des valeurs ressemblant à des identifiants vers un Secret Kubernetes |
| Lab 6 — Backend GKE et cluster | Isoler l'espace de noms avec une NetworkPolicy et ajuster les délais d'arrêt et de déploiement |
| Lab 7 — StatefulSet / PVC | Convertir la charge de travail en un StatefulSet avec un disque persistant par réplica et **prouver** la persistance avec un cycle écriture-redémarrage-lecture |
| Lab 8 — Quota de ressources | Plafonner la consommation de l'espace de noms avec une ResourceQuota dimensionnée pour que les mises à jour progressives fonctionnent toujours |
| Lab 9 — Fiabilité | Maintenir l'application disponible pendant les mises à niveau de nœuds avec un PodDisruptionBudget et répartir les répliques sur plusieurs zones |
| Lab 10 — Observabilité | Ajuster les sondes de démarrage, de vivacité et de disponibilité (readiness) (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité et une alerte personnalisée |
| Lab 11 — Automatisation des charges de travail | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application joint via une URL injectée |
| Lab 12 — CI/CD | Signer l'image pour Binary Authorization et lire la règle ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — Stockage NFS | Déplacer le montage NFS partagé, prouver que les fichiers survivent à un redémarrage, et comprendre pourquoi le NFS fournit également Redis |
| Lab 14 — Cloud Storage | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur non-root de l'application et le chiffrer avec une CMEK |
| Lab 15 — Cache Redis | Pointer l'application vers un hôte/port Redis et voir comment la configuration d'un mot de passe modifie ce qui est injecté |
| Lab 16 — Backend de base de données | Trouver la base de données MySQL de WordPress, ajouter des alias de variables d'environnement et exécuter une rotation de mot de passe de bout en bout |
| Lab 17 — Sauvegarde et maintenance | Planifier le CronJob d'export de base de données, exécuter une sauvegarde à la demande, examiner son contenu et parcourir une restauration |
| Lab 18 — Scripts SQL personnalisés | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS vers la base de données de l'application |
| Lab 19 — Accès et réseau | Placer l'application derrière l'équilibreur de charge Gateway API avec un certificat HTTPS sans configuration `nip.io` (ou votre propre domaine) et contrôler son IP statique |
| Lab 20 — Identity-Aware Proxy | Exiger une connexion Google en amont de l'application avec IAP |
| Lab 21 — Cloud Armor et CDN | Attacher un WAF Cloud Armor qui bloque les attaques SQLi/XSS et limite le taux de requêtes, et observer ce que fait et ne fait pas `enable_cdn` |
| Lab 22 — VPC Service Controls et journalisation d'audit | Activer la journalisation d'audit du projet ; parcourir un périmètre VPC Service Controls en mode simulation (dry-run) |
