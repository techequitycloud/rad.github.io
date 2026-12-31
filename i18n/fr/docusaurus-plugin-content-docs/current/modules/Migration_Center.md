---
title: "Migration Center — Environnement de découverte et d'évaluation"
description: "Référence de configuration du module RAD Migration Center sur Google Cloud : variables, architecture, réseau et opérations de jour 2."
---

<!-- translated-from: docs/modules/Migration_Center.md @ 2ea88681 sha256:b77e43242053 -->

# Migration Center — Environnement de découverte et d'évaluation {#migration-center--discovery--assessment-environment}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Migration_Center.png" alt="Migration Center — Discovery & Assessment Environment" style={{maxWidth: "100%", borderRadius: "8px"}} />

Google Cloud Migration Center est la plateforme unifiée et gratuite de Google Cloud dédiée à la *phase d'évaluation* d'une migration vers le cloud. Elle permet de découvrir les charges de travail existantes, de constituer un inventaire précis, d'estimer les coûts d'exécution sur Google Cloud et de planifier les vagues de migration. Ce module déploie un environnement complet et pratique de découverte et d'évaluation Migration Center : il initialise le service Migration Center pour votre projet, enregistre une source de découverte et provisionne un ensemble de charges de travail source d'exemple (un hôte Windows MCDCv6 et des cibles de scan Debian Linux) afin de vous permettre de réaliser une découverte réaliste de bout en bout et de produire un rapport de coût total de possession (TCO).

