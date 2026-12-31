---
title: "Rallly sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Rallly sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et démantèlement."
---

<!-- translated-from: docs/labs/Rallly_GKE.md @ ce7fdd13 sha256:b70c84ea87d9 -->

# Rallly sur GKE Autopilot — Guide de lab {#rallly-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Rallly_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1–2) environ 45 à 60 minutes, dont la majeure partie passée à attendre le premier
déploiement et le certificat `nip.io` ; chaque lab de fonctionnalité 15 à 40 minutes ; chaque lab de bout en bout environ
9 à 10 heures.

Rallly est un outil open-source de planification et de sondage de groupe (une alternative auto-hébergée à Doodle) : vous proposez des dates candidates, les participants indiquent leurs disponibilités sans avoir besoin de compte, et vous choisissez l'option qui convient à tout le monde. C'est une application Next.js utilisant Prisma sur PostgreSQL. Le module **Rallly on GKE Autopilot** l'exécute sous forme de Deployment Kubernetes sur le cluster GKE Autopilot partagé, à l'écoute sur le port **3000**, avec un sidecar Cloud SQL Auth Proxy vers Cloud SQL for PostgreSQL 15 et, par défaut, un équilibreur de charge Gateway API avec un certificat `nip.io` géré par Google en façade. C'est un wrapper léger : les éléments spécifiques à Rallly proviennent de la configuration de l'application Rallly partagée (`Rallly_Common`) — une image personnalisée buildée `FROM lukevella/rallly:<version>` dont le point d'entrée assemble le `DATABASE_URL` de Prisma à partir des variables `DB_*` de la plateforme, définit l'URL de base publique, puis passe le relais au `./docker-start.sh` propre de l'image (qui exécute `prisma migrate deploy` et démarre le serveur) ; un job `db-init` qui crée le rôle et la base de données ; un job `rallly-first-admin` qui crée l'administrateur ; deux secrets générés (`SECRET_PASSWORD` et `NEXTAUTH_SECRET`, ainsi que `SMTP_PWD` une fois que `smtp_host` est défini) ; et les paramètres SMTP avec lesquels Rallly envoie ses e-mails. Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_GKE. Rallly conserve son état dans PostgreSQL ; le module ne monte aucun volume d'application, NFS est désactivé par défaut, et Redis est coupé dans ce wrapper.

**L'e-mail fait partie du parcours critique.** Tout le monde peut créer un sondage en tant qu'invité, mais la connexion envoie un code à usage unique par e-mail. Par conséquent, un Rallly sans SMTP fonctionnel ne permet à personne de se connecter.
L'inscription est fermée par défaut (`registration_open = false`). Le module crée l'administrateur
avec l'adresse indiquée en `admin_email`, qui doit donc être une adresse que vous pouvez consulter. Sur ce module, `smtp_host` est vide par défaut, aucun paramètre SMTP ne parvient donc à Rallly tant que
vous ne les ajoutez pas (Lab 5).

Ce lab concerne l'exploitation du **module GKE et de la plateforme Google Cloud**, et non les fonctionnalités de sondage de Rallly. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie un socle, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1 et 2).** Déployez un socle avec les valeurs par défaut et vérifiez-le, y compris un
  premier sondage. Tout le monde réalise cette étape.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son coût, son temps et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Rallly avec les valeurs par défaut, y accéder en HTTPS, créer un premier sondage et trouver toutes les ressources créées | 45–60 min | Socle | Aucun |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et attribuer des labels d'imputation des coûts à chaque ressource, puis consulter le tableau de bord et les alertes générées | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Épingler `application_version`, définir l'URL publique de Rallly et voir quels champs d'identité ce module ignore | 15 min | Non | URL personnalisée uniquement : un domaine que vous contrôlez |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Mettre Rallly à l'échelle avec le HPA, choisir entre VPA et HPA, et observer le remplacement du pod suite à une modification de CPU/mémoire | 30 min | Oui (plus de pods) | Aucun |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets de Secret Manager dans le pod, voir les valeurs ressemblant à des identifiants se déplacer dans un Secret Kubernetes, et configurer un compte SMTP fonctionnel pour Rallly | 20–35 min | Négligeable | SMTP uniquement : un compte de messagerie |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Définir l'affinité de session du Service Kubernetes, la stratégie de déploiement et la période de grâce, et verrouiller l'espace de noms avec une NetworkPolicy sans interrompre le trafic | 30 min | Non | Le service mesh nécessite ASM (non disponible dans les projets gérés par RAD) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir la charge de travail en StatefulSet avec un disque persistant par réplica (pod) et **prouver** la persistance avec une séquence écriture–redémarrage–lecture | 35 min | Oui (un disque de 10 Gio par pod) | Aucun |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Maintenir l'application disponible pendant les mises à niveau des nœuds avec un PodDisruptionBudget et répartir les réplicas entre les zones | 20 min | Oui (un deuxième pod) | Aucun |
