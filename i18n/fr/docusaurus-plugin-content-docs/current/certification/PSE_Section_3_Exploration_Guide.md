---
title: "Préparation à la section 3 du PSE : Protection des données"
description: "Préparez-vous à la section 3 de l'examen Professional Cloud Security Engineer (PSE) — garantir la protection des données — grâce aux labs pratiques RAD sur Google Cloud."
---

<!-- translated-from: docs/certification/PSE_Section_3_Exploration_Guide.md @ ab01ef0f sha256:dbca7953232f -->

# Guide de préparation à la certification PSE : Section 3 — Garantir la protection des données (~23 % de l'examen) {#pse-certification-preparation-guide-section-3--ensuring-data-protection-23-of-the-exam}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-training/certification/pse_section3.png" alt="PSE Certification Preparation Guide: Section 3 — Ensuring data protection (~23% of the exam)" style={{maxWidth: "100%", borderRadius: "8px"}} />

> 📚 **Guide d'examen officiel :** [Certification Professional Cloud Security Engineer](https://cloud.google.com/learn/certification/cloud-security-engineer) — vérifiez toujours la pondération des sections par rapport au guide d'examen Google Cloud actuel.

Ce guide couvre la section 3 de l'examen Professional Cloud Security Engineer. Les modules socles pertinents : `App_Common` (cycle de vie de Secret Manager et pipeline de rotation sans interruption), `Services_GCP` et `App_Common` (clés de chiffrement gérées par le client avec récupération des clés au moment du plan), ainsi que les contrôles TLS et de stockage répartis dans `App_CloudRun`, `App_GKE` et la couche de stockage d'objets de la plateforme. Déployez le profil **secure-platform** avec `enable_cmek = true` ainsi que **guarded-edge** avec `enable_auto_password_rotation = true` avant de commencer.

---

## 3.1 Protection des données sensibles et prévention des fuites de données {#31-protecting-sensitive-data-and-preventing-data-loss}

> ⏱ ~2 h · 💰 faible — Versions de Secret Manager et un job de rotation · ⚙️ Nécessite : guarded-edge (`enable_auto_password_rotation = true`) ; tout déploiement adossé à une base de données

**Pourquoi l'examen aborde ce sujet** — L'examen évalue l'hygiène des secrets de bout en bout : jamais de texte en clair dans le code, les variables d'environnement ou l'état Terraform, accès selon le moindre privilège par secret, rotation automatisée sans interruption de service et piste d'audit défendable. Il évalue également la restriction d'accès aux services de données (BigQuery, Cloud Storage, Cloud SQL), la protection des métadonnées des instances de calcul et Sensitive Data Protection (anciennement Cloud DLP) pour la découverte et la pseudonymisation des PII — que les modules n'implémentent pas.

**Comment RAD l'implémente** — La couche Secret Manager de la plateforme :
- Le mot de passe de la base de données est généré de manière aléatoire (`database_password_length`, valeur par défaut `32`, plage de 16 à 64) et stocké en tant que `secret-{instance}-{service}`. L'accès des charges de travail s'effectue via `roles/secretmanager.secretAccessor` par secret. Les applications consomment les secrets par référence : `secret_environment_variables` sur Cloud Run se résout à l'exécution via une référence de clé de secret ; App_GKE utilise l'add-on Secret Manager — une ressource personnalisée `SecretProviderClass` et `SecretSync` matérialise les valeurs de Secret Manager dans le Secret Kubernetes référencé par les pods, avec `secret_propagation_delay` (valeur par défaut `30` s) pour absorber le décalage de réplication.
- Le token CI/CD GitHub est écrit avec `gcloud secrets versions add` dans un provisionneur spécifiquement pour que le texte en clair **n'entre jamais dans l'état Terraform** — un modèle d'hygiène d'état à citer dans les réponses d'examen concernant la gestion des secrets en IaC.
- `secret_rotation_period` (valeur par défaut `2592000s` = 30 jours) crée le topic Pub/Sub `secret-{service}-rotation` et accorde l'identité de service Secret Manager `roles/pubsub.publisher` afin que Secret Manager émette lui-même des notifications de rotation selon le calendrier.
- `enable_auto_password_rotation` (valeur par défaut `false` ; la validation au moment du plan nécessite une base de données) déploie le gestionnaire complet : déclencheur Eventarc → service Cloud Run `pw-rotator-dispatcher` → job Cloud Run `{prefix}-pw-rotator`. Le flux double version sans interruption du job : enregistrer la version ENABLED actuelle → générer un nouveau mot de passe aléatoire → `ALTER USER` sur Cloud SQL (effectif immédiatement) → ajouter une nouvelle version de secret (pour que `latest` serve la nouvelle valeur) → attente de `rotation_propagation_delay_sec` (valeur par défaut `90`) → désactiver (et non supprimer) l'ancienne version, en la conservant pour le retour arrière et l'audit.