Il s'agit d'un **module autonome** (standalone) qui ne repose sur aucun socle partagé. Tout ce dont il a besoin (un VPC dédié, des règles de pare-feu, des machines virtuelles d'exemple, un bucket pour les clés SSH et les objets de service Migration Center) est créé directement dans le projet cible. Facultativement, lorsque des identifiants AWS sont fournis, il découvre et importe également un inventaire d'instances EC2 AWS en direct, en plus des résultats des scans Google Cloud.

Ce guide se concentre sur les services cloud provisionnés par le module, ainsi que sur la manière de les explorer et de les utiliser depuis la console Google Cloud, la ligne de commande et l'API REST de Migration Center.

---

## 1. Vue d'ensemble {#1-overview}

Le module associe un ensemble ciblé de services Google Cloud et, en option, d'AWS :

| Fonctionnalité | Service cloud | Remarques |
|---|---|---|
| Service Migration Center | Migration Center (`migrationcenter.googleapis.com`) | Initialisé pour la région choisie ; une source de découverte est enregistrée automatiquement. |
| Hôte MCDCv6 | Compute Engine — VM Windows Server 2022 | Héberge le client de découverte MC (MCDCv6), préinstallé par un script de démarrage ; prêt pour le protocole RDP. |
| Cibles de scan de découverte | Compute Engine — VM Debian 12 Linux | Charges de travail source d'exemple (par défaut : 3) scannées par MCDCv6 via SSH. |
| Stockage des clés SSH | Cloud Storage | Un bucket privé contenant la ressource `lab-ssh-key.pem` générée pour les identifiants SSH de MCDCv6. |
| Réseau | VPC + règles de pare-feu | VPC dédié en mode automatique isolant les VMs du lab ; règles RDP, SSH, ICMP, internes et HTTP. |
| Inventaire EC2 AWS (optionnel) | AWS IAM + EC2 (via le fournisseur/CLI `aws`) | Un utilisateur IAM restreint en lecture seule est créé et utilisé pour interroger EC2 et l'importer dans Migration Center. |

**Points importants à connaître d'emblée :**

- **La région est définitive.** Lorsque Migration Center est initialisé pour la première fois, il associe toutes les données d'évaluation à une seule région Google Cloud. Vous ne pouvez pas la modifier par la suite sans créer un nouveau projet. Le module fige la valeur de `region` (par défaut `us-central1`).
- **Une étape est véritablement manuelle.** La connexion Google (OAuth) de MCDCv6 nécessite une session de navigateur interactive et ne peut pas être automatisée par script. Tout le reste (initialisation du service, enregistrement de la source, machines virtuelles d'exemple, importation AWS optionnelle) est automatisé. Après le déploiement, vous vous connectez en RDP à la VM Windows, terminez la connexion Google, lancez le scan, puis créez des groupes, des préférences et des rapports.
- **AWS est optionnel et transparent quant à son coût.** Laissez `aws_access_key_id` vide pour ignorer complètement AWS ; aucun appel d'API AWS n'est effectué et aucune ressource AWS n'est créée. Lorsque vous fournissez des identifiants, il doit s'agir d'**identifiants d'amorçage dotés de permissions d'écriture IAM** : le module crée un utilisateur IAM dédié et restreint en lecture seule pour EC2 (ainsi qu'une clé d'accès) et exécute la découverte sous cette clé, et non sous vos identifiants d'amorçage. La CLI `aws` doit être disponible dans l'environnement d'exécution pour que l'importation réussisse.
- **Les groupes d'actifs, les ensembles de préférences et les rapports ne sont délibérément pas précréés.** Ils sont construits lors d'exercices pratiques une fois que les données de découverte de MCDCv6 sont arrivées. Les générer avant le scan produirait des résultats vides ou trompeurs.
- **Les objets Migration Center ne sont pas gérés par Terraform.** La source de découverte et les éventuels jobs d'importation sont créés via des appels d'API REST (non suivis dans l'état). Lors de la suppression (destroy), les machines virtuelles, le VPC, le pare-feu et le bucket sont supprimés, mais les objets Migration Center persistent et doivent être nettoyés via la console, l'API ou en supprimant le projet.

---

## 2. Services cloud et exploration {#2-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT`, `REGION` et `ZONE` sont définies. Les noms de ressources suivent le modèle `migcenter-<id>-…`, où `<id>` est le suffixe de déploiement indiqué dans les [Sorties](#5-outputs).

### A. Le service Migration Center {#a-migration-center-service}

Lors de l'apply, le module appelle l'API Migration Center pour initialiser le service pour le projet/la région et enregistrer une source de découverte de type *client de découverte* (discovery client). L'ID de la source (indiqué sous le nom `mc_source_id`) est celui auquel MCDCv6 se lie lors de la connexion, et son nom d'affichage doit correspondre à `mc_discovery_client_name`.

- **Console :** Migration Center → utilisez la sortie `migration_center_url` pour accéder directement à la console de ce projet. Examinez les sections **Data sources**, **Assets**, **Groups**, **Migration preferences** et **Reports**.
- **CLI / REST :**
  ```bash
  TOKEN=$(gcloud auth print-access-token)
  # List discovery sources
  curl -s "https://migrationcenter.googleapis.com/v1/projects/$PROJECT/locations/$REGION/sources" \
    -H "Authorization: Bearer $TOKEN" \
    | jq '.sources[] | {id: (.name|split("/")|last), displayName, type}'
  # List discovered/imported assets
  curl -s "https://migrationcenter.googleapis.com/v1/projects/$PROJECT/locations/$REGION/assets" \
    -H "Authorization: Bearer $TOKEN" \
    | jq '.assets[] | {name: (.name|split("/")|last), os: .machineDetails.guestOsDetails.osName}'
  ```

### B. L'hôte MCDCv6 (VM Windows) {#b-the-mcdcv6-host-windows-vm}

La VM Windows Server 2022 (`migcenter-<id>-winvm01`) est la station de travail interactive. Un script de démarrage PowerShell s'exécute une seule fois au premier démarrage et effectue les opérations suivantes : création de l'utilisateur local `migrationcenter` (mot de passe RDP `m1grat10nc#nt#r`), activation du protocole RDP, installation de Google Chrome (nécessaire pour le flux OAuth de MCDCv6), installation silencieuse de MCDCv6 et pré-chargement d'un fichier zip d'exemple d'importation CSV AWS dans le dossier Téléchargements (Downloads) de l'utilisateur `migrationcenter`.

- **Console :** Compute Engine → VM instances (Instances de VM) → sélectionnez la VM Windows. Utilisez l'IP externe (sortie `windows_vm_external_ip`) avec un client RDP.
- **CLI :**
  ```bash
  gcloud compute instances describe migcenter-<id>-winvm01 --zone "$ZONE" --project "$PROJECT" \
    --format="value(networkInterfaces[0].accessConfigs[0].natIP)"
  # Watch the startup script (Chrome/MCDCv6 install) progress:
  gcloud compute instances get-serial-port-output migcenter-<id>-winvm01 \
    --zone "$ZONE" --project "$PROJECT" | grep -Ei "mcdc|chrome|lab setup"
  ```

Les identifiants RDP sont **Nom d'utilisateur : `migrationcenter`  Mot de passe : `m1grat10nc#nt#r`** (écrits en dur pour simplifier le lab ; également affichés dans la description de la sortie `windows_vm_external_ip`).

### C. Les cibles de scan de découverte (VMs Linux) {#c-the-discovery-scan-targets-linux-vms}

Les VMs Debian 12 Linux (`migcenter-<id>-linvm-1…N`) constituent les charges de travail source d'exemple que MCDCv6 scanne via SSH. Chaque VM dispose de l'utilisateur de système d'exploitation `migrationcenter` autorisé avec la clé publique SSH générée (injectée à la fois via les métadonnées de l'instance et un script de démarrage). MCDCv6 les joint via leurs IP internes ; la sortie `linux_vm_internal_ips` vous fournit les valeurs pour configurer la plage de balayage IP de MCDCv6.

- **Console :** Compute Engine → VM instances (Instances de VM) → filtrez sur `linvm`.
- **CLI :**
  ```bash
  gcloud compute instances list --filter="name~migcenter AND name~linvm" --project "$PROJECT" \
    --format="table(name, zone, status, networkInterfaces[0].networkIP)"
  # Optional: verify SSH manually with the generated key
  gcloud storage cp "gs://migcenter-<id>-mc-keys/lab-ssh-key.pem" ./lab-ssh-key.pem --project "$PROJECT"
  chmod 600 ./lab-ssh-key.pem
  ssh -i ./lab-ssh-key.pem migrationcenter@<linux-vm-internal-ip>
  ```

### D. Stockage des clés SSH (Cloud Storage) {#d-ssh-key-storage-cloud-storage}

Une paire de clés RSA de 4096 bits est générée au moment du déploiement. La clé publique est placée sur chaque VM Linux ; la clé privée est importée en tant que `lab-ssh-key.pem` dans un bucket privé (`migcenter-<id>-mc-keys`) doté d'un accès uniforme au niveau du bucket. Pendant le lab, vous téléchargez cette clé et la chargez dans MCDCv6 en tant qu'identifiant SSH `Lab-key` (nom d'utilisateur `migrationcenter`).

- **Console :** Cloud Storage → Buckets → le bucket `migcenter-<id>-mc-keys`.
- **CLI :**
  ```bash
  gcloud storage ls "gs://migcenter-<id>-mc-keys/" --project "$PROJECT"
  ```

La clé privée est stockée en tant que valeur sensible dans l'état Terraform. Restreignez l'accès au backend d'état et au bucket, et faites pivoter la clé après la session si nécessaire.

### E. Inventaire de la source AWS (optionnel) {#e-aws-source-inventory-optional}

Lorsque `aws_access_key_id` est fourni, le module provisionne un utilisateur IAM AWS restreint (`mc-ec2-discovery-<id>`) doté d'une politique n'autorisant que `ec2:DescribeInstances`, `ec2:DescribeInstanceTypes` et `ec2:DescribeVolumes`, puis génère une clé d'accès pour celui-ci. La découverte s'exécute sous cette clé restreinte : elle interroge EC2 dans `aws_region`, génère des fichiers CSV au format Migration Center (`vmInfo`, `diskInfo`, `tagInfo` et un fichier vide `perfInfo`), puis crée, importe, valide et exécute un job d'importation sur la source de découverte. L'utilisateur IAM, la politique et la clé sont supprimés lors du destroy.

- **Console (GCP) :** Migration Center → Data sources → le job d'importation ; les instances EC2 importées apparaissent sous Assets.
- **Console (AWS) :** IAM → Users (Utilisateurs) → `mc-ec2-discovery-<id>`.
- **CLI :**
  ```bash
  # GCP: list import jobs
  curl -s "https://migrationcenter.googleapis.com/v1/projects/$PROJECT/locations/$REGION/importJobs" \
    -H "Authorization: Bearer $(gcloud auth print-access-token)" \
    | jq '.importJobs[] | {displayName, state}'
  # AWS: confirm the scoped user exists (using your own AWS credentials)
  aws iam list-attached-user-policies --user-name mc-ec2-discovery-<id>
  ```

L'ARN de l'utilisateur IAM restreint est indiqué sous la forme `aws_iam_user_arn` (null lorsqu'AWS est désactivé).

### F. VPC et pare-feu {#f-vpc--firewall}

Un VPC dédié en mode automatique (`migcenter-<id>-vpc`) isole le lab. Le mode automatique crée un sous-réseau par région à partir de la plage `10.128.0.0/9`, de sorte que toutes les VMs du lab d'une même région peuvent communiquer entre elles via la plage interne (ce qui permet à MCDCv6 de scanner les cibles Linux).

- **Console :** VPC network (Réseau VPC) → VPC networks / Firewall.
- **CLI :**
  ```bash
  gcloud compute networks list --filter="name~migcenter" --project "$PROJECT"
  gcloud compute firewall-rules list --filter="network~migcenter" --project "$PROJECT" \
    --format="table(name, direction, sourceRanges.list(), allowed[].map().firewall_rule().list())"
  ```

Les règles de pare-feu créées sont les suivantes : `allow-internal` (tous les protocoles dans la plage du VPC), `allow-ssh` (TCP 22), `allow-rdp` (TCP 3389), `allow-icmp` et `allow-http` (TCP 80/443 vers les instances étiquetées `windows-vm`, pour l'accès sortant de MCDCv6 vers les API Google et OAuth). Les quatre premières règles peuvent être masquées avec `create_default_firewall_rules = false` si elles existent déjà sur le réseau cible.

---

## 3. Comportement {#3-behaviour}

**Ce qui est provisionné lors de l'apply.** Le module active les API requises, crée le VPC en mode automatique et les règles de pare-feu, génère la paire de clés RSA et importe la clé privée dans un bucket Cloud Storage, déploie l'hôte Windows MCDCv6 et les cibles de scan Debian Linux, puis initialise le service Migration Center pour la région et enregistre la source de découverte. Si des identifiants AWS sont fournis, il crée en outre l'utilisateur IAM restreint et exécute l'importation EC2. Le provisionnement Terraform est rapide (environ 5 à 8 minutes) ; le script de démarrage Windows (installation de Chrome et de MCDCv6) s'exécute en arrière-plan et est généralement prêt en 3 à 5 minutes supplémentaires.

**Le flux de travail de découverte et d'évaluation.** Après le déploiement : connectez-vous en RDP à la VM Windows → lancez MCDCv6 → effectuez la connexion Google (la seule étape manuelle) → sélectionnez le projet et saisissez `mc_discovery_client_name` afin que MCDCv6 se lie à la source préenregistrée → chargez `lab-ssh-key.pem` comme identifiant SSH `Lab-key` → configurez une plage de balayage IP couvrant `linux_vm_internal_ips` → lancez la collecte. Les actifs Linux découverts affluent dans Migration Center, s'ajoutant aux éventuels inventaires AWS importés. Vous créez ensuite des groupes d'actifs, des ensembles de préférences de migration et générez un rapport TCO depuis la console (ou l'API REST).

**Agents et collecteurs.** MCDCv6 est l'agent : il effectue un scan au niveau du système d'exploitation invité via SSH et collecte les profils matériels, les détails de l'OS, les logiciels installés, les processus en cours d'exécution, les interfaces réseau et les ports ouverts, tout en transmettant les résultats à la source Migration Center. L'importation CSV (AWS) intègre l'inventaire matériel et les étiquettes (tags), mais aucun détail dynamique du système d'exploitation ; le contraste entre ces deux niveaux de profondeur fait partie de l'apprentissage.

**Suivi manuel.** La connexion OAuth de MCDCv6, la configuration des identifiants SSH, la configuration de la plage de scan et la création des groupes/préférences/rapports sont effectuées par l'utilisateur après le déploiement. Le module s'arrête intentionnellement à « service initialisé, source enregistrée, charges de travail d'exemple prêtes, AWS importé (si configuré) ».

**Comportement de nettoyage (destroy).** La suppression supprime toutes les ressources gérées par Terraform : les machines virtuelles Windows et Linux, le VPC et les règles de pare-feu, ainsi que le bucket Cloud Storage (qui utilise la suppression forcée pour que la ressource de clé soit supprimée avec lui). Lorsque AWS est activé, l'utilisateur IAM restreint, la politique et la clé d'accès sont également supprimés. Les objets Migration Center (la source de découverte, les jobs d'importation et les groupes/préférences/rapports que vous avez créés) ne se trouvent **pas** dans l'état Terraform et persistent après le destroy ; supprimez-les via la console, l'API ou en supprimant le projet. Notez que les API activées le restent après le destroy (afin de ne pas perturber un projet partagé).

**Remarques sur l'exécution.** Un scan MCDCv6 unique est un instantané à un moment donné ; les évaluations réelles exécutent MCDCv6 pendant 2 à 4 semaines pour établir un historique d'utilisation permettant un dimensionnement (right-sizing) précis. Pour le lab, un seul scan suffit pour remplir l'inventaire et produire un rapport TCO représentatif.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement.

### Groupe 1 — Projet et emplacement {#group-1--project--location}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. Doit déjà exister ; le compte de service de provisionnement a besoin du rôle Propriétaire (Owner). |
| `region` | `us-central1` | Région pour toutes les ressources. Définit **de manière définitive** la région d'évaluation de Migration Center. |
| `zone` | `us-central1-a` | Zone pour les machines virtuelles Compute Engine (doit se situer dans `region`). |
| `tenant_id` | `demo` | Champ de nommage (namespace) de la plateforme (1 à 20 lettres minuscules, chiffres, tirets). Accepté par le formulaire mais **non utilisé par ce module** — chaque nom de ressource est dérivé de l'ID de déploiement (`migcenter-<id>-…`), de sorte que sa modification n'a aucun effet sur ce qui est créé. |

### Groupe 2 — Réseau {#group-2--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_vpc` | `true` | Crée un VPC dédié en mode automatique pour le lab. Définissez `false` pour utiliser un réseau existant nommé `migcenter-<id>-vpc`. |
| `create_default_firewall_rules` | `true` | Crée les quatre règles standard (allow-internal, allow-ssh, allow-rdp, allow-icmp). Définissez `false` si elles existent déjà sur le réseau cible. |
| `internal_traffic_cidr` | `10.128.0.0/9` | Plage source pour la règle allow-internal ; correspond à la plage du sous-réseau en mode automatique. |

### Groupe 3 — Compute Engine {#group-3--compute-engine}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_windows_vm` | `true` | Déploie l'hôte Windows Server 2022 MCDCv6. Le script de démarrage installe automatiquement MCDCv6 et Chrome. |
| `windows_vm_machine_type` | `e2-medium` | Type de machine pour l'hôte Windows (suffisant pour MCDCv6 + Chrome). |
| `windows_vm_boot_disk_size_gb` | `50` | Taille du disque de démarrage Windows. Conservez ≥ 50 Go pour Windows Server 2022 et MCDCv6. |
| `linux_vm_count` | `3` | Nombre de cibles de scan Debian Linux. Définissez `0` pour n'en déployer aucune. |
| `linux_vm_machine_type` | `e2-medium` | Type de machine pour chaque cible Linux. |
| `linux_vm_boot_disk_size_gb` | `20` | Taille du disque de démarrage pour chaque cible Linux. |

### Groupe 7 — Stockage des clés SSH {#group-7--ssh-key-storage}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_ssh_key_bucket` | `true` | Crée un bucket Cloud Storage et y stocke la ressource `lab-ssh-key.pem` générée. Le nom du bucket est affiché dans les sorties pour permettre sa récupération. |

### Groupe 8 — Migration Center {#group-8--migration-center}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialize_migration_center` | `true` | Initialise le service Migration Center et enregistre la source de découverte. Définissez `false` pour provisionner uniquement les VMs/le VPC/le bucket. |
| `mc_discovery_client_name` | `mc-discovery-client` | Nom d'affichage de la source de découverte. Doit être saisi **mot pour mot** dans MCDCv6 lors de la connexion, sous peine d'envoyer les résultats du scan vers une source non enregistrée. |
| `aws_access_key_id` | `""` | ID de clé d'accès AWS d'amorçage doté de permissions d'**écriture IAM**. Laissez vide pour ignorer complètement AWS. Lorsqu'il est défini, le module crée un utilisateur IAM restreint en lecture seule pour EC2 et importe l'inventaire EC2 en direct. (sensible) |
| `aws_secret_access_key` | `""` | Clé d'accès secrète AWS d'amorçage correspondant à l'ID de clé d'accès ci-dessus. (sensible) |
| `aws_region` | `us-east-1` | Région AWS à partir de laquelle découvrir les instances EC2. Consultée uniquement lorsque des identifiants AWS sont fournis. |

---

## 5. Sorties {#5-outputs}

| Sortie | Description |
|---|---|
| `deployment_id` | Le suffixe de déploiement intégré dans tous les noms de ressources. |
| `project_id` | Projet Google Cloud cible. |
| `windows_vm_name` | Nom de l'hôte Windows MCDCv6 (null lorsqu'il n'est pas créé). |
| `windows_vm_external_ip` | IP externe pour le protocole RDP. Nom d'utilisateur `migrationcenter`, mot de passe `m1grat10nc#nt#r`. |
| `linux_vm_names` | Noms des cibles de scan Debian Linux. |
| `linux_vm_internal_ips` | Adresses IP internes des cibles Linux — utilisez-les pour configurer la plage de balayage IP de MCDCv6. |
| `ssh_key_bucket_name` | Bucket Cloud Storage contenant `lab-ssh-key.pem` (null lorsqu'il n'est pas créé). |
| `ssh_key_user` | Nom d'utilisateur Linux pour les identifiants SSH (`migrationcenter`). |
| `mc_discovery_client_name` | Nom à saisir dans MCDCv6 lors de la connexion (doit correspondre exactement). |
| `migration_center_url` | URL directe vers la console Migration Center de ce projet. |
| `mc_source_id` | ID de la source de découverte enregistrée (null lorsque l'initialisation est désactivée). |
| `vpc_name` | Nom du réseau VPC du lab. |
| `aws_iam_user_arn` | ARN de l'utilisateur IAM restreint en lecture seule pour EC2 (null lorsque l'intégration AWS est désactivée). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `region` | défini une fois, correctement | Critique | La région d'évaluation de Migration Center est définitive. Pour la modifier, vous devez utiliser un nouveau projet — toutes les données d'évaluation sont liées à la région. |
| `mc_discovery_client_name` | le faire correspondre dans MCDCv6 | Élevé | La valeur doit être saisie mot pour mot (sensible à la casse) dans MCDCv6 lors de la connexion. Une non-correspondance crée une seconde source non enregistrée et les résultats du scan n'atteignent jamais la source attendue. |
| `aws_access_key_id` / `aws_secret_access_key` | les deux ou aucun | Élevé | Les deux doivent être fournis ensemble. La clé d'amorçage doit disposer de permissions d'écriture IAM (`iam:CreateUser`, `iam:CreatePolicy`, `iam:AttachUserPolicy`, `iam:CreateAccessKey` et leurs équivalents de suppression) — les identifiants en lecture seule pour EC2 échouent lors de l'étape de provisionnement IAM. La CLI `aws` doit être présente dans l'environnement d'exécution. |
| `aws_region` | la région hébergeant vos instances EC2 | Moyen | Consulté uniquement lorsque les identifiants AWS sont définis ; une mauvaise région importe zéro instance (l'étape d'importation ne fait alors rien). |
| `create_vpc` + `create_default_firewall_rules` | `true` / `true` | Moyen | Avec `create_vpc = false`, un réseau nommé `migcenter-<id>-vpc` doit déjà exister (il n'y a pas de variable de nom personnalisé). La création de règles de pare-feu sur un VPC manquant provoque l'échec de l'apply. |
| `create_ssh_key_bucket` | `true` | Moyen | Avec `false`, la clé privée n'existe que dans l'état Terraform — il n'y a pas de ressource `lab-ssh-key.pem` à télécharger, de sorte que l'étape des identifiants SSH de MCDCv6 n'a rien à charger. |
| Identifiants RDP | à modifier pour tout usage hors lab | Élevé | Le nom d'utilisateur et le mot de passe de la VM Windows sont écrits en dur pour la commodité du lab et `allow-rdp` est ouvert à `0.0.0.0/0`. Restreignez la plage source et modifiez le mot de passe pour tout usage autre que jetable. |
| Exposition de `lab-ssh-key.pem` | restreindre le bucket + l'état | Élevé | La clé privée RSA réside dans l'état et dans le bucket. Verrouillez les deux et faites pivoter la clé après la session. |
| `linux_vm_count` | `3` | Faible / Moyen | Des nombres plus élevés offrent un inventaire plus riche mais coûtent plus cher ; `0` ne déploie aucune cible de scan (seule l'importation AWS alimenterait alors les actifs). |
| Objets Migration Center lors du destroy | nettoyer manuellement | Moyen | Les sources, les jobs d'importation, les groupes, les préférences et les rapports ne se trouvent pas dans l'état Terraform et persistent après le destroy. Supprimez-les via la console, l'API ou en supprimant le projet. |
| Dimensionnement basé sur un scan unique MCDCv6 | exécuter plus longtemps pour un usage réel | Moyen | Un scan unique sous-estime la demande réelle ; les évaluations de production collectent 2 à 4 semaines d'utilisation avant de se fier aux recommandations de dimensionnement. |

---

## Lectures complémentaires {#further-reading}

- [Présentation de Migration Center](https://cloud.google.com/migration-center/docs/overview)
- [Client de découverte MC (MCDCv6)](https://cloud.google.com/migration-center/docs/discovery-client-overview)
- [Référence de l'API REST de Migration Center](https://cloud.google.com/migration-center/docs/reference/rest)
- [Rapports de coût total de possession (TCO)](https://cloud.google.com/migration-center/docs/create-tco-report)
- [Groupes d'actifs et ensembles de préférences](https://cloud.google.com/migration-center/docs/create-groups)
- [Importation d'un inventaire depuis AWS](https://cloud.google.com/migration-center/docs/import-aws-data)