| [Lab 10](#lab-10--observability-group-10) | 10 | Lire les sondes `/api/status` de Rallly, comprendre pourquoi le chemin de vivacité doit renvoyer un code 200 littéral pour la Gateway, et ajouter un test de disponibilité et une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucun |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Enchaîner vos propres jobs après les `db-init` de Rallly, ajouter un CronJob planifié et un service complémentaire que le pod de Rallly atteint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucun |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Activer le montage NFS partagé (Rallly ne l'utilise pas lui-même) et prouver que les fichiers qu'il contient survivent à un redémarrage | 20 min | Non | Aucun |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur applicatif non-root et le chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucun |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Constater que ce groupe ne modifie rien sur Rallly : le wrapper désactive explicitement Redis | 10 min | Non | Aucun |
| [Lab 16](#lab-16--database-configuration-group-16) | 16 | Découvrir quels paramètres de base de données nomment réellement celle de Rallly, lire ses extensions et exécuter une véritable rotation de mot de passe | 40 min | Faible (job de rotation) | Aucun |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Planifier le CronJob d'export de la base de données, exécuter une sauvegarde à la demande et identifier le fichier lu par une restauration | 25 min | Faible (bucket de sauvegarde) | Aucun |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données Rallly | 20 min | Négligeable | Vous préparez un bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspecter l'équilibreur de charge Gateway API derrière lequel Rallly s'exécute déjà, le déplacer vers votre propre domaine et contrôler son IP statique | 30 min | Oui (LB global + IP, déjà présents dans le socle) | Domaine personnel optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google devant Rallly avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les injections SQL et les attaques XSS et applique une limitation du taux de requêtes, et observer le rôle de `enable_cdn` | 35 min | Oui (règle Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Rallly depuis la plateforme RAD, y accéder en HTTPS, créer un premier sondage et localiser chaque
  ressource provisionnée dans le cluster et le projet.
- Modifier un groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en relisant l'objet Kubernetes, le job, le bucket, le secret ou la politique déployé.
- Reconnaître les paramètres affichés par ce module mais non utilisés, ainsi que ceux qui ne s'appliquent qu'au moment de la création de la charge de travail.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact
  Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin
  de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il
  existe déjà dans le projet cible et, sinon, le provisionne avant ce module
  (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` complétés.
- Les droits IAM **Project Owner** (ou équivalent) sur le projet, afin de pouvoir lire les informations du cluster, de Cloud SQL,
  de Secret Manager et de Monitoring. `kubectl` nécessite au moins **Kubernetes Engine Developer**.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifie ensuite à l'aide du bouton **Update** sur la page du déploiement, après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- Un **accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="rallly"             # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

# Derived names. The module names everything after the SERVICE NAME:
#   service_name = application_name + tenant_id + an 8-character hash
# and, unless you set namespace_name, the namespace has the same name.
export NS=$(kubectl get ns -o name | cut -d/ -f2 | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export SERVICE="$NS"                       # Deployment / Service / job prefix
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, PDB, NetworkPolicy, Rallly secrets)
export WL="deploy/$SERVICE"                # becomes sts/$SERVICE in Lab 7
# If the project has several database servers, this takes the first: compare it with
# the site's output database_instance_name.
export INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
export DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
  --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX  SQL=$INSTANCE"
```

`NS`, `SERVICE`, `PREFIX` et `DB_SECRET` sont vides tant que le premier déploiement n'est pas terminé ; relancez le bloc après la tâche 1. La tâche 1 ajoute `HOST` et `URL` (l'adresse HTTPS publique). Plusieurs labs ci-dessous ont été écrits pour le formulaire générique du socle et font référence à `LB_IP` ; sur ce module, l'équivalent est l'adresse de la Gateway, donc la tâche 1 y affecte également `LB_IP`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis soumettez. La plateforme recalcule le plan (re-plan) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Sécurité des mises à jour (Update-safe ou non).** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées du module. Un champ signalé comme sûr pour la mise à jour (update-safe) peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce fanion affiche un avertissement avant toute modification, car celle-ci peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non signalés sont en lecture seule — il s'agit d'une protection de la plateforme pour un déploiement de production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis procédez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors de la mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet personnel (bring-your-own project).
- **La validation lors du plan fait partie de l'apprentissage.** Si une combinaison n'est pas valide, la mise à jour échoue à l'étape du **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs montrent délibérément un tel cas.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis faites **Revert** (ou conservez-le si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause de chaque changement.
- **Vérifier en relisant la ressource déployée.** Chaque étape de vérification (Verify) lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'endpoint, ou une séquence écriture–redémarrage–lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres se sont appliqués en vert sans rien modifier (mentionné dans la section *Watch out for* de chaque lab). Un apply réussi (vert) n'est pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

La base (baseline) correspond aux valeurs par défaut du module. Le groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc abordé ici plutôt que dans son propre lab.

Ce que vous obtenez par défaut : un pod Rallly (2 vCPU / 2 Go) mis à l'échelle automatiquement de 1 à 3 pods par un HPA
(`min_instance_count = 0` exécute toujours un pod — le HPA ne descend jamais en dessous de 1) ; un Deployment avec la
stratégie de mise à jour `RollingUpdate` (le stockage NFS est désactivé, le socle ne bascule donc pas vers `Recreate`) ; un
sidecar Cloud SQL Auth Proxy, permettant à Rallly d'atteindre PostgreSQL sur `127.0.0.1` ; une Gateway dotée d'une
adresse IP globale réservée, d'un certificat géré par Google et d'un nom d'hôte HTTPS `<ip-with-dashes>.nip.io`
(`enable_custom_domain = true`) ; une base de données PostgreSQL et un utilisateur nommés d'après le service, avec les
extensions `vector` et `uuid-ossp` installées ; les secrets `SECRET_PASSWORD`, `NEXTAUTH_SECRET` et
le secret de mot de passe de base de données dans Secret Manager ; un bucket `gcs-<service>-data` (que Rallly n'utilise
pas) et le composant `gcs-<service>-backups` du socle ; un CronJob d'export de base de données nocturne ; ainsi qu'un PodDisruptionBudget. NFS et Redis sont désactivés, et aucun paramètre SMTP n'est injecté.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Rallly (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'onglet **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id` et laissez tout le reste à sa valeur par défaut. Si un Rallly s'exécute déjà sur le même client dans ce projet, attribuez à `application_name` (Group 3) une autre valeur, telle que `rallly-lab`, et mettez à jour `APP` dans vos variables de shell pour que cela corresponde. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, comme la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page de statut du déploiement s'ouvre avec les journaux en temps réel.

   Si vous disposez déjà d'identifiants SMTP (Lab 5), vous pouvez saisir `smtp_host`, `smtp_user`,
   `smtp_password` et `mail_from` dès maintenant ; sinon, la connexion ne fonctionnera pas tant que vous ne l'aurez pas fait.

   Définissez `admin_email` sur une adresse que vous pouvez consulter lors de ce premier déploiement. Le module crée
   l'administrateur uniquement sur un site qui ne possède aucun compte, et le code de connexion est envoyé à cette adresse.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'a pas, puis construit l'image Rallly
   avec Cloud Build, crée les secrets, l'espace de noms, les secrets Kubernetes synchronisés depuis
   Secret Manager et les buckets, et exécute les jobs ponctuels : le job `db-create` du socle et
   l'installation des extensions, puis le job `db-init` et le job `rallly-first-admin` de Rallly (ce dernier crée l'administrateur).
   Enfin, elle crée le Deployment, dont le premier démarrage
   applique les migrations Prisma de Rallly avant que le serveur n'écoute, ainsi que la Gateway. Un premier déploiement
   prend environ **25 à 40 minutes**.

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply tenant compte de Kubernetes ; attendez-vous à deux phases d'apply dans les logs.

3. Lorsque le déploiement indique un succès, relancez le bloc de variables d'environnement de **Prerequisites** afin que `NS`, `SERVICE`, `PREFIX` et `DB_SECRET` soient renseignés, puis listez le contenu de l'espace de noms et trouvez l'adresse publique :

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export LB_IP="$GW_IP"                                # what the foundation-generic commands call it
   echo "$URL"
   ```

   La Gateway est le seul point d'entrée public : lorsqu'elle est activée, le service Rallly est créé en tant que
   `ClusterIP` alors même que `service_type` a pour valeur par défaut `LoadBalancer`, de sorte que rien ne peut contourner IAP
   (Lab 20) ou Cloud Armor (Lab 21). Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le protocole TLS pendant
   5 à 15 minutes après avoir signalé `PROGRAMMED`, et le certificat `nip.io` met typiquement
   10 à 60 minutes à devenir `ACTIVE` ; attendez avant de diagnostiquer quoi que ce soit.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(obligatoire)* | **No** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées. Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID d'un projet GCP externe. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que Rallly fonctionne via la Gateway. `/api/status` est à la fois le chemin des sondes et celui de
   la vérification de santé de la Gateway, et il doit répondre par un littéral `200` :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/status"                 # expect 200
   curl -s -o /dev/null -w "%{http_code} -> %{redirect_url}\n" "$URL/"         # Rallly's own pages
   ```

   Le code 200 sur `/api/status` provient de l'enregistrement de test ; la
   réponse à `/` n'a pas été enregistrée. Aucun point de terminaison Rallly simple ne prouve à lui seul la connectivité à la base de données — la création d'un sondage (étape 4) le fait.

   > Tant que la Gateway et le certificat ne sont pas prêts, accédez au pod via un transfert de port (port-forward) :
   > `kubectl port-forward -n "$NS" svc/"$SERVICE" 3000:80`, puis `curl -s http://localhost:3000/api/status`.

2. Vérifiez l'URL attribuée à Rallly. Lisez-la à partir du processus du serveur en cours d'exécution, et non à partir d'un nouveau
   shell `kubectl exec` — le point d'entrée (entrypoint) exporte lui-même `DATABASE_URL` et `NEXTAUTH_URL`, et un nouveau
   shell n'exécute jamais le point d'entrée :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c "tr '\\0' '\\n' < /proc/1/environ" \
     | grep -E '^(NEXT_PUBLIC_BASE_URL|NEXTAUTH_URL|GKE_SERVICE_URL|DB_HOST|DB_NAME|DB_USER|NOREPLY_EMAIL|SMTP_HOST)='
   kubectl logs -n "$NS" "$WL" -c "$APP" | grep -E "cloud-entrypoint|NEXT_PUBLIC_BASE_URL|DATABASE host"
   ```

   Attendez-vous à ce que `NEXT_PUBLIC_BASE_URL`, `NEXTAUTH_URL` et `GKE_SERVICE_URL` soient tous égaux à
   `https://<ip-with-dashes>.nip.io` (identique à `$URL`) : lorsque `base_url` est vide, le wrapper transmet
   le sentinelle `$(GKE_SERVICE_URL)`, que le socle remplace par l'adresse du déploiement.
   Rallly construit tous les liens de sondage et tous les rappels de connexion à partir de celle-ci. `DB_HOST=127.0.0.1` (le sidecar proxy) ;
   `DB_NAME` et `DB_USER` sont le nom du service avec des underscores (et non `rallly`) ;
   `NOREPLY_EMAIL=noreply@rallly.local` ; pas de ligne `SMTP_HOST`, car `smtp_host` est vide.
   `DATABASE_URL` n'est pas affiché par le point d'entrée : il journalise `Assembled DATABASE_URL (host=127.0.0.1,
   credentials redacted)` et utilise `sslmode=disable`, ce qui est correct pour le proxy de bouclage (loopback).

3. Vérifiez le chemin de la sonde au niveau du pod, de la même manière que kubelet l'appelle. L'image Rallly dispose de `node`, utilisez-le
   plutôt que de supposer que `curl` est présent :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- node -e \
     "require('http').get('http://127.0.0.1:3000/api/status',r=>console.log(r.statusCode))"
   # 200
   ```

4. Ouvrez `$URL` dans un navigateur et **créez un sondage en tant qu'invité** : donnez-lui un titre et deux ou trois dates candidates, puis ouvrez le lien participant fourni dans une fenêtre de navigation privée et votez. Le
   sondage et le vote constituent des lignes dans PostgreSQL, ce qui prouve le parcours de la base de données de bout en bout, et le lien participant affiche l'hôte `nip.io` attribué à Rallly. Essayez également **Login** avec
   l'adresse indiquée dans `admin_email` : Rallly lui envoie un code à usage unique, qui n'arrive jamais tant que le SMTP n'est pas
   configuré (Lab 5). L'inscription est fermée, de sorte qu'une adresse sans compte ne peut pas se connecter. *Les sondages d'invités et la connexion par code e-mail constituent le comportement documenté de Rallly ; aucun des deux n'a été
   utilisé dans l'enregistrement de test.*

5. Découvrez ce que la ligne de base a créé d'autre :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$PREFIX-$APP OR name~$SERVICE" --format="value(name)"
   # the DB password plus secret-<PREFIX>-rallly-secret-password and secret-<PREFIX>-rallly-nextauth-secret
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"   # data, backups
   kubectl get jobs,cronjobs -n "$NS"                                                         # db-create, db-init, rallly-first-admin, db-export
   ```

   **Ne faites jamais pivoter `SECRET_PASSWORD` ou `NEXTAUTH_SECRET` à la légère.** Ils signent les sessions et
   les jetons de Rallly ; les remplacer déconnecte tout le monde.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms (namespace), un Deployment et un compartiment (bucket) **déjà existants**.
**Durée :** 15 min · **Coût :** aucun en dehors des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Yes | Adresses e-mail des utilisateurs disposant d'un accès IAM au projet et ajoutés en tant destinataires pour les alertes et notifications de surveillance. (ex. : ['admin@example.com', 'ops@example.com']) |
| `resource_labels` | `{}` | Oui | Libellés fusionnés avec les libellés de chaque ressource (aux côtés des propres libellés `application`, `deployment`, `tenant`, `managed-by`, `module` du module). |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que des canaux de notification, deux politiques d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour sur place** sur l'espace de noms (namespace), le Deployment, les objets de compte de service et les compartiments (buckets). Rien n'est remplacé. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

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

Attendu : les deux libellés sont présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `App_GKE Application - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/api/status" >/dev/null; done`) pour observer l'évolution des panneaux de requêtes et de processeur (CPU).

#### Points de vigilance {#watch-out-for}

- Les clés/valeurs des libellés doivent être en minuscules (règles des libellés GCP). Un libellé non valide provoque l'échec de l'apply sur la première ressource GCP qui le rejette.
- `support_users` est réservé aux alertes. L'accès à l'application est contrôlé par l'IAP (Lab 20), et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

L'annulation (revert) supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité (uptime check) ou `alert_policies` — maintient la surveillance activée).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** versionner Rallly de manière délibérée, lui attribuer l'URL publique qu'il doit utiliser, et identifier les champs d'identité ignorés par ce module.

**Vous allez :** épingler `application_version` et observer une nouvelle construction (build) et un nouveau déploiement · configurer `base_url` et
la relire depuis le pod · confirmer que `application_display_name` et `description` ne modifient rien.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** `base_url` avec un domaine
personnalisé nécessite que ce domaine soit préalablement routé vers ce déploiement (Lab 19).

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"rallly"` | **Non** | Nom de l'application utilisé pour le nommage des ressources. Doit commencer par une lettre et ne contenir que des lettres minuscules, des chiffres et des tirets (1 à 20 caractères). (ex. : "gkeapp") |
| `application_display_name` | `"Rallly Surveys"` | Yes | Human-readable application name for display purposes. (e.g., "GKE Application") |
| `application_version` | `"latest"` | Yes | Tag d'image. Avec `container_image_source = "custom"`, une nouvelle valeur déclenche un Cloud Build et un déploiement. |
| `admin_email` | `"admin@example.com"` | Yes | Adresse e-mail de l'administrateur du site. Rallly n'utilise pas de mots de passe : les utilisateurs se connectent avec un code envoyé par e-mail. Utilisez donc une adresse que vous pouvez consulter et configurez un serveur de messagerie (smtp_host). Sur un site sans compte, le module crée cet administrateur (par ex. 'you@example.com'). |
| `registration_open` | `false` | Yes | Indique si les visiteurs peuvent créer eux-mêmes un compte sur Rallly. Valeur par défaut : false (seuls les comptes existants peuvent se connecter). La participation à un sondage ne nécessite aucun compte et fonctionne toujours. Définissez sur true pour permettre aux utilisateurs de s'inscrire. |
| `description` | see `variables.tf` | Yes | Brève description de l'objectif du déploiement Rallly. Remplit le champ de description de la charge de travail GKE et la documentation de la plateforme (par ex. 'Rallly - Open Source Headless CMS and Backend-as-a-Service'). |
| `base_url` | `""` | Yes | URL publique de l'instance Rallly (par ex. 'https://schedule.example.com'). Définit NEXT_PUBLIC_BASE_URL ainsi que les rappels / liens d'invitation NextAuth. Laissez vide pour utiliser localhost par défaut lors du premier déploiement ; définissez l'hôte LB/nip.io une fois connu. |

**Ce que chaque paramètre fait réellement dans ce module.**

- `application_version` est le tag `lukevella/rallly` à partir duquel l'image est buildée (l'argument de build
  `RALLLY_VERSION`). Le `latest` par défaut suit l'amont (upstream), de sorte que deux builds espacés de
  plusieurs semaines peuvent exécuter des versions de Rallly différentes.
- `base_url` définit `NEXT_PUBLIC_BASE_URL` et `NEXTAUTH_URL`. S'il est vide (valeur par défaut), le wrapper
  transmet le sentinelle `$(GKE_SERVICE_URL)` et Rallly utilise sa propre adresse de déploiement — la
  mention « Laissez vide pour utiliser localhost par défaut » dans la description date d'avant le correctif du 10-09-2026 et n'est plus
  exacte.
- `application_display_name` et `description` ne sont **pas utilisés** : la configuration de Rallly transmet
  `application_name` comme nom d'affichage et ne définit aucune description, de sorte que le tableau de bord conserve le nom
  `rallly` quel que soit ce que vous saisissez ici. Leurs valeurs par défaut (« Rallly Surveys », « …Survey and Experience
  Management ») décrivent également un autre produit.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_version = "<a Rallly release tag>"   # a tag published for lukevella/rallly; was "latest"
# base_url          = "https://schedule.<your-domain>"   # only once that host reaches this deployment (Lab 19)
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour**. Le changement de version lance Cloud Build (quelques minutes pour cette image légère), puis le pod est
remplacé lors d'une mise à jour propagée (rolling update) ; lors de son premier démarrage, Rallly applique les éventuelles nouvelles migrations Prisma.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
kubectl get pods -n "$NS" -l app="$APP"                                  # a new pod, all containers Ready
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/status"              # 200
```

Vos sondages sont préservés : ils résident dans Cloud SQL, et non dans le pod. Les pods utilisent `imagePullPolicy: Always`
pour les images personnalisées, ce qui permet de récupérer une image reconstruite sous un tag réutilisé. Si vous avez défini `base_url`,
consultez-le à l'aide de la commande de la tâche 2, étape 2.

#### Pour aller plus loin {#explore-further-1}

- Définissez `application_display_name = "Lab Rallly"` et faites un apply : le titre du tableau de bord (Lab 2) reste inchangé
  — confirmant que ce champ est sans effet sur ce module.
- **Permettre l'inscription d'une autre personne.** Cela nécessite un service de messagerie fonctionnel (Lab 5). L'inscription est fermée, ne l'ouvrez donc
  que le temps nécessaire :
  1. Définissez `registration_open = true` et appliquez les modifications avec **Update**.
  2. La personne ouvre `$URL`, s'inscrit et saisit le code reçu par e-mail.
  3. Définissez `registration_open = false` et appliquez à nouveau. Le nouveau compte continue de fonctionner.

  Les invités n'ont pas besoin de compte pour répondre à un sondage.

#### Points de vigilance {#watch-out-for-1}

- **Ne modifiez jamais `application_name` (ni `tenant_id`) après le premier déploiement.** Tous deux sont intégrés dans
  chaque nom de ressource ; une modification crée un nouvel espace de noms, une nouvelle base de données et de nouveaux secrets — incluant de nouvelles
  valeurs `SECRET_PASSWORD` et `NEXTAUTH_SECRET` — et rend les précédents orphelins.
- Une modification de version reconstruit l'image ; si le build échoue, la charge de travail conserve l'image précédente.
- Les migrations Prisma ne peuvent pas être inversées ; effectuez une sauvegarde (lab 17) avant de modifier la version.
- Les liens déjà envoyés conservent l'hôte avec lequel ils ont été générés lorsque vous modifiez `base_url`.

#### Rétablir {#revert-1}

```hcl
application_version = "latest"
base_url            = ""
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** Contrôler le nombre de pods en cours d'exécution et leur taille, choisir entre l'autoscaling horizontal (HPA) et vertical (VPA), et apprendre quels paramètres d'exécution ne sont appliqués que lors de la création de la charge de travail.

**Vous allez :** augmenter le seuil minimal et maximal du HPA et observer l'apparition d'un deuxième pod · allonger le délai d'expiration de l'équilibreur de charge · modifier la taille du pod et voir son remplacement · constater que le plan refuse un VPA avec un minimum supérieur à 1.
**Temps :** 30 min · **Coût :** chaque pod supplémentaire est facturé pour ses demandes de processeur/mémoire (Autopilot facture les requêtes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Définit sur true pour déployer l'infrastructure de l'application. Si défini sur false, seules les ressources partagées (secrets, stockage, IAM) sont créées sans déployer la charge de travail GKE proprement dite. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active l'autoscaling vertical des pods (VPA). Lorsqu'il est activé, l'HPA basé sur le CPU/la mémoire est désactivé pour éviter les conflits. Le VPA optimise automatiquement les requêtes de ressources. (par ex., false) |
| `min_instance_count` | `0` | Yes | Nombre minimal de réplicas de pods (0 à 1 000). Définissez sur 0 pour passer à zéro en cas d'inactivité (économique). |
| `max_instance_count` | `3` | Oui | HPA `maxReplicas` ; également le plafond de coûts. Doit être ≥ min (vérification au moment du plan). |
| `container_port` | `3000` | Yes | Port sur lequel le conteneur écoute ; le Service le cible. Doit correspondre à l'application (Rallly écoute sur le port 3000). |
| `timeout_seconds` | `300` | Oui | Délai d'attente (timeout) de la requête en secondes (0-3600). Durée maximale qu'une requête peut prendre. (par ex., 300) |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP utilisée par le backend du service Kubernetes. Utilisez 'http1' pour le protocole HTTP/1.1 standard (valeur par défaut pour la plupart des applications) ou 'h2c' pour HTTP/2 en clair (requis pour les services gRPC). |
| `enable_image_mirroring` | `true` | Yes | Active la mise en miroir des images de conteneurs vers Artifact Registry. Lorsqu'elle est activée, l'image est tirée (pulled) depuis la source et poussée (pushed) vers l'Artifact Registry du projet. Requis pour certaines applications afin de garantir la stabilité et la disponibilité (par ex. true). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le module décide si l'image est copiée. |
| `enable_cloudsql_volume` | `true` | Yes | Activer le sidecar Cloud SQL Auth Proxy pour les connexions à la base de données. Lorsqu'il est activé, le Cloud SQL Auth Proxy s'exécute en tant que conteneur sidecar, permettant les connexions via localhost. (par ex., true) |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin de montage pour le socket Unix Cloud SQL (par ex., '/cloudsql'). Utilisé uniquement lorsque enable_cloudsql_volume est true. |
| `service_annotations` | `{}` | Yes | Annotations personnalisées appliquées à la ressource Kubernetes Service. À utiliser pour une configuration avancée de GKE ou d'un équilibreur de charge qui n'est pas exposée comme un attribut Terraform direct (par ex. &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }). |
| `service_labels` | `{}` | Yes | Libellés (labels) personnalisés appliqués spécifiquement à la ressource Kubernetes Service. S'ajoutent à resource_labels et peuvent servir à l'imputation des coûts par service ou au regroupement opérationnel (par ex. &#123; category = "production", tier = "frontend" }). |
| `cpu_limit` | `"2000m"` | Yes | Limite de CPU allouée à chaque instance de conteneur Rallly. Spécifiée en millicores (par ex. '1000m' = 1 vCPU) ou en nombres entiers (par ex. '2'). Les opérations de l'API Rallly et la transformation des assets bénéficient d'au moins 1 vCPU (par ex. '1000m', '2000m'). |
| `memory_limit` | `"2Gi"` | Yes | Limite de mémoire allouée à chaque instance de conteneur Rallly. Spécifiée en Mi ou Gi (par ex. '512Mi', '2Gi'). Rallly nécessite au moins 512Mi ; 2Gi ou plus sont recommandés pour les déploiements comportant des fichiers multimédias (assets) ou un nombre élevé d'utilisateurs d'API simultanés (par ex. '1Gi', '2Gi'). |

**Remarques spécifiques au module.** Sur ce module, `cpu_limit` et `memory_limit` sont les paramètres de
taille en vigueur ; ils parviennent au pod via la configuration de Rallly, et la variable
`container_resources` du socle (qui sert ici de câblage de plateforme) est ignorée. Conservez `memory_limit` à 2 Gio
sauf si vous avez mesuré la consommation de Rallly. `container_port` doit rester `3000`, là où Rallly écoute.
Rallly ne conserve aucun état dans le pod, il est donc sans risque d'utiliser plusieurs réplicas.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
min_instance_count = 2          # HPA floor: a second pod starts
max_instance_count = 5          # HPA ceiling / cost cap
timeout_seconds    = 600        # LB backend timeout
cpu_limit          = "3000m"    # the pod is replaced with this size (see Verify)
memory_limit       = "4Gi"
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. Le HPA est mis à jour sur place et met à l'échelle le Deployment à 2 pods en une minute ou deux. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 5  REPLICAS 2
kubectl get pods -n "$NS" -l app="$APP"                               # two pods, 2/2 Running

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Attendu : le HPA affiche `2/5` et deux pods s'exécutent. Les colonnes de ressources affichent les tailles que vous avez définies (Autopilot peut arrondir une taille à la valeur autorisée) : les pods sont remplacés par la nouvelle taille. *Lu à partir du code (`App_GKE/container_sizes.tf`) ; l'enregistrement lié est plus ancien.*

#### Pour aller plus loin {#explore-further-2}

- **Démontrer la protection du plan (plan guard) :** définissez `enable_vertical_pod_autoscaling = true` tout en activant `min_instance_count = 2`. La mise à jour échoue au plan avec le message *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Essayez ensuite `min_instance_count = 1` avec le VPA activé : l'apply réussit, `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa`, et `kubectl get hpa -n "$NS"` affiche **No resources found**.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` sont applicables **uniquement à la création** sur un déploiement en cours d'exécution : apply vert, pas de diff, aucun changement.
- Sur Autopilot, vous payez pour les **requêtes**. Laisser les requêtes non définies les rend égales aux limites.
- `max_instance_count` × les connexions à la base de données par pod doit rester inférieur à la limite `max_connections` de Cloud SQL.

#### Rétablir {#revert-2}

```hcl
min_instance_count = 0
max_instance_count = 3
timeout_seconds    = 300
cpu_limit          = "2000m"
memory_limit       = "2Gi"
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

L'HPA redimensionne le déploiement à un seul pod.

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** Transmettre des configurations et des secrets au pod en toute sécurité — valeurs en clair sous forme de variables d'environnement, secrets Secret Manager via la synchronisation Secret Manager de GKE, et valeurs en clair ayant l'apparence d'identifiants automatiquement retirées de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement simples · observer une valeur nommée comme un token devenir un `secretKeyRef` · lire le calendrier de rotation.
**Temps :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Variables d'environnement statiques pour l'application sous forme de paires clé-valeur (par ex., &#123;APP_ENV='production', LOG_LEVEL='info'}). |
| `secret_environment_variables` | `{}` | Yes | Variables d'environnement provenant de Secret Manager. Associez le nom de la variable d'environnement au nom du secret Secret Manager (par ex., &#123;API_KEY='my-api-key-secret'}). |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Oui | Planning de rotation des secrets. Configure les notifications Pub/Sub. (par exemple, '2592000s' pour 30 jours, '7776000s' pour 90 jours) |
| `secret_propagation_delay` | `30` | Yes | Nombre de secondes à attendre après la création ou la mise à jour d'un secret avant que les étapes dépendantes ne s'exécutent. |
| `smtp_host` | `""` | Yes | Nom d'hôte du serveur SMTP utilisé pour les e-mails sortants (par ex. 'smtp.sendgrid.net', 'smtp.mailgun.org'). Requis pour activer les notifications par e-mail, les invitations d'utilisateurs et les alertes de réponse aux sondages. Laissez vide pour désactiver la fonctionnalité de messagerie. |
| `smtp_port` | `587` | Yes | Port TCP du serveur SMTP. Utilisez 587 pour STARTTLS (recommandé) ou 465 pour le TLS implicite. Utilisé uniquement lorsque smtp_host est défini. |
| `smtp_user` | `""` | Yes | Nom d'utilisateur pour l'authentification SMTP. Souvent identique à l'adresse e-mail de l'expéditeur. Utilisé uniquement lorsque smtp_host est défini. |
| `smtp_password` | `""` | Yes | Mot de passe pour l'authentification SMTP. S'il est laissé vide, une valeur aléatoire générée automatiquement est stockée dans Secret Manager. Fournissez une valeur explicite pour utiliser des identifiants SMTP existants (par ex. une clé API ou un mot de passe d'application). Traité comme sensible. |
| `smtp_secure_enabled` | `false` | Yes | Active le TLS implicite sur la connexion SMTP. Définissez sur true lorsque smtp_port est 465. Laissez à false pour le port 587 (STARTTLS est négocié automatiquement). |
| `mail_from` | `""` | Yes | Adresse e-mail de l'expéditeur affichée dans tous les e-mails sortants de Rallly (par ex. 'noreply@surveys.example.com'). Utilisée uniquement lorsque smtp_host est défini. |

#### Étape 1 — Configurer {#step-1--configure-3}

Créez d'abord le secret (une référence à un secret manquant fait échouer le déploiement). Éinglez le réplica à votre région — les projets gérés par RAD refusent les secrets répliqués globalement :

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Puis dans **Update** :

```hcl
environment_variables = {
  LAB_GROUP     = "5"                       # plain config, visible in the pod spec
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/api/status"   # sentinel replaced with the service URL
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
secret_propagation_delay = 45
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Mise à jour**. Le secret est ajouté au SecretSync, les Secrets Kubernetes sont mis à jour et le pod est redémarré (roll). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / https://<a-b-c-d>.nip.io/api/status / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/api/status
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

Rallly ignore les variables `LAB_*` ; elles n'illustrent que le mécanisme. Les véritables paramètres de Rallly s'utilisent dans
les deux mêmes maps, ou — pour la messagerie — dans les champs SMTP ci-dessous.

Un pod dont tous les conteneurs sont `Running` constitue en soi un indice ici : un `secretKeyRef` irrésoluble empêche un pod de démarrer.

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes s'effectue environ toutes les **120 s**, donc en ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom avec un double soulignement (`LAB__KEY`) et observez le rejet de la synchronisation.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échoue.
- `secret_rotation_period` ne fait aucune rotation — il planifie uniquement des notifications.
- Les valeurs mises à jour atteignent le Secret Kubernetes en ~2 minutes, mais n'atteignent le **pod** qu'en cas de redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

#### Paramètres de messagerie de Rallly (même groupe) {#ralllys-mail-settings-same-group}

**Ce que font réellement les paramètres SMTP dans ce module.** Tant que `smtp_host` n'est pas vide, la
configuration Rallly injecte `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER` et `SMTP_SECURE`, et stocke
`smtp_password` (ou, si vous le laissez vide, une **valeur aléatoire de 32 caractères**) dans un
secret `secret-<PREFIX>-rallly-smtp-password` fourni sous forme de `SMTP_PWD`. `mail_from` devient à la fois
`NOREPLY_EMAIL` et `SUPPORT_EMAIL`, et ces deux éléments sont injectés **que** `smtp_host`
soit défini **ou non** (valeur par défaut : `noreply@rallly.local`), malgré la description « Only used when smtp_host is set ».
La valeur par défaut `smtp_host = ""` n'envoie donc rien. Un hôte avec un `smtp_password` vide a l'air
configuré mais ne peut pas s'authentifier, car le mot de passe généré n'est pas celui de votre compte de messagerie.

```hcl
smtp_host           = "<your SMTP host>"        # e.g. a transactional provider's SMTP endpoint
smtp_port           = 587                       # 465 with smtp_secure_enabled = true
smtp_user           = "<your SMTP username>"
smtp_password       = "<app password or API key>"
smtp_secure_enabled = false
mail_from           = "<an address that provider lets you send from>"
```

Appliquez les modifications avec **Update** (environ 5 minutes ; le nouveau secret est synchronisé et le pod effectue un retour arrière/redémarrage (roll)). Vérifiez les
valeurs injectées avec la commande de la tâche 2, étape 2 — `SMTP_HOST`, `SMTP_USER` et `NOREPLY_EMAIL`
affichent vos valeurs — et assurez-vous que le mot de passe arrive sous forme de référence de secret :

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep -E '^(SMTP_|NOREPLY_EMAIL)'
```

Utilisez ensuite **Login** dans Rallly avec l'adresse indiquée dans `admin_email` : le code à usage unique reçu est la seule preuve
que la messagerie fonctionne. *Non testé sur ce module — l'enregistrement de test s'est exécuté avec un SMTP non configuré.*
Pour désactiver à nouveau la messagerie, configurez `smtp_host = ""` : les variables SMTP et le secret sont supprimés.

---

### Lab 6 — Configuration du backend GKE (Groupe 6) {#lab-6--gke-backend-config-group-6}

> **Objectif :** Définir la manière dont la charge de travail est exposée dans le cluster et dont elle se déploie, et isoler l'espace de noms avec une NetworkPolicy sans couper le trafic légitime.

**Vous allez :** modifier l'affinité de session · définir le délai de grâce (grace period) et le délai d'expiration du déploiement (rollout timeout) · activer la segmentation réseau et prouver que Rallly dessert toujours son service et parvient toujours à joindre sa base de données.
**Durée :** 30 min · **Coût :** nul · **Prérequis / configuration externe :** le service mesh nécessite Cloud Service Mesh sur le cluster et n'est pas disponible dans les projets gérés par RAD ; les CIDR `prereq_*` s'appliquent uniquement à un cluster intégré (et non au chemin du socle de ce lab).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `configure_service_mesh` | `false` | **No** | Active l'injection du service mesh Istio pour l'espace de noms de l'application. Lorsque cette option est activée (true), le module ajoute le libellé 'istio-injection: enabled' à l'espace de noms, ce qui amène Istio à injecter un sidecar Envoy dans chaque pod. Nécessite l'installation de Cloud Service Mesh ou d'Anthos Service Mesh sur le cluster. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de Service Kubernetes : 'ClusterIP' (interne uniquement), 'LoadBalancer' (accès externe) ou 'NodePort'. 'ClusterIP' seul ne rend pas le site interne : définissez également enable__custom_domain sur false, et laissez enable_cdn et enable_cloud_armor désactivés. (ex. : 'ClusterIP' ou 'LoadBalancer') |
| `workload_type` | `"Deployment"` | **No** | Type de charge de travail Kubernetes : 'Deployment' (sans état) ou 'StatefulSet' (avec état). (par ex., 'Deployment' ou 'StatefulSet') |
| `termination_grace_period_seconds` | `30` | Yes | Période de grâce SIGTERM → SIGKILL (0–3600). |
| `enable_network_segmentation` | `false` | **No** | Activer les NetworkPolicies Kubernetes pour la micro-segmentation, en restreignant le trafic de pod à pod au sein du même espace de noms. (par ex., false) |
| `gke_cluster_name` | `""` | **No** | Cluster cible ; vide = découvrir le cluster Services_GCP. |
| `namespace_name` | `""` | **No** | Espace de noms explicite ; vide = `SERVICE`. Un site installé conserve son espace de noms : toute mise à jour qui le modifierait est refusée, car cela supprimerait le site ainsi que ses disques. Pour le déplacer, effectuez un nouveau déploiement et restaurez-y une sauvegarde. |
| `session_affinity` | `"ClientIP"` | Yes | `ClientIP` (persistant par IP client) ou `None`. |
| `deployment_timeout` | `1800` | Yes | Durée pendant laquelle l'apply attend la fin du déploiement. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de lancer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
session_affinity                 = "None"   # spread requests across pods
termination_grace_period_seconds = 45
deployment_timeout               = 1800
enable_network_segmentation      = true
```

#### Étape 2 — Appliquer {#step-2--apply-4}

**Mise à jour**. Le Service est mis à jour sur place, une NetworkPolicy est créée, et la modification du modèle de pod déclenche un déploiement. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{range .spec.ports[*]}{.name} {.port}->{.targetPort}/{.protocol}{"\n"}{end}{.spec.sessionAffinity}{"\n"}'
# http 80->3000/TCP, None

kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60

kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.strategy.type}{"\n"}'   # 45 RollingUpdate

# The policy did not cut anything off: external traffic through the Gateway still works
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/status"     # 200
```

Ouvrez ensuite l'un de vos sondages créés lors de la tâche 2 et revotez : cela écrit dans la base de données, ce qui prouve
que le pod parvient toujours à joindre Cloud SQL via le proxy. Redis est explicitement désactivé sur ce module, il n'y a donc
pas de chemin Redis à vérifier.

La NetworkPolicy autorise explicitement les plages de l'équilibreur de charge et des sondes de santé, le trafic client sur le port du conteneur (un équilibreur de charge L4 préserve l'adresse IP du client), le DNS, HTTPS vers les Google APIs, l'accès sortant vers l'adresse IP privée réelle de Cloud SQL et vers l'hôte Redis.

#### Pour aller plus loin {#explore-further-4}

- Définissez `deployment_strategy = "Recreate"` et effectuez une montée de version : l'ancien pod s'arrête avant que le nouveau ne démarre, il y a donc une courte interruption. La ligne de base déduit `RollingUpdate` car NFS est désactivé ; Rallly ne conserve aucun fichier dans le pod, les pods se chevauchant sans risque.
- `service_type` n'a aucun effet visible tant que la Gateway est active : le Service est de toute façon créé en tant que `ClusterIP` (Lab 19). Accédez-y directement avec `kubectl port-forward -n "$NS" svc/"$SERVICE" 3000:80`.
- `namespace_name = "lab-shared"` (sur un déploiement frais) place l'application dans un espace de noms que vous nommez ; `NS` et `SERVICE` diffèrent alors.

#### Points de vigilance {#watch-out-for-4}

- N'activez la segmentation qu'après avoir cartographié le trafic réel de l'application. Le module couvre la base de données, Redis, le DNS, les Google APIs et l'équilibreur de charge ; tout le reste (une API tierce sur un port autre que 443, un autre espace de noms) est bloqué.
- `configure_service_mesh = true` dans un projet géré par RAD échoue lors de l'apply avec `RESOURCE_USAGE_RESTRICTION_VIOLATED`.

#### Rétablir {#revert-4}

```hcl
session_affinity                 = "ClientIP"
termination_grace_period_seconds = 30
enable_network_segmentation      = false
```

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** Attribuer à chaque réplica son propre disque de blocs persistant en faisant passer la charge de travail à un StatefulSet, et prouver que les données survivent au remplacement d'un pod.

**Vous allez :** convertir le Deployment en un StatefulSet avec un PVC HDD de 10 GiB · ajouter un Service sans tête (headless) · écrire un fichier marqueur, supprimer le pod et relire le marqueur depuis le pod de remplacement.
**Temps :** 35 min · **Coût :** un disque persistant standard de 10 GiB par réplica (conservé jusqu'à sa suppression) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `false` | **No** | Activer le Persistent Volume Claim pour StatefulSet. Utilisé uniquement lorsque workload_type est 'StatefulSet'. (par ex., false) |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille du PVC, par ex. `"10Gi"` — requis lorsqu'il est activé (vérification au moment du plan). |
| `stateful_pvc_mount_path` | `"/data"` | **Non** | Emplacement où le PVC est monté — requis lorsqu'il est activé ; doit différer de `nfs_mount_path` et de tout montage GCS (vérification au moment du plan). |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes utilisée pour provisionner les PVC du StatefulSet. Détermine le type de disque et le mode d'accès. Laissez à null pour utiliser le StorageClass par défaut du cluster. Pour GKE Autopilot, 'standard-rwo' (Balanced PD, ReadWriteOnce) est la valeur par défaut. (par ex. 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `true` | **No** | Créer un service sans tête (headless) pour le StatefulSet afin de permettre des identités réseau stables. (par ex., true) |
| `stateful_pod_management_policy` | `"OrderedReady"` | Yes | `OrderedReady` ou `Parallel`. |
| `stateful_update_strategy` | `"RollingUpdate"` | Yes | `RollingUpdate` ou `OnDelete`. |

**Sur ce module, le PVC est un exercice technique uniquement.** Rallly conserve ses données dans PostgreSQL et
n'écrit rien dans `/srv/appdata` ; le fichier marqueur ci-dessous est le vôtre. `workload_type` a pour valeur par défaut
`"Deployment"` ici, il doit donc être défini explicitement sur `"StatefulSet"` — `stateful_pvc_enabled = true`
seul fait échouer le plan. Ce module n'expose pas `stateful_fs_group`, le disque est donc monté
sans `fsGroup`, et l'image Rallly s'exécute en tant qu'utilisateur non-root `nextjs`. La capacité de cet utilisateur
à écrire à la racine du nouveau disque n'a pas été mesurée sur ce module ; si l'écriture du marqueur renvoie
`Permission denied`, c'est la raison.

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
workload_type                  = "StatefulSet"   # required: this module defaults it to "Deployment"
stateful_pvc_enabled           = true
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/srv/appdata"  # NOT /mnt/nfs — one path, one volume
stateful_pvc_storage_class     = "rad-hdd-rwo"      # HDD: keeps SSD_TOTAL_GB quota free
stateful_headless_service      = true
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Le formulaire prévient : `workload_type` et `stateful_pvc_enabled` ne peuvent pas être mis à jour en toute sécurité. Le Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé, attendez-vous donc à une courte interruption. ~10 minutes. Ensuite :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /srv/appdata            # a real block device

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /srv/appdata/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/appdata/marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/status"   # 200: still serving
```

#### Pour aller plus loin {#explore-further-5}

- Avec NFS activé (Lab 13), essayez `stateful_pvc_mount_path = "/mnt/nfs"` (le chemin NFS) : le plan échoue — *"A container cannot mount two volumes at one path."*
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue en même temps que les paramètres de taille et de chemin associés s'ils sont manquants.
- Augmentez `min_instance_count` à 2 : un deuxième pod `$SERVICE-1` ne démarre qu'après que `-0` est Ready (`OrderedReady`) et obtient son **propre** PVC `data-$SERVICE-1` — le stockage par pod n'est pas un stockage partagé (utilisez NFS, Lab 13, pour cela).

#### Points de vigilance {#watch-out-for-5}

- La modification de `cpu_limit` ou `memory_limit` remplace également le pod sur un StatefulSet (Lab 4).
- Modifier `stateful_pvc_storage_class` ultérieurement n'affecte que les nouveaux PVC ; les disques existants conservent leur classe sans différence dans le plan.
- La classe par défaut utilise des SSD et le quota régional `SSD_TOTAL_GB` est faible sur les projets de lab ; passer l'échelle à zéro **conserve** les PVC.
- Une mise à jour de StatefulSet échoue occasionnellement avec le message *« Missing Resource Identity After Update »* (un bogue du provider). Le changement a généralement bien eu lieu : relancez **Update** sans modification, l'opération se termine.

#### Rétablir {#revert-5}

```hcl
workload_type                  = "Deployment"       # back to Deployment
stateful_pvc_enabled           = false
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/data"
stateful_pvc_storage_class     = "standard-rwo"
stateful_headless_service      = true
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
```

Le StatefulSet est remplacé par un Deployment (`export WL="deploy/$SERVICE"`). **Les PVC ne sont pas supprimés avec le StatefulSet** — supprimez-les pour cesser de payer : `kubectl delete pvc -n "$NS" -l app="$APP"` (ou `kubectl delete pvc data-$SERVICE-0 -n "$NS"`).

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** Maintenir l'application accessible pendant les perturbations volontaires telles que les mises à niveau de nœuds Autopilot, et répartir les réplicas sur plusieurs domaines de défaillance.

**Vous allez :** exécuter deux réplicas avec un PDB qui autorise exactement une éviction · ajouter des contraintes de répartition topologique (topology spread constraints) et les observer sur la spécification du pod · découvrir quelles valeurs de PDB bloquent indéfiniment les drainages.
**Durée :** 20 min · **Coût :** un second pod · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Oui | Crée le PDB `<PREFIX>-pdb`. Ignoré automatiquement lorsque `max_instance_count` vaut 1. |
| `pdb_min_available` | `"1"` | Oui | Nombre ou pourcentage qui doit rester actif. Un nombre doit être strictement inférieur à `max_instance_count` (vérification au moment du plan). |
| `enable_topology_spread` | `false` | Oui | Ajoute la zone et le nœud `topologySpreadConstraints` à la spécification du pod. |
| `topology_spread_strict` | `false` | Oui | `true` = `DoNotSchedule` (les pods peuvent rester à l'état Pending) ; `false` = `ScheduleAnyway`. |

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
min_instance_count           = 2      # Group 4: two replicas so one can be evicted
max_instance_count           = 5
enable_pod_disruption_budget = true
pdb_min_available            = "1"    # 1 of 2 must stay up -> 1 disruption allowed
enable_topology_spread       = true
topology_spread_strict       = false  # safe with few replicas/zones
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Le PDB est mis à jour, le modèle de pod reçoit les contraintes de répartition (un rollout), et le HPA passe à 2. ~5-10 minutes. Sur un StatefulSet (si vous avez conservé le lab 7), vous pouvez rencontrer l'erreur du provider "Missing Resource Identity" — relancez **Update**.

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

#### Pour aller plus loin {#explore-further-6}

- Définissez `pdb_min_available = "50%"` avec `min_instance_count = 1` : `ALLOWED DISRUPTIONS` vaut `0` — 50 % d'un réplica arrondi à l'unité donne un, de sorte qu'un seul pod ne peut jamais être évincé volontairement.
- Définissez `pdb_min_available = "5"` avec `max_instance_count = 5` : le plan échoue — un PDB exigeant chaque réplica bloquerait définitivement le drainage des nœuds.
- `topology_spread_strict = true` avec deux réplicas se planifie généralement encore sur Autopilot ; avec plus de réplicas que de zones, surveillez les événements `FailedScheduling`.

#### Points de vigilance {#watch-out-for-6}

- Un PDB dont le minimum est égal au nombre de réplicas bloque tout drainage et toute mise à niveau de GKE. Prévoyez une marge.
- `pdb_min_available = "1"` sur un seul réplica autorise zéro perturbation ; c'est pourquoi le module ignore le PDB lorsque `max_instance_count` vaut 1.

#### Rétablir {#revert-6}

```hcl
min_instance_count     = 0
max_instance_count     = 3
pdb_min_available      = "1"
enable_topology_spread = false
```

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** comprendre les sondes de Rallly et la raison pour laquelle son chemin de vivacité détermine si la Gateway l'expose, puis ajouter une surveillance synthétique et basée sur des métriques.

**Vous allez :** lire les sondes en direct et le test de santé de la Gateway · voir quelles variables de sonde sont actives sur ce module · créer un test de disponibilité (*uptime check*) ciblant l'hôte `nip.io` · ajouter une règle d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions de tests de disponibilité) · **Prérequis / configuration externe :** le `support_users` du Lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Sondes de liveness **et** de disponibilité (readiness) (mêmes champs ; valeurs par défaut 15/5/30/3). Lorsque la Gateway est active (labs 19–21), elle pilote également le `HealthCheckPolicy` de l'équilibreur de charge. Lorsque App_GKE est déployé directement, il s'agit de la variable active. |
| `startup_probe_config` | voir `variables.tf` | Oui | Sonde de démarrage (startup) : `type` (`HTTP`/`TCP`), `path`, `initial_delay_seconds` (10), `timeout_seconds` (5), `period_seconds` (10), `failure_threshold` (3). |
| `uptime_check_config` | voir `variables.tf` | **No** | Configuration du test de disponibilité. Surveille la disponibilité du service et envoie des alertes en cas d'échec. Exemple : &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Yes | Configuration pour la sonde de démarrage Kubernetes, qui détermine quand le conteneur Rallly est prêt à recevoir du trafic après son démarrage. Kubernetes ne routera pas de requêtes vers le pod tant que cette sonde n'aura pas réussi. L'adresse '/api/status' renvoie 200 lorsque Rallly a terminé ses migrations de base de données et accepte les requêtes API. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/status", initial_delay_seconds = 0, timeout_seconds = 10, period_seconds = 30, failure_threshold = 10 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness) Kubernetes, qui vérifie périodiquement si le conteneur Rallly en cours d'exécution est sain. Si la sonde échoue failure_threshold fois consécutives, Kubernetes redémarre le conteneur. L'URL '/api/status' confirme que Rallly et sa connexion à la base de données sont opérationnels. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/status", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |

**Quels paramètres de sonde sont actifs.** `startup_probe` et `liveness_probe` atteignent le pod par le biais de la
configuration Rallly. `startup_probe_config` et `health_check_config` ne sont **pas utilisés** sur ce
module. `liveness_probe` pilote les sondes de vivacité *et* de disponibilité (readiness) de kubelet et, comme le
socle le met en miroir dans le champ `HealthCheckPolicy` de la Gateway, il pilote également la vérification de santé de l'équilibreur de charge.
Cette vérification nécessite un code **200 explicite**, tandis que kubelet accepte n'importe quel code 2xx ou 3xx. Les deux configurations par défaut
sondent `/api/status`, qui, selon l'enregistrement de test, a répondu
par un code 200 :

- `startup_probe` : HTTP `/api/status`, pas de délai initial, délai d'attente de 10 s, toutes les 30 s, 10 échecs —
  jusqu'à cinq minutes pour le premier démarrage, lorsque les migrations Prisma s'exécutent avant que le serveur n'écoute.
- `liveness_probe` : HTTP `/api/status`, délai initial de 60 s, délai d'attente de 5 s, toutes les 30 s, 3 échecs.

Les deux descriptions indiquent que `/api/status` « renvoie 200 lorsque Rallly a terminé les migrations de base de données » et
« confirme […] sa connexion à la base de données » ; aucune de ces affirmations n'a été mesurée sur ce module.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
uptime_check_config = {
  enabled        = true
  path           = "/api/status"   # answers 200
  check_interval = "60s"           # note the field name: check_interval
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

#### Étape 2 — Appliquer {#step-2--apply-7}

**Mise à jour**. Un test de disponibilité et une règle d'alerte sont créés ; le réplica (replica) n'est pas modifié. ~3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe.httpGet.path}{"  "}{.spec.template.spec.containers[0].readinessProbe.httpGet.path}{"  "}{.spec.template.spec.containers[0].startupProbe.httpGet.path}{"\n"}'
# /api/status  /api/status  /api/status
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'
# requestPath /api/status

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /api/status   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** montre que le test réussit depuis plusieurs régions.

#### Pour aller plus loin {#explore-further-7}

- Modifiez `health_check_config` et appliquez : les sondes du pod et le `HealthCheckPolicy` ne changent pas
  — ce qui confirme quelle variable est active.
- Provoquez intentionnellement une panne de la sonde de vivacité (`liveness_probe = { enabled = true, type = "HTTP", path = "/nope", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }`) : kubelet redémarre le conteneur toutes les `failure_threshold × period_seconds` et la vérification de santé de la Gateway échoue en conséquence. Rétablissez la situation rapidement.

#### Points de vigilance {#watch-out-for-7}

- Un test de disponibilité n'est créé que lorsque le point de terminaison possède un hôte public stable : un service LoadBalancer avec `reserve_static_ip = true` (testé en tant que `<ip>.nip.io` via HTTP), un domaine personnalisé ou la Gateway avec `enable_custom_domain = true`. Sur une IP éphémère ou un service ClusterIP, le test est ignoré silencieusement.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.
- **Ne pointez pas `liveness_probe.path` vers un chemin qui effectue une redirection ou renvoie 204.** Le pod reste
  Ready et `kubectl` semble en bonne santé, tandis que la Gateway renvoie des erreurs 503.
- `gcloud compute backend-services get-health` affichant `EMPTY` n'apporte aucune information utile ; la réponse HTTP
  via la passerelle constitue le signal.

#### Rétablir {#revert-7}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs de configuration ponctuelle dans un ordre contrôlé, un CronJob planifié, et un service compagnon que l'application atteint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'init (avec remplacement équivalent du job `db-init` par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un sidecar `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.
**Temps :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs d'initialisation (Init Jobs). Jobs K8s à exécuter avant l'application. Exemple : [&#123; name = "db-setup", description = "", image = null, command = ["sh", "init.sh"], args = [], env_vars = &#123;}, secret_env_vars = &#123;}, cpu_limit = "1000m", memory_limit = "512Mi", timeout_seconds = 600, max_retries = 1, task_count = 1, execution_mode = "TASK", mount_nfs = false, mount_gcs_volumes = [], depends_on_jobs = [], execute_on_apply = false, script_path = null }]. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND le job (wait_for_completion), et sa valeur par défaut ici est false, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe, plutôt qu'après la réussite de ce job – les deux pods s'exécutent alors en concurrence. Mesuré : un job de base effectuant une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas : les init jobs s'y achèvent avant la création du Service. |
| `cron_jobs` | `[]` | Oui | Les jobs planifiés (cron) s'exécutent dans le cluster selon un calendrier récurrent. |
| `additional_services` | `[]` | **No** | Services compagnons supplémentaires déployés aux côtés de l'application. La suppression d'une entrée dotée d'un persistent_volume entraîne la suppression de ce disque et de ses données. |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
initialization_jobs = [
  {                                   # optional: replaces the built-in db-init with an equal job
    name             = "db-init"
    description      = "Create Rallly Database and User"
    image            = "postgres:15-alpine"
    script_path      = "../Rallly_Common/scripts/rallly/db-init.sh"
    secret_env_vars  = { ROOT_PASSWORD = "ROOT_PASSWORD" }
    execute_on_apply = true
    max_retries      = 3
    timeout_seconds  = 600
  },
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

#### Étape 2 — Appliquer {#step-2--apply-8}

**Mise à jour**. De nouveaux jobs, un CronJob, un Deployment + Service pour `nginx`, et un déploiement progressif (rollout) de l'application (qui gagne `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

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
kubectl exec -n "$NS" "$WL" -c "$APP" -- node -e \
  "require('http').get(process.env.NGINX_URL,r=>console.log(r.statusCode))"
# 200
```

#### Pour aller plus loin {#explore-further-8}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son paramètre `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` amène Terraform à attendre leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-8}

- Les jobs que vous listez dans `initialization_jobs` s'exécutent **en parallèle** des éléments intégrés `db-init` et `rallly-first-admin`. Un job portant le même nom **remplace** le job intégré ; il doit donc effectuer le même travail.
- Les jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply sans modification laisse les jobs terminés tranquilles.
- Les pods associés sont facturés comme n'importe quel pod. Rallly n'utilise pas `NGINX_URL` ; il se contente d'en illustrer le mécanisme.
- Le job `db-init` crée le rôle et la base de données de Rallly. Une liste ne l'incluant pas laisse un nouveau déploiement sans utilisateur de base de données, empêchant Rallly de démarrer.
- `db-init` n'arrête le sidecar proxy qu'à sa toute fin, sous `set -e` : en cas d'échec préalable, le proxy continue de tourner et le job ne se termine jamais (enregistré comme la découverte B6 dans les résultats du lot 09). Un job `db-init` bloqué `Running` pointe vers cette cause.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-8}

```hcl
initialization_jobs = []           # back to the module's own db-init
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** activer Binary Authorization pour cette application, observer son fonctionnement et comprendre la configuration du pipeline Cloud Build déclenché par GitHub ainsi que du pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et consulter les paramètres du cluster ainsi que la politique du projet ; constater que la politique par défaut ne bloque rien ; parcourir les paramètres de CI/CD et de Cloud Deploy.
**Temps :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un token d'accès personnel GitHub (Personal Access Token, `repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite aucun élément externe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Activer le déclencheur Cloud Build automatisé pour la CI/CD. Lorsqu'il est activé, les transferts (pushes) vers la branche principale builderont et déployeront automatiquement votre application (ex. : false). |
| `github_repository_url` | `""` | Oui | URL du dépôt GitHub pour la CI/CD automatisée (ex. : 'https://github.com/username/repo'). Requis lors de l'utilisation de déclencheurs Cloud Build pour des déploiements automatisés. |
| `github_token` | `""` | Oui | Jeton d'accès personnel GitHub (PAT). Requis lorsque enable_cicd_trigger est défini sur true. Pour le générer : https://github.com/settings/tokens -> Generate new token (classic). Portées (scopes) : repo, admin:repo_hook, workflow, read:user, user:email, read:org. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub. Pour le trouver, rendez-vous sur https://github.com/settings/installations -> Configure Google Cloud Build -> Copier l'ID depuis l'URL (ex. : .../installations/12345678). |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration du déclencheur Cloud Build pour le pipeline CI/CD automatisé. Configurez les motifs de branches, les fichiers inclus/exclus et les paramètres de build. Exemple : &#123; branch_pattern = "^main$", included_files = [], ignored_files = [], trigger_name = null, description = "Déclencheur de build et de déploiement automatisé", substitutions = &#123; } }. |
| `enable_cloud_deploy` | `false` | **Non** | Active Google Cloud Deploy pour un pipeline de promotion géré Dev → Staging → Prod. Lorsqu'il est activé, Cloud Build crée une release Cloud Deploy (déployant automatiquement sur dev) au lieu de déployer directement sur GKE. Effectuez la promotion vers staging et prod via la console Cloud ou la commande 'gcloud deploy releases promote'. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes du pipeline Cloud Deploy. Chaque étape définit une cible d'espace de noms GKE et des contrôles de promotion facultatifs. Les noms des étapes deviennent les noms de profils Skaffold et doivent être uniques. Valeur par défaut : dev → staging → prod (prod nécessite une approbation). Exemple : [&#123; name = "value", target_name = "value", namespace = "value", cluster = "value", project_id = "value", region = "value", require_approval = false, auto_promote = false }]. La suppression d'une étape de la liste entraîne la suppression de la base de données et des buckets associés à cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque le cluster les examine et que la politique du projet exige des attestation (attestations). Ces deux éléments sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | `ALWAYS_ALLOW`, `REQUIRE_ATTESTATION`, `ALWAYS_DENY`. |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
enable_binary_authorization = true
binauthz_evaluation_mode    = "ALWAYS_ALLOW"   # every image runs; nothing is blocked
```

#### Étape 2 — Appliquer {#step-2--apply-9}

**Update** (le formulaire avertit que l'opération n'est pas update-safe). Attendez-vous à ce que l'attestateur, la note (note) et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud container clusters describe "$CLUSTER" --region="$REGION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images sont refusées uniquement lorsque la politique du projet exige des attestation **et** que le cluster examine les images. Ces deux paramètres sont configurés dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), puis s'appliquent à l'ensemble des pods du cluster.

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un jeton, vous définiriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez à l'aide de `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, envoyez un commit (push) et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) ainsi qu'un espace de noms par étape ; les promotions vers `prod` nécessitent une approbation.

#### Pour aller plus loin {#explore-further-9}

- Une politique qui exige des attestations (`REQUIRE_ATTESTATION`, définie dans `Services_GCP`) refuse toute image qui n'a pas été signée par chaque attestataire de la politique, y compris lors des retours arrière. `Services_GCP` possède son propre attestataire, l'image de cette application est donc refusée tant qu'il ne l'a pas signée également. Ne testez ceci que dans un projet jetable, et consultez `kubectl get events -n "$NS"` pour les refus `image policy webhook`.

#### Points de vigilance {#watch-out-for-9}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte toutes les charges de travail de chaque espace de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur CI/CD est rejeté au moment du plan — les releases proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms propres à chaque étape.

#### Rétablir {#revert-9}

```hcl
binauthz_evaluation_mode    = "ALWAYS_ALLOW"
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Monter le partage NFS dans le pod et prouver que les fichiers qu'il contient persistent après le remplacement d'un pod.

**Ce que vous allez faire :** activer NFS sur un chemin de votre choix · écrire, redémarrer, lire · voir la stratégie de mise à jour basculer sur `Recreate`.
**Durée :** 20 min · **Coût :** aucun (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le pod GKE en tant que volume persistant partagé. Rallly stocke tout son état dans PostgreSQL et n'a pas besoin de système de fichiers partagé, cette option est donc désactivée par défaut. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin de montage dans le conteneur. Ne doit pas être égal à `stateful_pvc_mount_path` (vérification au moment de la planification). |
| `nfs_instance_name` | `""` | **No** | Utiliser une machine virtuelle NFS spécifique au lieu d'en découvrir une. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Nom de base pour une VM NFS intégrée (inline) (déploiements autonomes uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

#### Étape 1 — Configurer {#step-1--configure-10}

**Rallly n'utilise pas le partage.** Il conserve ses données dans PostgreSQL et la configuration de Rallly
n'écrit rien sous `nfs_mount_path` ; `enable_nfs` a pour valeur par défaut `false` pour cette raison. L'activer
donne simplement au pod un répertoire partagé — le fichier témoin ci-dessous vous appartient. Redis est explicitement désactivé sur
ce module, de sorte que le partage n'embarque pas non plus de broker Redis. Les variables de câblage
de la plateforme du socle `nfs_volume_name` et `job_active_deadline_seconds` sont présentes ici et conservent leurs valeurs par défaut.

```hcl
enable_nfs     = true
nfs_mount_path = "/srv/shared"        # any path; Rallly does not read it
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour** (attention : `enable_nfs` ne gère pas les mises à jour en toute sécurité). Le modèle de pod intègre le volume NFS et la stratégie de mise à jour inférée devient `Recreate`. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   nfs-data-volume
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker

kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'   # Recreate
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'   # REDIS empty: pinned off
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

#### Pour aller plus loin {#explore-further-10}

- Définissez à nouveau `enable_nfs = false` et vérifiez `.spec.strategy.type` : la stratégie inférée revient à `RollingUpdate`.
- Sur les autres modules, la VM NFS héberge également le Redis du tenant ; sur Rallly, rien n'en dépend.

#### Points de vigilance {#watch-out-for-10}

- Montez le partage là où l'application **écrit réellement**. Un montage au mauvais chemin vous donne un partage sain et vide tandis que les données restent sur le disque éphémère du pod — seule une séquence écriture–redémarrage–lecture le prouve.
- Les stockages basés sur des verrous (SQLite, LevelDB, bbolt, LMDB) se comportent mal sur NFS ; utilisez un disque par pod (Lab 7) pour ceux-ci.

#### Rétablir {#revert-10}

```hcl
enable_nfs     = false
nfs_mount_path = "/mnt/nfs"
```

Le fichier témoin reste présent sur le partage (`/share/<SERVICE>`) une fois le montage supprimé.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur d'application non-root et le chiffrer à l'aide d'une clé gérée par le client (CMEK).

**Vous allez :** créer un bucket `assets` avec versionnage · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage du bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Interrupteur principal pour les buckets dans `storage_buckets`. |
| `storage_buckets` | voir `variables.tf` | **Non** | Buckets Cloud Storage à provisionner pour l'application — chaque entrée définit un suffixe de nom, un emplacement, une classe de stockage, le versioning et les contrôles d'accès. |
| `gcs_volumes` | `[]` | **Non** | Volumes GCS Fuse. Monte des buckets GCS via CSI. Exemple : [&#123; name = "gcs-pvc", bucket_name = "my-bucket", mount_path = "/data", readonly = false, mount_options = "value" }]. |
| `manage_storage_kms_iam` | `false` | **No** | Crée (ou réutilise) un trousseau KMS et `storage-key`, accorde l'accès à l'agent de service GCS et définit la CMEK comme clé par défaut des buckets. |
| `enable_artifact_registry_cmek` | `false` | **No** | Crée une clé Artifact Registry ; elle s'applique uniquement à un registre que ce module crée lui-même, ce qu'il ne fait pas sur un socle Services_GCP. |
| `max_images_to_retain` | `7` | Yes | Protection de rétention des images — uniquement pour un registre créé par le module ; aucun effet sur le registre partagé Services_GCP. |
| `delete_untagged_images` | `true` | Yes | Même portée que ci-dessus. |
| `image_retention_days` | `30` | Yes | Même portée que ci-dessus. |

**Rallly ne lit ni n'écrit dans ces buckets.** Le bucket par défaut `data` est créé mais non
monté, et Rallly conserve ses données dans PostgreSQL. Les buckets et les montages que vous ajoutez ici sont destinés à votre propre
usage. Recherchez l'utilisateur sous lequel s'exécute le conteneur Rallly avant de rédiger les options de montage :
`kubectl exec -n "$NS" "$WL" -c "$APP" -- id` (l'utilisateur de l'image est `nextjs` ; son UID numérique n'a
pas été enregistré pour ce lab).

#### Étape 1 — Configurer {#step-1--configure-11}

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
  # writable by Rallly's non-root nextjs user — take the numbers from `id` (see below)
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=<nextjs-uid>", "gid=<nextjs-gid>", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne résistent pas aux mises à jour). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le sidecar Fuse. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

L'écriture doit atteindre le **bucket**, et pas seulement réussir dans le conteneur — la dernière commande le prouve.

#### Pour aller plus loin {#explore-further-11}

- Supprimez les options `uid`/`gid`/mode et relancez l'écriture. Le montage appartiendra alors à root, et un processus non-root tel que l'utilisateur de Rallly `nextjs` obtiendra généralement `Permission denied` — le pilote GKE Fuse ne définit pas par défaut un propriétaire inscriptible pour les utilisateurs non-root.
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache stat (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-11}

- `storage_buckets` ne gère **pas** les mises à jour de manière sécurisée et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée entraîne la suppression du bucket **avec son contenu**. Votre liste remplace celle par défaut, l'étape ci-dessus supprime donc le bucket vide `data`.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé possède sa propre politique.
- Un chemin de montage GCS ne doit pas être égal au chemin de montage du PVC (vérification au moment du plan).

#### Rétablir {#revert-11}

```hcl
gcs_volumes            = []
storage_buckets        = [{ name_suffix = "data" }]   # back to the default; DELETES gs://gcs-<SERVICE>-assets
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé demeure (inutilisée) dans le projet.

---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** Pointer l'application vers un serveur Redis et comprendre exactement quelles variables le module injecte, avec et sans mot de passe.

**Ce que vous allez faire :** configurer les champs Redis et confirmer que rien n'atteint le pod.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** `enable_nfs = true` (Lab 13) ou un `redis_host`, uniquement parce que la vérification du plan propre au module en exige un.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | Oui | NON UTILISÉ PAR CE MODULE : main.tf fixe enable_redis = false dans l'appel au socle, la configuration de cette variable n'a donc aucun effet et aucun REDIS_HOST/REDIS_PORT n'est injecté. Déclaré uniquement pour des raisons de parité avec le socle. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis utilisé par Rallly pour la mise en cache et le stockage des sessions. Laissez vide pour utiliser par défaut l'IP du serveur NFS lorsque enable_redis est à true. Remplacez-le par un hôte Redis externe tel qu'une instance Cloud Memorystore (par ex., '10.0.0.5', 'redis.example.internal'). |
| `redis_port` | `"6379"` | Oui | Port TCP sur lequel le serveur Redis est à l'écoute. Doit correspondre au port configuré sur l'instance Redis. Rallly l'utilise pour se connecter pour les opérations de cache et de session. (ex. '6379') |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laisser vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements en production utilisant Memorystore avec l'authentification activée, définir cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux, mais une copie pouvant être stockée dans l'état Terraform, restreignez l'accès à cet état. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que simple variable d'environnement, et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

**Ce groupe n'a aucun effet sur Rallly.** Rallly conserve tout son état dans PostgreSQL et n'utilise pas Redis. Le wrapper transmet donc `enable_redis = false` au socle quel que soit votre paramétrage ici. Aucune variable `REDIS_*` n'est injectée, la NetworkPolicy (Lab 6) n'ouvre aucun port Redis, et `redis_host`, `redis_port` et `redis_auth` restent sans effet. Une vérification s'exécute tout de même : le module refuse `enable_redis = true` à moins que `redis_host` ne soit défini ou `enable_nfs = true`, avec un message indiquant que Rallly ne parviendrait pas à se connecter — une garde sur un paramètre qui est ignoré.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
enable_redis = true
redis_host   = "10.0.0.250"     # any address: nothing will use it
redis_port   = "6380"
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour.** Rien ne change dans l'espace de noms ; l'apply peut redémarrer le pod uniquement si un autre paramètre a changé. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module. Le verrouillage (pin) en lui-même est lu dans le code de ce module (`main.tf`, `enable_redis = false`).

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\n"}{end}' | grep REDIS || echo "no REDIS_* variables"
```

#### Pour aller plus loin {#explore-further-12}

- Définissez `enable_redis = true` avec `redis_host = ""` et `enable_nfs = false` : le plan échoue avec la propre vérification Redis du module.

#### Points de vigilance {#watch-out-for-12}

- Ne dimensionnez rien autour de Redis pour Rallly ; il n'y a aucun chemin Redis à régler.

#### Rétablir {#revert-12}

```hcl
enable_redis = false
redis_host   = ""
redis_port   = "6379"
redis_auth   = ""
```

---

### Lab 16 — Configuration de la base de données (Groupe 16) {#lab-16--database-configuration-group-16}

> **Objectif :** adapter la connexion à la base de données aux noms de variables attendus par une application, comprendre quels paramètres de base de données sont inertes ou dangereux, et exécuter une véritable rotation de mot de passe.

**Vous allez :** ajouter des variables d'environnement alias pour l'hôte, l'utilisateur, le nom, le port et le mot de passe · confirmer que `db_name`/`db_user` ne renomment rien · activer la rotation automatique du mot de passe, la déclencher et confirmer que Rallly se reconnecte.
**Durée :** 40 min · **Coût :** faible (un Cloud Run Job de rotation, un service dispatcher et un déclencheur Eventarc) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **No** | Type de base de données : MYSQL, POSTGRES, SQLSERVER (ou des versions spécifiques telles que MYSQL_8_0, POSTGRES_15). (par ex., 'MYSQL' ou 'POSTGRES') |
| `database_password_length` | `32` | **No** | Longueur du mot de passe généré (16 à 64). **Le modifier sur un déploiement en cours d'exécution rompt l'authentification à la base de données** jusqu'à ce que le job `db-create` soit relancé. |
| `enable_postgres_extensions` | `true` | Oui | Activer l'installation automatique des extensions PostgreSQL. Applicable uniquement lors de l'utilisation de bases de données PostgreSQL. (ex. false) |
| `postgres_extensions` | `["vector", "uuid-ossp"]` | Oui | Liste des extensions PostgreSQL à installer (ex. ['postgis', 'uuid-ossp', 'pg_trgm']). Extensions courantes : postgis, cube, earthdistance, unaccent, pg_stat_statements, uuid-ossp, pg_trgm. |
| `enable_mysql_plugins` | `false` | Yes | Active l'installation automatique des plugins et composants MySQL. Applicable uniquement lors de l'utilisation de bases de données MySQL. (par ex., false) |
| `mysql_plugins` | `[]` | Yes | Liste des plugins MySQL à installer (par ex., ['audit_log', 'validate_password']). Plugins courants : validate_password, audit_log, clone, group_replication, authentication_ldap_simple. |
| `enable_auto_password_rotation` | `false` | Yes | Déploie un job Cloud Run de rotation `<SERVICE>-pw-rotator`, un service de répartition et un déclencheur Eventarc activé par le calendrier de rotation du secret (`secret_rotation_period`). |
| `rotation_propagation_delay_sec` | `90` | Yes | Temps en secondes à attendre après l'écriture d'un nouveau mot de passe de base de données dans Secret Manager avant de redémarrer les pods GKE. Permet à la réplication globale de Secret Manager de se terminer afin que le nouveau mot de passe soit disponible pour tous les pods avant que l'ancien ne soit invalidé. Utilisé uniquement lorsque enable_auto_password_rotation est défini sur true (par exemple, 90). |
| `sql_instance_name` | `""` | **No** (Non) | Utiliser une instance Cloud SQL spécifique au lieu de découvrir celle de Services_GCP. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `db_name` | `"rallly"` | Oui | Nom de la base de données PostgreSQL à créer au sein de l'instance Cloud SQL pour Rallly. Injecté dans le conteneur Rallly sous forme de variable d'environnement DB_DATABASE. — un renommage nécessite une migration manuelle des données. (ex. 'rallly', 'rallly_prod') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"rallly"` | Oui | Nom d'utilisateur de la base de données PostgreSQL créé pour Rallly. Injecté dans le conteneur Rallly sous forme de variable d'environnement DB_USER. Le mot de passe est généré automatiquement, stocké dans Secret Manager et injecté sous le nom DB_PASSWORD. (ex. 'rallly', 'rallly_svc') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_host_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le nom de la base de données. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le mot de passe de la base de données. |
| `db_port_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le port de la base de données. |
| `db_user_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'utilisateur de la base de données. |

**Notes spécifiques à Rallly.**

- `db_name` et `db_user` ne sont **pas utilisés pour le nommage**. Leurs descriptions indiquent qu'ils sont injectés sous les noms `DB_DATABASE` et `DB_USER` ; en réalité, le socle crée la base de données et l'utilisateur avec des noms dérivés du nom du service et les injecte sous les noms `DB_NAME` et `DB_USER`, que le point d'entrée de Rallly utilise. Le wrapper transmet `db_name`/`db_user` sous la forme `application_database_name`/`user`, ce que l'étape ci-dessous prouve être inerte.
- `enable_postgres_extensions = true` avec `["vector", "uuid-ossp"]` constitue la valeur par défaut du module : le job d'extension du socle installe les deux dans la base de données de Rallly au moment du déploiement. Rien dans la configuration de Rallly n'indique que Rallly a besoin de `vector` ; c'est inoffensif, mais ne l'interprétez pas comme une exigence.
- `enable_mysql_plugins` et `mysql_plugins` ne s'appliquent pas : Rallly s'exécute exclusivement sur PostgreSQL, et son point d'entrée construit une URL `postgresql://`. **Ne modifiez pas `database_type`.**
- Rallly n'a pas besoin des alias `DB_*` ; ceux ci-dessous illustrent uniquement le mécanisme.

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
db_name                        = "labgkedb"          # set to prove it is inert
db_user                        = "labgkeuser"
db_host_env_var_name           = "MYAPP_DB_HOST"     # aliases for an app expecting other names
db_user_env_var_name           = "MYAPP_DB_USER"
db_name_env_var_name           = "MYAPP_DB_NAME"
db_port_env_var_name           = "MYAPP_DB_PORT"
db_password_env_var_name       = "MYAPP_DB_PASSWORD"
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Le pod bascule avec les nouvelles variables d'environnement ; le job de rotation, le répartiteur et le déclencheur sont créés. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `Odoo_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Aliases carry the same values as the standard names
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'for v in HOST USER NAME PORT; do echo "$v: $(printenv DB_$v) / $(printenv MYAPP_DB_$v)"; done; [ "$DB_PASSWORD" = "$MYAPP_DB_PASSWORD" ] && echo "password alias matches"'
# HOST: 127.0.0.1 / 127.0.0.1 ...

# application_database_name/user created nothing
gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" --format="value(name)" | grep -c labgkedb   # 0

# Rotation machinery
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE-pw-rotator" --format="value(metadata.name)"
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"
```

Effectuez maintenant la rotation effective du mot de passe, puis faites en sorte que l'application le prenne en compte :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state)"   # note the latest version
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state)"   # new ENABLED version, old DISABLED

sleep 150   # the Secret Manager -> Kubernetes Secret sync rotates about every 120 s
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl logs -n "$NS" "$WL" -c "$APP" --tail=100 | grep -i -E "P1000|P1001|authentication" || echo "no Prisma auth errors"
```

Ouvrez ensuite l'un de vos sondages et revotez — cela écrit dans la base de données avec le nouveau mot de passe (le point d'entrée l'a placé dans `DATABASE_URL` au démarrage du pod redémarré).

#### Pour aller plus loin {#explore-further-13}

- `database_type = "NONE"` avec `enable_cloudsql_volume = true` fait échouer le plan — lisez l'erreur, mais n'appliquez pas un `NONE` fonctionnel : Rallly ne peut pas fonctionner sans PostgreSQL.
- `enable_postgres_extensions = true` avec `database_type = "MYSQL"` fait échouer le plan.

#### Points de vigilance {#watch-out-for-13}

- **Ne modifiez pas `database_password_length` sur un déploiement en cours d'exécution.** Cela écrit une nouvelle version de secret alors que la base de données conserve l'ancien mot de passe, et l'ancienne version est détruite — chaque connexion échoue jusqu'à ce que `db-create` soit réexécuté. Utilisez plutôt la rotation.
- Après une rotation, les pods conservent le mot de passe avec lequel ils ont démarré. Les nouvelles connexions à la base de données provenant d'un pod non redémarré échouent dès que l'ancien mot de passe cesse de fonctionner ; redémarrez la charge de travail après l'intervalle de synchronisation (l'étape ci-dessus s'en charge).
- Sur GKE, toutes les variables d'hôte de base de données, y compris `DB_IP` et l'alias d'hôte, se résolvent vers `127.0.0.1` (le proxy). Sur Cloud Run, le même alias se résume vers l'adresse IP privée de l'instance — ne supposez pas qu'ils correspondent d'une plateforme à l'autre.

#### Rétablir {#revert-13}

```hcl
db_name                       = "rallly"
db_user                       = "rallly"
db_host_env_var_name          = ""
db_user_env_var_name          = ""
db_name_env_var_name          = ""
db_port_env_var_name          = ""
db_password_env_var_name      = ""
enable_auto_password_rotation = false
rotation_propagation_delay_sec = 90
```

Désactiver la rotation supprime le job, le répartiteur et le déclencheur ; le mot de passe actuel (mis en rotation) reste valide.

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** Planifier l'exportation de la base de données, effectuer une sauvegarde à la demande et restaurer un fichier de sauvegarde dans la base de données.

**Vous allez :** déplacer le planning et la rétention du CronJob de sauvegarde · exécuter une exportations immédiate et trouver le fichier dans le compartiment (bucket) de sauvegarde · voir quel fichier lit une restauration.
**Durée :** 25 min · **Coût :** faible (stockage du bucket de sauvegarde) · **Prérequis / configuration externe :** aucun. Rien ne prépare de sauvegarde d'exemple pour Rallly.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Planning cron pour les sauvegardes automatisées de la base de données et de NFS (par ex., '0 2 * * *' pour tous les jours à 2h du matin). Laissez vide pour désactiver les sauvegardes planifiées. |
| `backup_retention_days` | `7` | Yes | Nombre de jours pendant lesquels le job de sauvegarde conserve ses archives dans `gcs-<SERVICE>-backups` : une fois qu'une nouvelle sauvegarde est terminée, il supprime les plus anciennes et conserve les trois plus récentes. Il ne s'agit pas d'une règle de cycle de vie du bucket. |
| `enable_backup_import` | `false` | **Non** | Activer l'importation automatique de la sauvegarde de la base de données pendant le déploiement. Le fichier est lu depuis le bucket de sauvegardes. (ex. false) |
| `backup_source` | `"gcs"` | Yes | Laisser sur `gcs` : sur GKE, l'importation lit exclusivement le bucket des sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde : 'sql', 'tar', 'gz', 'tgz', 'tar.gz', 'zip' ou 'auto'. Le format 'auto' le détecte à partir de l'extension de fichier. (par ex., 'sql' ou 'tar') |
| `backup_file` | `"backup.sql"` | Yes | Nom du fichier de sauvegarde à restaurer, dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, pas une URI gs:// : le module construit l'URI lui-même. Téléchargez le fichier dans ce bucket avant d'activer l'importation. Utilisé uniquement lorsque enable_backup_import est à true. (par ex., 'backup.sql', '2024-01-15-dump.sql.gz') |

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

`backup_uri` est ici une variable de câblage de la plateforme et n'est pas utilisée. L'importation lit `backup_file`, un nom de fichier simple dans `gs://gcs-$SERVICE-backups/` (par défaut `backup.sql`), de sorte que `enable_backup_import = true` restaure `gs://gcs-$SERVICE-backups/backup.sql`. Rien ne prépare ce fichier pour Rallly ; consultez la section *Pour aller plus loin*.

#### Étape 2 — Appliquer {#step-2--apply-14}

**Mise à jour**. La planification du CronJob et le paramètre de rétention du job de sauvegarde sont mis à jour. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `Odoo_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"            # a new timestamped export
```

#### Pour aller plus loin {#explore-further-14}

- Téléchargez l'export que vous venez de faire (`gcloud storage cp gs://gcs-$SERVICE-backups/<file> .`) et examinez son contenu.
- **Restauration (lue à partir du code, non exécutée sur ce module).** Une sauvegarde ne s'applique qu'à une base de données **vide** ; sur un site contenant des données, l'import s'arrête et ne modifie rien. Effectuez donc un second déploiement avec d'autres `application_name` et `deploy_application = false`, et copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom du fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis définissez `enable_backup_import = false`.
- Essayez `enable_backup_import = true` avec `backup_file = ""` : le plan échoue.

#### Points de vigilance {#watch-out-for-14}

- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'arrête avec le message *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour.
- `backup_file` est un nom de fichier, et non une URI `gs://`.
- Supprimez votre Job manuel ensuite : `kubectl delete job lab-export-now -n "$NS"`.

#### Rétablir {#revert-14}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** Exécuter vos propres scripts SQL, dans un ordre garanti, sur la base de données de l'application pendant le déploiement.

**Vous allez :** préparer deux scripts dont l'ordre importe · les exécuter en tant qu'utilisateur de l'application · lire les logs du Job prouvant l'ordre.
**Temps :** 20 min · **Coût :** négligeable · **Prérequis / configuration externe :** un bucket GCS que vous créez (Étape 1). Le module accorde au compte de service de la charge de travail un accès en lecture à celui-ci.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Active l'exécution de scripts SQL personnalisés depuis GCS lors de l'initialisation. Utile pour injecter des données initiales (seeding), créer des schémas supplémentaires ou exécuter du DDL personnalisé. (par ex., false) |
| `custom_sql_scripts_bucket` | `""` | Yes | Nom du bucket GCS contenant les scripts SQL personnalisés (sans le préfixe gs://, par ex., 'my-bucket'). Utilisé uniquement lorsque enable_custom_sql_scripts est à true. |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe de chemin dans le bucket GCS pour les scripts SQL (par ex., 'scripts/init/'). Les scripts seront exécutés par ordre alphabétique. Nommez les scripts avec des préfixes numériques pour définir l'ordre (par ex., 001_schema.sql, 002_data.sql). par ex., 'backup.sql'. |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécute les scripts SQL personnalisés en tant qu'utilisateur root de la base de données au lieu de l'utilisateur de l'application. Activez cette option pour les scripts nécessitant des privilèges élevés (par ex., création d'utilisateurs, installation d'extensions). (par ex., false) |

#### Étape 1 — Configurer {#step-1--configure-15}

Préparez deux scripts où `02` échoue s'il s'exécute avant `01` :

```bash
export SQL_BUCKET="<your-bucket>"            # globally unique, e.g. $PROJECT-lab-sql
gcloud storage buckets create "gs://$SQL_BUCKET" --project="$PROJECT" --location="$REGION" --uniform-bucket-level-access
printf 'CREATE TABLE IF NOT EXISTS lab_order_check (id int);\n' > 01-create.sql
printf 'INSERT INTO lab_order_check VALUES (1);\n' > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://$SQL_BUCKET/sql/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "<your-bucket>"   # the bucket you just created
custom_sql_scripts_path     = "sql"             # every .sql under sql/ runs, sorted by name
custom_sql_scripts_use_root = false             # run as the app's own DB user
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Mise à jour** (avertissement sur `enable_custom_sql_scripts`). Une attribution IAM sur le bucket et le Job de scripts sont créés. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Vérifié sur `Odoo_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)" | grep objectViewer
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers
# Found 2 SQL script(s) / 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
# Executing scripts as application user / Cloud SQL Proxy shutdown signal sent
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                 # COMPLETIONS 1/1
```

#### Pour aller plus loin {#explore-further-15}

- Ajoutez `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) et modifiez n'importe quel script pour que le Job soit recréé ; le compteur augmente à chaque exécution car `02` n'est pas idempotent — concevez de vrais scripts pour qu'ils puissent être réexécutés sans risque.
- `custom_sql_scripts_use_root = true` et un script `CREATE EXTENSION IF NOT EXISTS pg_trgm;` montrent quand root est nécessaire.

#### Points de vigilance {#watch-out-for-15}

- Les scripts s'exécutent dans l'ordre des **noms de fichiers** ; préfixez-les avec `01-`, `02-`...
- Les scripts doivent exister avant la mise à jour ; un préfixe manquant fait en sorte que le Job ne trouve rien.

#### Rétablir {#revert-15}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Supprimez ensuite le bucket préparé (la Tâche 6 le liste également) : `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** comprendre l'équilibreur de charge Gateway API derrière lequel Rallly s'exécute déjà, le basculer vers votre propre domaine si vous en avez un, et contrôler son IP statique.

**Vous allez :** inspecter la Gateway, le certificat et la sonde de santé créés par le socle de base · passer éventuellement à votre propre domaine et y pointer l'URL publique de Rallly · comprendre l'effet d'un renommage de l'IP statique.
**Durée :** 30 min · **Coût :** un équilibreur de charge d'application externe global et une IP statique globale — déjà inclus dans le socle de base · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la possibilité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Balises réseau appliquées aux nœuds et pods GKE. Utilisées pour cibler les règles de pare-feu VPC. La balise par défaut 'nfsserver' est requise pour la connectivité NFS lorsque enable_nfs est à true. Ajoutez des balises supplémentaires selon les besoins pour des règles de pare-feu personnalisées (par exemple, ['allow-ingress', 'nfsserver']). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine lui-même les balises de ses machines. |
| `enable_custom_domain` | `true` | **No** | Définissez sur true pour activer la configuration d'un domaine personnalisé via l'API Gateway de Kubernetes avec des certificats SSL. Lorsqu'elle est activée, une passerelle (Gateway) avec une IP statique sera automatiquement provisionnée. (par exemple, false) |
| `application_domains` | `[]` | **No** | Liste des domaines personnalisés pour l'application (par ex., ['app.example.com', 'www.example.com']). Si enable_custom_domain est à true et que cette liste est vide, un domaine nip.io basé sur l'IP statique générée automatiquement sera utilisé pour les tests. |
| `reserve_static_ip` | `true` | Oui | Réserve une IP externe statique pour une configuration de point de terminaison prévisible (true/false). Recommandé pour la production. |
| `static_ip_name` | `""` | **Non** | Nom de l'IP statique réservée. Laissez vide pour la générer automatiquement à partir du préfixe de ressource. |

#### Étape 1 — Configurer {#step-1--configure-16}

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

**Il s'agit des valeurs par défaut de Rallly : le socle fonctionne déjà derrière la passerelle (Gateway)** (tâche 1, étape 3), donc les appliquer ne change rien. Utilisez ce lab pour inspecter la passerelle (Gateway), puis déplacez-la vers votre propre domaine (`application_domains = ["schedule.example.com"]`, puis un enregistrement `A` pointant vers l'IP de la passerelle, et `base_url = "https://schedule.example.com"` du Lab 3 pour que Rallly y construise ses liens et ses callbacks de connexion) ou désactivez-la dans la section *Explore further*.

#### Étape 2 — Appliquer {#step-2--apply-16}

Uniquement si vous définissez un domaine : **Update** (attention : `enable_custom_domain` n'est pas sécurisé pour les mises à jour). La passerelle (Gateway) `$PREFIX-gateway`, le HTTPRoute, `HealthCheckPolicy`, `GCPBackendPolicy` et l'IP globale `$SERVICE-gateway-ip` existent déjà ; un certificat pour votre domaine est ajouté. ~10 minutes, puis jusqu'à une heure pour le certificat.

#### Étape 3 — Vérifier {#step-3--verify-16}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE

# The Gateway health check mirrors liveness_probe (Lab 10)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/status

curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/status"   # 200
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL'   # https://<a-b-c-d>.nip.io
```

Une nouvelle passerelle (Gateway) peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et le certificat prend généralement 10 à 60 minutes. Ne diagnostiquez pas le module pendant cette période. Les enregistrements Rallly ont fonctionné sans la passerelle (`enable_custom_domain = false` dans leurs tfvars), ce chemin est donc prouvé sur `App_GKE`, et non sur Rallly.

#### Pour aller plus loin {#explore-further-16}

- **Confirmez qu'il n'y a pas de deuxième porte.** `kubectl get svc "$SERVICE" -n "$NS"` affiche `ClusterIP`
  avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé sous la forme
  `ClusterIP`, de sorte que rien n'atteint les pods autour d'IAP ou de Cloud Armor. L'élément `NodePort` n'est pas converti
  et ses ports de nœud ne se trouvent pas derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- **Désactivez la passerelle (Gateway)** avec `enable_custom_domain = false` : le Service devient un vrai `LoadBalancer` avec sa propre IP, et `GKE_SERVICE_URL` (et avec lui les `NEXT_PUBLIC_BASE_URL` de Rallly) suit la nouvelle adresse `http://<ip>` lors du prochain démarrage de pod. C'est la configuration avec laquelle l'enregistrement du 2026-09-10 a fonctionné.
- **Renommage d'IP statique (non sécurisé pour les mises à jour) :** `static_ip_name = "lab-gke-ip"` réadresse la passerelle (Gateway) — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat et nouvelle URL publique pour Rallly.

#### Points de vigilance {#watch-out-for-16}

- Modifier l'adresse publique déplace l'URL propre de Rallly avec elle. Les liens de sondage déjà partagés et envoyés par e-mail pointent vers l'ancienne adresse.
- Utilisez la forme **avec tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec points résout également l'adresse mais n'a pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Rétablir {#revert-16}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
base_url             = ""
```

C'est la configuration de base. Si vous avez désactivé la Gateway, le fait de la réactiver crée une nouvelle IP globale,
un nouvel hôte `nip.io` et un nouveau certificat : réexécutez la tâche 1, étape 3 pour actualiser `HOST`, `URL` et `LB_IP`.
Supprimez tout enregistrement DNS que vous avez créé.

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la passerelle · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée réussir.
**Temps :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est dépréciée) ; la passerelle active (`enable_custom_domain = true` du lab 19, ou `enable_cloud_armor = true` du lab 21) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les gardes de la phase de plan de l'étape 2 se déclenchent sans celle-ci.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Active Identity-Aware Proxy (IAP) pour l'authentification et l'autorisation via la Gateway Kubernetes. Nécessite que enable_custom_domain ou enable_cdn soit à true. IAP offre une sécurité de type zero-trust avec l'authentification Google, protégeant votre application avec un contrôle d'accès de niveau entreprise. (par ex., false) |
| `iap_authorized_users` | `[]` | Yes | Liste des e-mails d'utilisateurs autorisés à accéder via IAP (par ex., ['user:alice@example.com', 'serviceAccount:ci@project.iam.gserviceaccount.com']). Les utilisateurs doivent posséder un compte Google. Les comptes de service peuvent être utilisés pour un accès automatisé. |
| `iap_authorized_groups` | `[]` | Yes | Liste des groupes Google autorisés à accéder via IAP (par ex., ['group:engineering@example.com']). L'utilisation de groupes simplifie la gestion des accès. Au moins l'un des paramètres iap_authorized_users ou iap_authorized_groups doit être spécifié lorsque IAP est activé. |
| `iap_oauth_client_id` | `""` | Yes | ID client OAuth pour IAP. Obligatoire lorsque enable_iap est à true. Créez-le dans Google Cloud Console > APIs & Services > Credentials. |
| `iap_oauth_client_secret` | `""` | Yes | Secret client OAuth pour IAP. Obligatoire lorsque enable_iap est à true. Créez-le dans Google Cloud Console > APIs & Services > Credentials. |
| `iap_support_email` | `""` | Yes | Adresse e-mail du support affichée sur l'écran de consentement OAuth lorsque les utilisateurs sont redirigés pour s'authentifier via IAP. Obligatoire lorsque enable_iap là à true. Doit être une adresse e-mail valide ou une adresse de groupe Google. (par ex., 'help@example.com') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services → OAuth consent screen** (APIs et services → Écran de consentement OAuth) : configurez-le (type *Internal* (Interne) si votre projet se trouve dans une organisation, sinon *External* (Externe)), avec votre e-mail de support.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID** (APIs et services → Identifiants → Créer des identifiants → ID client OAuth), type **Web application** (Application Web). Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant par le nouvel ID client).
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

Testez d'abord **sans** l'ID/le secret client : le plan échoue avec le message *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* (Lorsque enable_iap est vrai, iap_oauth_client_id et iap_oauth_client_secret doivent tous deux être fournis. Sans identifiants, l'IAP est désactivée silencieusement et l'application est exposée sans authentification.) — ainsi que la vérification associée pour une identité autorisée. Renseignez-les ensuite et cliquez sur **Update** (Mettre à jour). Comptez environ 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-17}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous accédez à Rallly. Un utilisateur ne figurant pas sur la liste voit une page d'accès refusé d'IAP.

#### Pour aller plus loin {#explore-further-17}

- **L'IAP bloque également les participants aux sondages.** Toute personne ouvrant un lien de sondage doit passer l'IAP, ce qui rend l'IAP adapté à un Rallly interne, et non à un outil dont les sondages sont destinés à des personnes extérieures à votre organisation.
- Essayez `enable_cdn = true` avec l'IAP activée : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."* (Cloud CDN et IAP ne peuvent pas être activés ensemble.)

#### Points de vigilance {#watch-out-for-17}

- L'IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est activée, un service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de seconde adresse (voir le lab 19 *Pour aller plus loin*) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière l'IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il donne donc également accès aux autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée lors du plan plutôt que de bloquer tout le monde.

#### Rétablir {#revert-17}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` à `https://$HOST/api/status` renvoie à nouveau 200. Supprimez le client OAuth dans la Console si vous n'en avez plus besoin.

---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément ce que fait `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor (ce qui active la Gateway avec un certificat `nip.io` même sans le lab 19) · trouver la politique associée au service backend de la Gateway · observer le passage de 200 à 403 des sondes SQLi/XSS · activer le CDN hors bande.
**Durée :** 35 min (propagation des règles ~5–10 min) · **Coût :** une politique Cloud Armor (frais mensuels + par règle) et le répartiteur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Crée la politique `<SERVICE>-waf-policy` (SQLi, XSS, LFI, RCE aux priorités 1000–1003 ; blocage basé sur le débit de 500 req/min par IP à 2000 ; autorisation par défaut) et l'associe via `GCPBackendPolicy`. Active la Gateway. Requiert `service_type = "LoadBalancer"` ou `enable_custom_domain` (vérification au moment du plan). |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR admin. IP autorisées pour l'accès privilégié. (ex. : ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours sa propre `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune politique n'est associée. |
| `enable_cdn` | `false` | Yes | Défini sur true pour activer Cloud CDN via GCPBackendPolicy pour une diffusion de contenu plus rapide à l'échelle mondiale. Configure automatiquement la Gateway API avec les paramètres CDN. (par ex., false) |

#### Étape 1 — Configurer {#step-1--configure-17}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-17}

**Update** (avertissement : `enable_cloud_armor` ne supporte pas les mises à jour). Si la Gateway n'était pas déjà active (Lab 19 annulé), elle est créée maintenant avec un certificat `nip.io`, et l'IP du LB régional est libérée. ~10 minutes, plus le temps d'obtention du certificat.

#### Étape 3 — Vérifier {#step-3--verify-18}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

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

#### Pour aller plus loin {#explore-further-18}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/status"; done | sort | uniq -c`) — dès que la règle basée sur le taux se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles WAF.

#### Points de vigilance {#watch-out-for-18}

- Les règles prennent **5 à 10 minutes** pour se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de politique — seule la politique propre du module est toujours associée.
- Armor ne protège que la Gateway. Une IP L4 externe restante sur le Service (section *Pour aller plus loin* du Lab 19) n'est pas protégée.
- Un paramètre CDN ajouté hors bande est géré par le contrôleur de Gateway de GKE, qui peut le réinitialiser lors de la réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-18}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La stratégie est détachée et supprimée. La passerelle reste, car `enable_custom_domain` est activé dans le socle.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module construit — ou refuse honnêtement de construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Temps :** 15 min · **Coût :** volume de Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, le déployeur a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. La journalisation d'audit ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Crée un périmètre standard avec des niveaux d'accès pour le VPC, les IP administratives, IAP et CI/CD. Ignore avec un avertissement (et signale `vpc_sc_enabled = false`) lorsqu'aucune organisation n'est trouvée, que `admin_ip_ranges` est vide ou que le déployeur manque de permissions. |
| `vpc_cidr_ranges` | `[]` | Oui | CIDR VPC pour le niveau d'accès réseau ; vide = découvert (valeur de repli `10.0.0.0/8`). |
| `vpc_sc_dry_run` | `true` | Oui | Journaliser les violations sans les bloquer. Conserver `true` jusqu'à ce que les journaux soient propres. |
| `organization_id` | `""` | Oui | Nécessaire pour les projets imbriqués dans un dossier ; découvert automatiquement sinon. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud (Cloud Audit Logs) détaillés pour tous les services GCP pris en charge dans le projet. Capture les événements DATA_READ, DATA_WRITE et ADMIN_READ en plus de l'événement ADMIN_WRITE par défaut. Recommandé pour les environnements sensibles en matière de conformité. Augmente le volume des journaux et les coûts de stockage Cloud Logging associés. |

#### Étape 1 — Configurer {#step-1--configure-18}

```hcl
enable_audit_logging = true
# Only in a bring-your-own project inside an organisation:
# enable_vpc_sc    = true
# vpc_sc_dry_run   = true
# admin_ip_ranges  = ["<your-ip>/32"]     # Group 21 field; required for VPC-SC
# organization_id  = "<your-org-id>"      # if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-18}

**Mise à jour** (avertissement sur `enable_audit_logging`). ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-19}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

curl -s "$URL/" >/dev/null     # generate a secret read on the next pod start, or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-19}

- Dans **IAM et administration → Journaux d'audit**, consultez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violations avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-19}

- Les configurations d'audit sont **à l'échelle du projet** : elles affectent la journalisation (et le coût) pour chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux en mode simulation (dry-run) peut bloquer simultanément les récupérations d'images, le proxy Cloud SQL et les lectures Secret Manager.

#### Rétablir {#revert-19}

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — contrôleur, pods, autoscaler, budget de perturbation et volumes :

   ```bash
   kubectl get deploy,sts,pods,hpa,pdb,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory per container
   ```

2. **Mettez à l'échelle (scale)** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail et le HPA, de sorte que la mise à l'échelle est une modification de configuration, pas un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou le nouvel apply suivant). Le HPA ne réduit jamais la mise à l'échelle en dessous de 1 réplica, donc `min_instance_count = 0` ne met pas l'application en veille ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettez à jour la version de l'application** en modifiant `application_version` via **Update** sur la page de détails du déploiement ; une nouvelle image est buildée et les pods sont remplacés lors d'une mise à jour continue (rolling update) (une courte interruption uniquement si vous avez activé NFS, Lab 13).

4. **Redémarrez les pods** pour prendre en compte les secrets renouvelés ou une image repoussée :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # init jobs, db-export, your cron jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Relancez un job de configuration de base de données** (par exemple après un changement manuel de mot de passe) en le recréant à partir de sa définition :

   ```bash
   kubectl get job "$SERVICE-db-create" -n "$NS" -o json \
     | python3 -c "import json,sys; j=json.load(sys.stdin); m=j['metadata']; [m.pop(k,None) for k in ('uid','resourceVersion','creationTimestamp','managedFields','ownerReferences')]; m['name']+='-rerun'; s=j['spec']; s.pop('selector',None); s['template']['metadata'].get('labels',{}).pop('controller-uid',None); s['template']['metadata'].get('labels',{}).pop('batch.kubernetes.io/controller-uid',None); j.pop('status',None); print(json.dumps(j))" \
     | kubectl apply -f -
   kubectl logs -n "$NS" job/"$SERVICE"-db-create-rerun --all-containers | tail -5
   kubectl delete job "$SERVICE-db-create-rerun" -n "$NS"
   ```

7. **Inspectez la base de données** — l'instance partagée utilise une adresse IP privée, vérifiez-la donc du point de vue de l'application elle-même plutôt qu'en vous connectant depuis votre poste de travail :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=200 | grep -i prisma | tail -5   # migrations and connection errors
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Rallly (Next.js) output
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="rallly"` pour l'application uniquement, ou `severity>=ERROR` pour les échecs.

2. **Surveillance** — avec `support_users` configuré (Lab 2), ouvrez **Monitoring → Dashboards → App_GKE Application - GKE Dashboard**, et consultez **Alerting → Policies** (utilisation du processeur et de la mémoire, ainsi que votre alerte du Lab 10) et **Uptime checks** (tests de disponibilité, Lab 10). La page **Kubernetes Engine → Workloads** indique l'utilisation du processeur et de la mémoire ainsi que le nombre de redémarrages par pod.

3. **Vue de l'équilibreur de charge** — une fois la Gateway active (labs 19 à 21), **Network services → Load balancing** affiche le taux de requête, la latence et l'état des serveurs backend, et les décisions de Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les modes de défaillance observés lorsque ce module a été testé groupe par groupe sur un projet réel.

- **L'apply a réussi mais il n'y a pas de charge de travail (pas d'espace de noms, pas de pods).** Le module découvre le cluster et lit son état en empruntant l'identité de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture de l'état échoue. Les versions précédentes considéraient cela comme « pas de cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan** avec le message *"Cluster '…' was discovered … but its status could not be read"* (Le cluster '…' a été découvert… mais son état n'a pas pu être lu) et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'autorisation d'emprunt d'identité ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` est un **arrêt par la sonde** (probe kill), et non un manque de mémoire (out-of-memory, qui signale `OOMKilled`). Vérifiez que le chemin de la sonde renvoie un 200 littéral au niveau du pod (tâche 2, étape 3).
- **Rallly affiche une erreur lorsque vous créez ou ouvrez un sondage, ou le journal indique Prisma `P1000`/`P1001` :** confirmez que le sidecar `cloud-sql-proxy` est en cours d'exécution (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que les jobs `db-create`/`db-init` ont réussi et que `$PREFIX-secrets` existe. Si la segmentation réseau est activée (Lab 6), vérifiez la règle Cloud SQL de la NetworkPolicy. Après une rotation de mot de passe, redémarrez les pods (Lab 16).
- **Le job d'initialisation a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` renvoie `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est imputé au budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de s'exécuter silencieusement en arrière-plan.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (un ResourceQuota d'espace de noms ; ce module n'en expose pas sur son formulaire), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (veuillez patienter), ou `FailedScaleUp` (quota CPU du projet — réduisez les autres applications). Un PVC `Pending` sur SSD indique souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La Gateway renvoie 503 / 404 / pas de TLS :** patientez 5 à 15 minutes après `PROGRAMMED` et jusqu'une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du pod — la vérification de santé de la Gateway nécessite un `200` littéral, tandis que kubelet accepte les redirections. `gcloud compute backend-services get-health` affichant `EMPTY` n'est pas instructif ; fiez-vous à la réponse HTTP passant par l'équilibreur de charge.
- **Un paramètre a été « appliqué » mais rien n'a changé :** vérifiez la section *Watch out for* du lab — `application_display_name`, `description`, le groupe Redis (désactivé par épinglage), `service_annotations`/`service_labels` (uniquement à la création), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (inactifs sur un socle) et les clés d'objet mal orthographiées (ignorées silencieusement).
- **La mise à jour du StatefulSet échoue avec l'erreur "Missing Resource Identity After Update" :** un bug du fournisseur. Relancez **Update** sans modification ; lors des tests, la deuxième exécution a fonctionné dans les deux cas.
- **La construction ou la mise en miroir de l'image a échoué :** consultez **Cloud Build → History** ; la charge de travail conserve son image précédente.
- **Erreurs 403 / d'autorisation provenant de l'application :** le pod s'exécute en tant que compte de service (SA) Kubernetes lié via Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce SA `secretAccessor` (le module le fait pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône **Trash** (**Delete**). Delete lance `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé : la charge de travail et l'espace de noms Kubernetes, la base de données et l'utilisateur, les secrets Secret Manager, les buckets GCS, les jobs Kubernetes, la passerelle et les adresses IP statiques, la règle Cloud Armor et les objets de surveillance. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, le Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne sont pas supprimées ici.

**Ce que laissent les labs de fonctionnalités — supprimez-les vous-même :**

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées/inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 18 | Votre bucket SQL étagé | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les chez votre fournisseur DNS |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** (APIs et services > Identifiants) |
| Lab 21 | CDN activé hors bande | Supprimé avec le service backend lors de la suppression de la Gateway |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; politique de projet | Partagé avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

Une adresse IP statique ou une adresse VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son répartiteur de charge ; si une suppression échoue sur une adresse encore utilisée, patientez et réessayez.

---

### Notes spécifiques à Rallly pour les tâches 3 à 6 {#rallly-specific-notes-for-tasks-36}

- **Mise à niveau de Rallly.** Épinglez `application_version` à un tag de version (Lab 3). L'image est re-buildée à partir de ce tag et `./docker-start.sh` applique les migrations Prisma au démarrage du nouveau pod. Effectuez d'abord un export (Lab 17) : une migration ne peut pas être annulée par un retour arrière (rollback) de l'image.
- **Les secrets Rallly ne sont pas faits pour la rotation.** `SECRET_PASSWORD` et `NEXTAUTH_SECRET` signent les sessions et les jetons ; les remplacer déconnecte tout le monde (tâche 2, étape 5). `SMTP_PWD` est votre mot de passe de messagerie — modifiez-le via `smtp_password` (Lab 5).
- **Pod Ready mais la Gateway renvoie une erreur 503.** Le chemin de vivacité ne répond plus par un 200 littéral — vérifiez `liveness_probe` (Lab 10) et le `HealthCheckPolicy`.
- **Le pod n'est jamais Ready.** Lisez d'abord le journal du pod. Le point d'entrée affiche l'hôte de la base de données et `NEXT_PUBLIC_BASE_URL` avant de passer la main ; une erreur de connexion Prisma après cette ligne pointe vers le sidecar proxy ou le job `db-init` (un message d'authentification signifie que le mot de passe du rôle et le secret ne correspondent pas — relancez le job, tâche 3, étape 6). `OOMKilled` signifie que `memory_limit` est trop bas.
- **Les liens de sondage ou de connexion pointent vers le mauvais hôte.** `NEXT_PUBLIC_BASE_URL` provient de `GKE_SERVICE_URL`, sauf si `base_url` est défini, et est lu au démarrage du pod. Une fois l'adresse publique modifiée (Lab 19), redémarrez le pod ou définissez `base_url`. S'il affiche un jour `http://localhost:3000`, le sentinelle n'a pas été résolu — le défaut du 2026-09-10.
- **Personne ne peut se connecter.** Rallly connecte les utilisateurs via un code envoyé par e-mail. Par conséquent, un SMTP manquant ou défectueux bloque tous les comptes, administrateurs compris. Réparez le SMTP (Lab 5) ; les sondages d'invités continuent de fonctionner entre-temps. Si la messagerie fonctionne, vérifiez que l'adresse possède un compte : l'inscription est fermée par défaut (Lab 3).
- **Suppression (Tear-down).** La suppression du déploiement supprime la base de données de Rallly — tous les sondages, votes et utilisateurs. Effectuez d'abord un export (Lab 17).

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface utilisateur. Ne pas modifier sauf en cas de personnalisation du module. (par exemple, "Rallly: Deploy Rallly open data platform on Google Kubernetes Engine with managed PostgreSQL, Cloud Storage integration, and automated migrations.") |
| `module_documentation` | see `variables.tf` | **Non** | URL pointant vers la documentation externe de ce module. Affiché dans l'UI de la plateforme comme référence d'aide. Métadonnées uniquement. (ex. 'https://docs.radmodules.dev/docs/modules/Rallly_GKE') |
| `module_dependency` | `["Services_GCP"]` | **Non** | Répertorie les autres modules de la plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre de déploiement. Métadonnées uniquement (par ex. ['Services_GCP']). |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. (ex. : ["Cloud Run", "Cloud SQL (PostgreSQL 15)", "Artifact Registry"]) |
| `credit_cost` | `75` | **No** | Nombre de crédits de la plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. (p. ex., 100) |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si le paramètre est défini sur vrai (true), les utilisateurs doivent disposer de suffisamment de crédits pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Définissez sur vrai (true) pour qu'il soit répertorié publiquement dans le catalogue ; faux le restreint aux seuls utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque le paramètre est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. Remplacez cette valeur par un compte de service propre au projet pour les déploiements en production. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `application_description` | `"Rallly Surveys on GKE Autopilot"` | Oui | Brève description de l'application. Cette variable est présente pour la compatibilité des interfaces mais n'est pas transmise à App_GKE — la variable `description` contrôle le champ de description de l'application et prévaut sur le site d'appel de App_GKE. Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_image_source` | `"custom"` | Oui | Source de l'image de conteneur : 'prebuilt' (utiliser une image existante du registre) ou 'custom' (build à partir d'un Dockerfile). (ex. 'prebuilt' ou 'custom') Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_image` | `""` | Oui | Image de conteneur préconstruite (ex. 'nginx:latest', 'us-docker.pkg.dev/cloudrun/container/hello'). Obligatoire lorsque container_image_source='prebuilt' sauf si vous utilisez un application_module. Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_resources` | see `variables.tf` | Oui | Limites de ressources du conteneur. Spécifiez le CPU (ex. '1000m' pour 1 CPU) et la mémoire (ex. '512Mi', '2Gi') Exemple : &#123; cpu_limit = "value", memory_limit = "value", cpu_request = null, mem_request = null }. Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_build_config` | see `variables.tf` | Oui | Configuration de build de conteneur personnalisée. Obligatoire lorsque container_image_source='custom'. Fournissez le chemin ou le contenu du Dockerfile, le contexte de build et des arguments de build optionnels. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", dockerfile_content = null, context_path = ".", build_args = &#123;, artifact_repo_name = null, artifact_repo_name = null, artifact_repo_name = null }, artifact_repo_name = null }. Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `network_name` | `""` | Oui | Nom du réseau VPC à utiliser pour ce déploiement. Laissez vide pour découvrir automatiquement un unique réseau géré par Services_GCP. Requis lorsqu'il existe plus d'un réseau géré par Services_GCP dans le projet. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_multi_cluster_service` | `false` | Oui | Active les services multi-clusters (Multi-Cluster Services - MCS) en créant un ServiceExport pour l'application. Permet de consommer le service depuis d'autres clusters GKE du même parc (fleet). Nécessite l'activation de la fonctionnalité GKE Hub Multi-Cluster Services sur le cluster. Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Sélection du cluster. Stratégie de choix du cluster cible (par ex. 'explicit', 'round-robin' ou 'primary'). Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_resource_quota` | `false` | Oui | Crée un ResourceQuota Kubernetes dans l'espace de noms de l'application, limitant le total de CPU, de mémoire et le nombre d'objets que l'application peut consommer. Empêche une charge de travail unique de monopoliser les ressources du cluster dans les environnements partagés. Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_cpu_requests` | `""` | Oui | Total des requêtes de CPU autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota de requêtes de CPU. Utilisé uniquement lorsque enable__resource_quota est à true. Accepte la notation de quantité de CPU Kubernetes. (ex. : '4', '4000m') Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_cpu_limits` | `""` | Oui | Total des limites de CPU autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota de limites de CPU. Utilisé uniquement lorsque enable__resource_quota est à true. Doit être supérieur ou égal à quota_cpu_requests. (ex. : '8', '8000m') Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_memory_requests` | `""` | Oui | Total des requêtes de mémoire autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota de requêtes de mémoire. Utilisé uniquement lorsque enable_resource_quota est à true. Accepte la notation de quantité de mémoire Kubernetes. (ex. : '4Gi', '8192Mi') Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_memory_limits` | `""` | Oui | Total des limites de mémoire autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota de limites de mémoire. Utilisé uniquement lorsque enable_resource_quota est à true. Doit être supérieur ou égal à quota_memory_requests. (ex. : '8Gi', '16384Mi') Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pods` | `""` | Oui | Nombre maximal de pods autorisés dans l'espace de noms. Laissez vide pour ne pas appliquer de quota sur le nombre de pods. Utilisé uniquement lorsque enable_resource_quota est défini sur true. (par ex. '20') Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_services` | `""` | Oui | Nombre maximal de Services Kubernetes autorisés dans l'espace de noms. Laissez vide pour ne pas appliquer de quota sur le nombre de services. Utilisé uniquement lorsque enable_resource_quota est défini sur true. (par ex. '10') Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pvcs` | `""` | Oui | Nombre maximal de PersistentVolumeClaims autorisés dans l'espace de noms. Laissez vide pour ne pas appliquer de quota sur le nombre de PVC. Utilisé uniquement lorsque enable_resource_quota est défini sur true et que workload_type est défini sur 'StatefulSet'. (par ex. '5') Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **Non** | Plage CIDR pour le sous-réseau GKE intégré créé lorsqu'un VPC Services_GCP existe mais qu'aucun cluster GKE n'est présent. Ne doit pas chevaucher d'autres sous-réseaux du VPC. Chaque déploiement App_GKE partageant le même VPC doit utiliser un CIDR distinct. (par ex. '10.201.0.0/24') Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `application_database_name` | `"ralllydb"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL. Injecté dans l'application en tant que variable d'environnement DB_NAME. Utilisé uniquement lorsque database_type n'est pas 'NONE'. (ex. 'app_db', 'crm_production') Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. REMARQUE : cette valeur ne nomme PAS la base de données. Les deux modules socles dérivent le vrai nom de la base de données du NOM DE SERVICE seul (database_name_full, les tirets étant remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservée pour la compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"ralllyuser"` | Oui | Nom d'utilisateur de l'utilisateur de base de données créé pour l'application. Injecté dans l'application en tant que variable d'environnement DB_USER. Utilisé uniquement lorsque database_type n'est pas 'NONE'. (ex. 'app_user', 'crm_svc') Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux modules socles dérivent le vrai utilisateur du NOM DE SERVICE seul (database_user_full, les tirets étant remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé pour la compatibilité et INERT : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `explicit_secret_values` | `{}` | Oui | Valeurs sensibles brutes à injecter directement dans les Secrets Kubernetes, en contournant les lectures de sources de données Secret Manager. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `scripts_dir` | `""` | Oui | Chemin d'accès au répertoire contenant les scripts d'initialisation et utilitaires. Par défaut, utilise le répertoire de scripts intégré au module si laissé vide. À surcharger lors de la fourniture de scripts personnalisés depuis un module wrapper. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `backup_uri` | `""` | **Non** | Non utilisé : l'import lit backup_file, un nom de fichier brut dans le bucket de sauvegardes. Modifier cette valeur ne change rien ; elle est conservée pour que les configurations existantes puissent toujours être analysées. |
| `application_module` | `""` | Yes | Sélectionnez un module d'application préconfiguré pour une configuration automatique. Laissez vide ou à null pour une configuration manuelle. Lors de l'utilisation d'un module, l'image de conteneur, le port, le type de base de données, les limites de ressources et d'autres paramètres sont configurés automatiquement. Vous pouvez toujours remplacer n'importe quelle valeur de module en définissant explicitement la variable correspondante. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `impersonation_service_account` | `""` | Oui | Adresse e-mail du compte de service dont il faut emprunter l'identité lors de l'appel des API GCP à partir de scripts shell (scripts de découverte, mise en miroir des images, configuration NFS, etc.). Requis pour les déploiements inter-projets où l'exécuteur Terraform ne dispose pas de permissions directes sur le projet. Laissez vide pour utiliser les propres identifiants de l'exécuteur (par ex. 'deployer@my-project.iam.gserviceaccount.com'). |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend la fin du job de configuration de la base de données (db-create) avant d'avorter, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de rester suspendu jusqu'à l'expiration du délai d'attente global du build. Définissez-le au moins sur la durée d'exécution propre du job augmentée d'une marge. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Nom du volume Kubernetes pour le montage. |
| `prereq_subnet_cidr_override` | `""` | **No** (Non) | Remplacement du sous-réseau VPC intégré. Intégré (inline) uniquement. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reprend la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc sa modification n'a aucun effet ici. Valeur par défaut : une liste vide, ce qui restitue exactement le Service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré (inline). Intégré (inline) uniquement. |
| `job_active_deadline_seconds` | `3600` | Yes | Budget de temps réel pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB - et non à partir du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, de sorte que le premier job après une période d'inactivité attend qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives backoff_limit. Déclaré ici pour refléter le socle (Foundation) ; main.tf ne le transmet pas, donc la valeur par défaut propre à App_GKE s'applique - le même schéma inerte que job_execution_wait_timeout. |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Identité de déploiement | Acheminez les alertes de surveillance vers des personnes et apposez des libellés d'attribution des coûts sur chaque ressource, puis consultez le tableau de bord et les alertes qui s'affichent |
| Lab 3 — Identité de l'application | Épinglez `application_version`, définissez l'URL publique de Rallly et découvrez quels champs d'identité ce module ignore |
| Lab 4 — Runtime et mise à l'échelle | Mettez Rallly à l'échelle avec le HPA, choisissez entre VPA et HPA, et observez un changement de CPU/mémoire remplacer le pod |
| Lab 5 — Variables d'environnement et secrets | Injectez une configuration en clair et des secrets Secret Manager dans le pod, observez les valeurs ayant l'apparence d'identifiants être déplacées dans un Secret Kubernetes, et donnez à Rallly un compte SMTP fonctionnel |
| Lab 6 — Configuration du backend GKE | Définissez l'affinité de session du Service Kubernetes, la stratégie de déploiement progressif (rollout) et la période de grâce, et verrouillez l'espace de noms avec une NetworkPolicy sans perturber le trafic |
| Lab 7 — StatefulSet / PVC | Convertissez la charge de travail en un StatefulSet avec un disque persistant par pod et **prouvez** la persistance avec un enchaînement écriture-redémarrage-lecture |
| Lab 9 — Fiabilité | Maintenez l'application disponible pendant les mises à niveau des nœuds avec un PodDisruptionBudget et répartissez les réplicas entre les zones |
| Lab 10 — Observabilité | Lisez les sondes `/api/status` de Rallly, comprenez pourquoi le chemin de vivacité doit renvoyer un code 200 littéral pour la Gateway, et ajoutez un test de disponibilité (uptime check) et une alerte personnalisée |
| Lab 11 — Automatisation des charges de travail | Enchaînez vos propres jobs après le job `db-init` de Rallly, ajoutez un CronJob planifié et un service connexe que le pod de Rallly atteint via une URL injectée |
| Lab 12 — CI/CD | Signez l'image pour Binary Authorization et lisez la politique ; parcourez le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — Stockage NFS | Activez le montage NFS partagé (Rallly ne l'utilise pas lui-même) et prouvez que les fichiers qui s'y trouvent survivent à un redémarrage |
| Lab 14 — Cloud Storage | Provisionnez un bucket, montez-le dans le pod avec GCS Fuse, écrivez-y en tant qu'utilisateur applicatif non root et chiffrez-le avec une clé CMEK |
| Lab 15 — Cache Redis | Vérifiez que ce groupe ne change rien sur Rallly : le wrapper désactive Redis |
| Lab 16 — Configuration de la base de données | Découvrez quels paramètres de base de données nomment réellement la base de données de Rallly, lisez ses extensions et effectuez une véritable rotation de mot de passe |
| Lab 17 — Backup & Maintenance | Planifiez le CronJob d'export de la base de données, exécutez une sauvegarde à la demande et voyez quel fichier une restauration lit réellement |
| Lab 18 — Scripts SQL personnalisés | Exécutez vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données Rallly |
| Lab 19 — Accès et réseau | Inspectez l'équilibreur de charge Gateway API derrière lequel Rallly s'exécute déjà, déplacez-le vers votre propre domaine et contrôlez son IP statique |
| Lab 20 — Identity-Aware Proxy | Exigez une connexion Google devant Rallly avec IAP |
| Lab 21 — Cloud Armor et CDN | Attachez un WAF Cloud Armor qui bloque les injections SQL/XSS et limite le débit, et observez ce que `enable_cdn` fait et ne fait pas |
| Lab 22 — Contrôles de service VPC et journalisation d'audit | Activez la journalisation d'audit du projet ; parcourez un périmètre de contrôles de service VPC en mode simulation (dry-run) |