Protection du côté de la base de données : Cloud SQL utilise exclusivement des IP privées avec un mode SSL chiffré obligatoire ; Redis active l'authentification (AUTH) avec la chaîne AUTH stockée dans Secret Manager.

Métadonnées des instances : l'unique VM Compute Engine exécutée par la plateforme, le serveur NFS (`create_network_filesystem` dans `Services_GCP`, `enable_nfs` dans App_CloudRun), est construit à partir d'un modèle d'instance qui définit la clé de métadonnées `enable-oslogin = true` (de sorte que l'accès SSH est régi par IAM plutôt que par des clés SSH collées dans les métadonnées), active Shielded VM (Secure Boot, vTPM, surveillance de l'intégrité) et ne possède pas d'IP externe. Sur GKE, les charges de travail accèdent aux identifiants Google via le serveur de métadonnées Workload Identity plutôt que par le biais des métadonnées du nœud.

**À essayer**
1. Déployez avec la rotation activée. Dans **Console > Security > Secret Manager**, ouvrez `secret-{instance}-{service}` → **Versions** : notez l'historique des versions et les paramètres de rotation (prochaine heure de rotation, topic).
2. Déclenchez et observez une rotation sans attendre 30 jours :
```bash
gcloud run jobs execute <prefix>-pw-rotator --region us-central1 --wait
gcloud secrets versions list secret-<instance>-<service> \
  --format="table(name, state, createTime)"
```
3. Vous devriez voir une nouvelle version ENABLED et la précédente DISABLED. Confirmez que l'application continue de traiter le trafic pendant le basculement (la fenêtre double version plus le délai de propagation couvre les connexions en cours).
4. Auditez qui a consulté le secret (nécessite `enable_audit_logging = true`) :
```bash
gcloud logging read 'protoPayload.serviceName="secretmanager.googleapis.com" AND protoPayload.methodName:"AccessSecretVersion"' \
  --limit=10 --format="table(timestamp, protoPayload.authenticationInfo.principalEmail)"
```
5. Vous savez que cela a fonctionné lorsque le tableau des versions affiche l'historique des deux versions et que le journal d'accès aux données indique le SA de la charge de travail comme seul lecteur de la charge utile.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Scénario — lors de la rotation des mots de passe, les utilisateurs ne doivent observer aucun échec de connexion. Ordonnez correctement les étapes et expliquez la décision critique concernant l'ordre.</summary>

A : Générer le nouveau mot de passe → mettre à jour l'utilisateur de la base de données (`ALTER USER`) → ajouter la nouvelle version de Secret Manager → attendre un délai de propagation → désactiver l'ancienne version. Le choix critique : la base de données est mise à jour *avant* la version du secret, et l'ancienne version n'est désactivée qu'*après* la propagation — pendant cette fenêtre, les anciennes (mises en cache) et les nouvelles informations d'identification s'authentifient toutes deux, de sorte qu'aucun client n'échoue. La désactivation (et non la suppression) de l'ancienne version préserve la possibilité d'un retour arrière.
</details>

<details>
<summary>Q2 : Pourquoi la seule fonctionnalité de rotation de Secret Manager ne fait-elle rien pivoter par elle-même ?</summary>

A : `rotation` sur un secret publie uniquement une notification Pub/Sub selon un calendrier. Quelque chose doit la consommer et effectuer la modification — ici, Eventarc déclenche le répartiteur, qui exécute le job de rotation. L'examen affectionne particulièrement cette distinction : calendrier de rotation = notification ; gestionnaire de rotation = votre code.
</details>

<details>
<summary>Q3 : Un coéquipier propose de déclarer les versions de secret Secret Manager directement dans Terraform pour les tokens d'API. Quel est le risque et l'alternative déployée ?</summary>

A : Cette ressource stocke la charge utile en texte en clair dans l'état Terraform — toute personne ayant accès à l'état (ou un fichier d'état commité) lit le secret. Le module pousse plutôt la valeur avec `gcloud secrets versions add` dans un provisionneur, de sorte que seule un hachage irréversible est conservé dans l'état et que les charges de travail lisent le secret par ID à l'exécution.
</details>

**Au-delà des modules** — Sensitive Data Protection (Cloud DLP) n'est pas implémenté : étudiez l'inspection infoType de Cloud Storage/BigQuery, la pseudonymisation (masquage, tokenisation `CryptoDeterministicConfig`, chiffrement préservant le format avec `CryptoReplaceFfxFpeConfig`) et le routage des résultats vers SCC. Commande rapide : `gcloud dlp inspect-templates create` ou inspection d'une chaîne via l'API : `gcloud alpha dlp text inspect --content="My SSN is 123-45-6789" --info-types=US_SOCIAL_SECURITY_NUMBER` (ou utilisez la console **Security > Sensitive Data Protection**). Étudiez également la sécurité au niveau des colonnes BigQuery et le masquage dynamique des données — aucun BigQuery n'est présent dans la plateforme — ainsi que la protection des métadonnées des instances : `block-project-ssh-keys`, pourquoi OS Login surclasse les clés SSH de métadonnées, l'exigence d'en-tête `Metadata-Flavor: Google`, et l'interdiction de stocker des secrets dans les métadonnées ou les scripts de démarrage.

**⚠️ Piège d'examen** — Les versions de secret `DISABLED` peuvent être réactivées ; les versions `DESTROYED` sont définitivement perdues. Les gestionnaires de rotation doivent désactiver, et non détruire, la version précédente jusqu'à ce que la nouvelle ait fait ses preuves — c'est exactement ce que fait le job de rotation.

---

## 3.2 Gestion du chiffrement au repos, en transit et en cours d'utilisation {#32-managing-encryption-at-rest-in-transit-and-in-use}

> ⏱ ~2 h · 💰 faible — Quelques versions de clés KMS par mois · ⚙️ Nécessite : secure-platform (`enable_cmek = true`)

**Pourquoi l'examen aborde ce sujet** — Vous devez choisir le bon niveau de gestion des clés (par défaut Google → CMEK → Cloud HSM → Cloud EKM/Hold-Your-Own-Key) pour répondre à une exigence de conformité, comprendre la sémantique de rotation (les nouvelles versions chiffrent ; les anciennes déchiffrent toujours), les transitions d'état des clés (`ENABLED`/`DISABLED`/`DESTROY_SCHEDULED`/`DESTROYED`) et la destruction cryptographique (crypto-shredding).

**Comment RAD l'implémente** —
- **Au repos, CMEK** (`enable_cmek` par défaut `false`) : trousseau de clés `cmek-{prefix}` (créé de manière idempotente car les trousseaux de clés sont indestructibles) avec trois clés de chiffrement symétrique — `cloudsql-{prefix}-key`, `artifactregistry-{prefix}-key`, `storage-{prefix}-key` — chacune pivotant tous les `cmek_key_rotation_period` (par défaut `7776000s`, 90 jours). Chaque identité de service (Cloud SQL, AlloyDB, Artifact Registry ; l'agent de service GCS) se voit accorder `roles/cloudkms.cryptoKeyEncrypterDecrypter` **sur la clé individuelle**, et non sur le projet.
- **CMEK au niveau de l'application** : découvre le trousseau de clés Services_GCP ou en crée un `{project_id}-cmek-keyring`, gère les clés bien connues `storage-key` et `artifact-registry-key`, et attend environ 60 s pour la propagation IAM avant de chiffrer les buckets/dépôts.
- **Récupération des clés au moment du plan** (un script de récupération de clés s'exécute à chaque plan) : si la version de clé nommée est planifiée pour destruction, elle est restaurée ; si elle est désactivée, elle est réactivée ; si elle est manquante, elle est créée — renvoyant un état de clé de `enabled|restored|created|skipped`. Un contrôle complémentaire réaffirme l'attribution KMS de l'agent de service GCS. La clé de signature Binary Authorization bénéficie du même traitement de restauration et de réactivation.
- **En transit** : les certificats gérés par Google de Certificate Manager terminent le trafic TLS sur l'équilibreur de charge HTTPS global avec des redirections permanentes HTTP→HTTPS ; Cloud SQL impose un mode SSL chiffré obligatoire (PostgreSQL) ; le proxy d'authentification Cloud SQL en side-car fournit des connexions de base de données encapsulées par mTLS sur GKE.
- **En cours d'utilisation** : non implémenté (pas de machines virtuelles confidentielles / nœuds GKE confidentiels).
- **Politiques de cycle de vie des objets** : le bucket de sauvegarde comporte une règle de cycle de vie Cloud Storage qui supprime les objets de plus de `backup_retention_days` (App_CloudRun et App_GKE), et chaque entrée dans `storage_buckets` accepte `lifecycle_rules` (suppression ou modification de la classe de stockage par âge, nombre de versions et conditions similaires).

**À essayer**
1. Dans **Console > Security > Key Management**, ouvrez le trousseau de clés `cmek-{prefix}` ; vérifiez la période de rotation et la prochaine date de rotation de chaque clé, ainsi que les attributions IAM par clé dans le volet **Permissions**.
```bash
gcloud kms keys list --keyring=cmek-<prefix> --location=us-central1 \
  --format="table(name, purpose, rotationPeriod, primary.state)"
gcloud kms keys get-iam-policy cloudsql-<prefix>-key \
  --keyring=cmek-<prefix> --location=us-central1
gcloud sql instances describe <instance> --format="value(diskEncryptionConfiguration.kmsKeyName)"
```
2. Exercez le chemin de récupération : désactivez la version de la clé de stockage (`gcloud kms keys versions disable 1 --key=storage-key --keyring=<keyring> --location=us-central1`), puis exécutez un plan/redeploy depuis le portail — le contrôle de récupération de clés au moment du plan de la plateforme la réactive avant toute opération de bucket ; vérifiez le journal du plan pour un état de clé de `restored`/`enabled`.
3. Vous savez que cela a fonctionné lorsque l'instance Cloud SQL indique votre nom de clé CMEK et que la version de clé désactivée est à nouveau ENABLED après le plan suivant.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Scénario — un organisme de réglementation exige que vous puissiez rendre toutes les données client irrécupérables à la demande (« crypto-shredding »). Comment la conception CMEK déployée répond-elle à cette exigence, et quelle est l'étape irréversible ?</summary>

A : Toutes les données Cloud SQL/GCS/AR sont chiffrées sous des clés gérées par le client. La désactivation des versions de clés rend les données immédiatement inaccessibles mais réversibles ; la planification de la destruction (`gcloud kms keys versions destroy`) et l'expiration de la période de attente de plus de 24 heures détruisent le matériel de cryptage, rendant chaque octet chiffré sous cette clé définitivement irrécupérable — y compris les sauvegardes. La destruction de la version de la clé est l'étape irréversible.
</details>

<details>
<summary>Q2 : Une fois que la rotation automatique a créé la version de clé 5, les données chiffrées sous la version 2 peuvent-elles toujours être lues ?</summary>

A : Oui. La rotation modifie la version *principale* utilisée pour le nouveau chiffrement ; le texte chiffré existant reste déchiffrable par sa version d'origine tant que cette version reste activée. C'est pourquoi la désactivation ou la destruction des *anciennes* versions, et non la rotation en soi, est ce qui coupe l'accès aux anciennes données.
</details>

<details>
<summary>Q3 : La création d'une instance Cloud SQL échoue avec l'erreur « Cloud KMS key is disabled, destroyed, or scheduled to be destroyed ». Que fait la plateforme face à ce type d'échec, et que répondriez-vous au sujet de l'examen ?</summary>

A : La sonde de `data "external"` au moment du plan de la plateforme restaure les versions `DESTROY_SCHEDULED` et réactive les versions `DISABLED` avant que les ressources dépendantes ne soient touchées. La réponse à l'examen : restaurer la version de la clé (possible uniquement pendant la fenêtre de destruction planifiée) ou la réactiver, et vérifier que l'agent de service détient toujours `roles/cloudkms.cryptoKeyEncrypterDecrypter` sur la clé.
</details>

**Au-delà des modules** — Non implémenté : choix entre clés logicielles et matérielles (clés logicielles Cloud KMS par rapport au niveau de protection Cloud HSM, FIPS 140-2 Niveau 3 — `--protection-level=hsm` lors de la création de la clé), Cloud EKM (clés entièrement hébergées en dehors de Google), clés de chiffrement fournies par le client (CSEK), import de clés (jobs d'importation pour apporter votre propre matériel de cryptage), révocation explicite des clés par désactivation ou destruction des versions, Confidential Computing (VMs confidentielles AMD SEV / Nœuds GKE confidentiels) et chiffrement côté client / niveau application (par exemple, Tink). Commandes rapides : `gcloud kms keys create hsm-key --keyring=KR --location=L --purpose=encryption --protection-level=hsm` et `gcloud compute instances create cvm --confidential-compute --maintenance-policy=TERMINATE`.

**⚠️ Piège d'examen** — CMEK ne signifie pas que Google « ne peut pas voir » vos données (la clé réside toujours dans Cloud KMS et l'infrastructure Google effectue la cryptographie) ; cela signifie que *vous* contrôlez le cycle de vie des clés et l'IAM. Seul Cloud EKM (External Key Manager) conserve le matériel de cryptage en dehors de Google — choisissez EKM pour les scénarios où « le fournisseur ne doit jamais détenir la clé ».

---

## 3.3 Sécurisation des charges de travail IA {#33-securing-ai-workloads}

> ⏱ ~30 min (lecture) · 💰 n/a · ⚙️ Nécessite : rien pour le parcours principal ; le lab optionnel nécessite son propre module

**Pourquoi l'examen aborde ce sujet** — L'examen PSE actuel inclut la sécurisation des systèmes d'IA/ML : menaces spécifiques aux modèles (injections de prompt, empoisonnement des données d'entraînement, inversion/extraction de modèle), services de barrières de sécurité (Model Armor), pseudonymisation des données d'entraînement, répartition des responsabilités IaaS vs PaaS pour l'infrastructure d'entraînement, et contrôles de sécurité pour Gemini Enterprise Agent Platform.

**Comment RAD l'implémente** — Aucun contrôle spécifique à l'IA (Model Armor, Gemini Enterprise Agent Platform, Vertex AI) n'est implémenté par les modules socles. Le catalogue déploie toutefois des applications d'IA auto-hébergées sur les modules socles — par exemple `Ollama_CloudRun` (processeur uniquement) et `Ollama_GKE` (pool de nœuds GPU NVIDIA L4 optionnel) pour le serving de modèles, avec les poids des modèles sur un bucket Cloud Storage, ainsi que des passerelles d'IA et des front-ends tels que `LiteLLM_CloudRun`, `OpenWebUI_CloudRun` et `AnythingLLM_CloudRun` — et ils héritent des contrôles génériques ci-dessous ; le choix entre Cloud Run et GKE est une version à petite échelle de la question de la responsabilité PaaS versus IaaS. La proximité la plus évidente : chaque contrôle générique présent ici protège également le chemin de serving d'une charge de travail d'IA — analyse des vulnérabilités d'Artifact Registry pour les images de serveurs de modèles, Binary Authorization pour les conteneurs d'inférence attestés, VPC-SC autour du stockage/des API hébergeant les données d'entraînement, CMEK sur les buckets devant contenir les artefacts de modèles, et IAP/Cloud Armor devant les points de terminaison d'inférence.

**À essayer**
1. Les modules n'ajoutent aucun contrôle spécifique à l'ia ; répétez plutôt le modèle de périmètre que vous réutiliseriez (dans un projet qui vous appartient, VPC-SC n'étant pas proposé dans un projet géré par RAD) : confirmez que `storage.googleapis.com` (données d'entraînement) et `artifactregistry.googleapis.com` (images de modèles) figurent dans la liste des services restreints du périmètre déployé.
```bash
POLICY=$(gcloud access-context-manager policies list --organization=ORG_ID --format="value(name)")
gcloud access-context-manager perimeters dry-run describe vpcsc_<prefix>_perimeter \
  --policy=$POLICY --format="yaml(spec.restrictedServices)"
```
2. Vous savez que vous avez assimilé le mappage lorsque vous pouvez indiquer quel contrôle déployé couvrirait `aiplatform.googleapis.com` s'il était ajouté à un périmètre (le même mécanisme de niveau d'accès + service restreint).

**Lab optionnel** — [Gemini Enterprise](https://docs.radmodules.dev/docs/labs/Gemini_Enterprise) crée un modèle Model Armor. Dans la démo 4, activez-le pour les prompts et les réponses, puis testez un prompt contenant des données personnelles, un prompt injurieux et une injection de prompt. Notez quel filtre bloque chacun d'eux. Cela nécessite votre propre projet, une connexion Google Workspace et un essai Gemini Enterprise.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Scénario — un grand modèle de langage (LLM) interne affiné restitue occasionnellement les numéros de téléphone d'employés issus de ses données d'entraînement. Quels sont les deux contrôles Google Cloud qui répondent à ce problème, et à quelle étape ?</summary>

A : La pseudonymisation Sensitive Data Protection du corpus d'entraînement *avant* l'affinage (empêche la mémorisation des PII), et les filtres de réponse Model Armor sur le chemin de service pour détecter et bloquer la fuite de PII dans les sorties. IAM et VPC-SC n'aident pas — la fuite provient de réponses légitimes du modèle.
</details>

<details>
<summary>Q2 : Qu'est-ce qui change dans vos responsabilités de sécurité entre l'entraînement sur des GPU Compute Engine (IaaS) par rapport à Vertex AI Training (PaaS) ?</summary>

A : IaaS : vous gérez le durcissement de l'OS (Shielded VM), les correctifs, les contrôles de déplacement latéral inter-nœuds (pas d'IP externe, règles de pare-feu), ainsi que les contrôles de données/IAM. PaaS : Google gère les nœuds ; votre périmètre se restreint aux rôles IAM Vertex AI, à CMEK sur les artefacts, à VPC-SC sur l'API Vertex AI et aux points de terminaison privés. Même logique de réduction de la responsabilité partagée que GKE Standard vs Autopilot.
</details>

**Au-delà des modules** — Étudiez : les modèles Model Armor (filtres d'injection de prompt/jailbreak/PII pour les points de terminaison Gemini et Vertex) ; les contrôles de sécurité pour Gemini Enterprise Agent Platform (identité et IAM pour les agents et les utilisateurs qui les emploient, accès aux données autorisés pour un agent, VPC-SC, CMEK et journalisation des audits — consultez la documentation produit actuelle, la nomenclature étant récente) ; les contrôles de sécurité Vertex AI (CMEK, support VPC-SC, points de terminaison Private Service Connect, rôles granulaires tels que `roles/aiplatform.user`), ainsi que l'OWASP Top 10 pour les applications LLM. Commandes rapides : `gcloud ai models list --region=us-central1`, et examinez la page Model Armor dans la console.

**⚠️ Piège d'examen** — L'injection de prompt est un problème de *validation des entrées* à la frontière du modèle ; les WAFs tels que Cloud Armor ne peuvent pas analyser sémantiquement les prompts. Les réponses consistant à greffer un WAF sur un point de terminaison LLM pour stopper les jailbreaks sont des distracteurs — Model Armor (ou des barrières de sécurité équivalentes) constitue le bon contrôle.
