---
title: "PCA Section 3 Prep: Security & Compliance Design"
description: "Préparez la section 3 de l'examen Professional Cloud Architect (PCA) — conception pour la sécurité et la conformité — grâce aux labs pratiques RAD sur Google Cloud."
---

<!-- translated-from: docs/certification/PCA_Section_3_Exploration_Guide.md @ ab01ef0f sha256:75fe5a24ea09 -->

# Guide de préparation à la certification PCA : Section 3 — Conception pour la sécurité et la conformité (Designing for security and compliance) (~17,5 % de l'examen) {#pca-certification-preparation-guide-section-3--designing-for-security-and-compliance-175-of-the-exam}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-training/certification/pca_section3.png" alt="PCA Certification Preparation Guide: Section 3 — Designing for security and compliance (~17.5% of the exam)" style={{maxWidth: "100%", borderRadius: "8px"}} />

La conception de la sécurité est le domaine où les modules RAD sont les plus denses : comptes de service dédiés partout, secrets qui ne touchent jamais l'état Terraform, CMEK avec rotation automatique et même *récupération* automatique des clés, Binary Authorization, VPC Service Controls avec un déploiement progressif délibéré en mode simulation (dry-run), et accès zero-trust via IAP. Déployez le profil **Security and delivery** depuis le [guide des labs](PCA_Certification_Guide.md) par-dessus un déploiement de base. Modules utilisés : `Services_GCP`, `App_CloudRun` (ou `App_GKE`), et les couches de sécurité `App_Common` (secrets, IAM, CMEK et VPC-SC).

---

## 3.1 Designing for security {#31-designing-for-security}

> ⏱ ~2–3 h · 💰 modéré — Les clés KMS et l'équilibreur de charge Cloud Armor, Binary Authorization et VPC-SC sont gratuits · ⚙️ Nécessite : Le profil Security and delivery (VPC-SC nécessite en outre que le projet se trouve dans une organisation GCP et un paramètre `admin_ip_ranges` non vide)

**Pourquoi l'examen y attache de l'importance** — Les questions de sécurité du PCA portent sur la défense en profondeur : qui peut agir (IAM, séparation des tâches), comment les données sont protégées (chiffrement au repos/en transit, contrôle CMEK), ce qui peut s'exécuter (intégrité de la chaîne d'approvisionnement), où les données peuvent circuler (périmètres, segmentation réseau) et qui peut atteindre l'application (accès zero-trust). L'examen teste le choix de la bonne couche pour un besoin donné — par exemple, la prévention de l'exfiltration de données relève de VPC-SC, et non de règles de pare-feu.

**Comment RAD l'implémente**

*Identité et moindre privilège.* Services_GCP crée des comptes de service dédiés par fonction — `cloudrun-sa-{prefix}`, `cloudbuild-sa-{prefix}`, `clouddeploy-sa-{prefix}`, `gke-sa-{prefix}`, `nfs-sa-{prefix}` — jamais le compte de service Compute par défaut. La couche IAM de la plateforme accorde des attributions limitées aux ressources : `roles/secretmanager.secretAccessor` *par secret* et `roles/storage.objectAdmin` *par bucket*, plus `roles/iam.serviceAccountUser` pour l'emprunt d'identité contrôlé par le compte de service du build. Sur GKE, Workload Identity associe un KSA par espace de noms au compte de service GCP via `roles/iam.workloadIdentityUser` — aucun fichier de clé nulle part.

*Secrets.* La couche de secrets de la plateforme génère le mot de passe de base de données à 32 caractères et le stocke dans Secret Manager ; le jeton GitHub est écrit avec `gcloud secrets versions add` précisément pour qu'il n'entre jamais dans l'état du déploiement. `secret_rotation_period` (par défaut `2592000s` = 30 jours) et `enable_auto_password_rotation` (par défaut `false`) pilotent un flux de rotation à double version sans interruption de service : un répartiteur déclenché par Eventarc exécute un job de rotation qui lance `ALTER USER`, ajoute la nouvelle version du secret et désactive l'ancienne uniquement après un délai de propagation.

*Chiffrement.* `enable_cmek` (par défaut `false`) crée un trousseau de clés avec des clés distinctes pour Cloud SQL, Artifact Registry et GCS, effectue une rotation tous les `cmek_key_rotation_period` (par défaut `7776000s` = 90 jours) et accorde `roles/cloudkms.cryptoKeyEncrypterDecrypter` à chaque agent de service. Une étape de récupération au moment du plan dans la couche de stockage d'objets de la plateforme détecte les versions de clés planifiées pour destruction ou désactivées et les restaure avant qu'une ressource chiffrée ne soit provisionnée — une auto-réparation opérationnelle pour l'incident classique où « quelqu'un a planifié la destruction de la clé ».

*Chaîne d'approvisionnement.* `enable_binary_authorization` (par défaut `false`) avec `binauthz_evaluation_mode` (par défaut `ALWAYS_ALLOW` ; définissez `REQUIRE_ATTESTATION` pour l'appliquer) crée une clé de signature KMS RSA-2048, une note et un attestateur Container Analysis, ainsi qu'une règle additive qui bloque et consigne dans les journaux d'audit les images non conformes. Les clusters GKE appliquent la politique singleton de Binary Authorization du projet lorsqu'elle est activée. `enable_vulnerability_scanning` active l'analyse d'Artifact Registry.

*Périmètres.* `enable_vpc_sc` (par défaut `false`, `vpc_sc_dry_run` par défaut `true`) construit un périmètre restreignant environ 15 services avec quatre niveaux d'accès (CIDR VPC, `admin_ip_ranges`, le compte de service IAP, les comptes de service CI/CD). L'ID de l'organisation est résolu à partir du projet (avec une variable de substitution explicite `organization_id` disponible dans App_CloudRun/App_GKE — nécessaire lorsque le projet se trouve sous un *dossier*, cas où la découverte automatique ne renvoie rien), et une sonde de permissions vérifie les droits Access Context Manager de l'appelant, en ignorant le test avec un avertissement au lieu de faire échouer l'apply.

*Périphérie et exécution.* `enable_iap` accorde `roles/run.invoker` à l'agent de service IAP et `roles/iap.httpsResourceAccessor` à `iap_authorized_users`/`iap_authorized_groups` (la validation nécessite au moins un). `enable_cloud_armor` déploie des règles WAF préconfigurées OWASP (sqli/xss/lfi/rce, v33-stable), Adaptive Protection et une limite de débit de 500 req/min/IP avec un bannissement de 300 s. `application_domains` est optionnel — le module dérive un certificat géré `nip.io` lorsqu'il est vide. Sur GKE, `enable_network_segmentation` (par défaut `false`) crée des NetworkPolicies de type default-deny sur Dataplane V2 : trafic entrant uniquement depuis le même espace de noms plus les plages de sondes de santé de l'équilibreur de charge Google et d'IAP ; trafic sortant uniquement vers DNS, HTTPS (y compris les plages googleapis restreintes/privées `199.36.153.4/30` et `199.36.153.8/30`), Cloud SQL sur le port 3307, le serveur de métadonnées et NFS lorsque cette option est activée.

**Essayez par vous-même**

1. Dans **Console > IAM & Admin > Service Accounts**, listez les cinq comptes de service de la plateforme ; sélectionnez-en un et examinez ses attributions :

```bash
gcloud projects get-iam-policy <project-id> \
  --flatten="bindings[].members" \
  --filter="bindings.members:cloudrun-sa-" \
  --format="table(bindings.role)"
```

2. Dans **Console > Security > Secret Manager**, ouvrez le secret du mot de passe de la base de données — confirmez que des versions existent mais que les valeurs ne sont jamais affichées dans la sortie du plan ou dans le portail.
3. Activez `REQUIRE_ATTESTATION`, puis tentez de déployer une image non signée et observez le refus dans **Console > Logging > Logs Explorer** (filtrez sur les événements d'audit de Binary Authorization).
4. Avec VPC-SC activé en mode simulation (dry-run), examinez le périmètre :

```bash
gcloud access-context-manager perimeters list --policy=<policy-id> \
  --format="table(name,title,spec.restrictedServices.list():label=DRY_RUN_SERVICES)"
```

5. Sur GKE avec la segmentation activée : `kubectl describe networkpolicy -n <namespace>` et tracez chaque règle jusqu'à une décision de confiance.
6. Vous saurez que cela a fonctionné lorsque l'image non signée sera bloquée, que le périmètre apparaîtra en mode simulation (`spec` renseigné, pas `status`) et que chaque attribution IAM trouvée sera limitée à une ressource ou une fonction spécifique.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Un organisme de réglementation exige que votre entreprise contrôle — et soit capable de révoquer — les clés de chiffrement protégeant les données des clients, avec une rotation au moins trimestrielle. Quels paramètres de plateforme satisfont à cette exigence et quel est le risque opérationnel atténué par le module ?</summary>

A : `enable_cmek = true` avec la valeur par défaut `cmek_key_rotation_period = "7776000s"` (90 jours) fournit des clés gérées par le client avec une rotation trimestrielle ; désactiver ou détruire la clé révoque l'accès aux données. Le risque opérationnel est un déni de service auto-infligé — une version de clé planifiée pour destruction rend inutilisable chaque bucket et dépôt chiffré —, ce que l'étape de récupération de clé au moment du plan de la plateforme atténue en restituant les versions qui avaient été planifiées pour destruction ou désactivées.
</details>

<details>
<summary>Q2 : Une équipe de sécurité souhaite garantir que seules les images construites par le pipeline CI officiel s'exécutent en production. Quel contrôle et quel mode utiliser ?</summary>

A : Binary Authorization avec `binauthz_evaluation_mode = "REQUIRE_ATTESTATION"` — le pipeline CI signe (atteste) chaque condensé (digest) d'image avec la clé KMS, et la politique bloque les images non attestées au moment du déploiement tout en consignant la décision dans les journaux d'audit. L'analyse des vulnérabilités se contente de *signaler* ; l'IAM seul contrôle qui déploie, et non *ce qui* est déployé.
</details>

<details>
<summary>Q3 : Pourquoi `vpc_sc_dry_run = true` est-il défini par défaut, et quelle est la séquence de déploiement attendue par l'examen (et la description de la variable de ce module) ?</summary>

A : Un périmètre appliqué avec de mauvais niveaux d'accès interrompt instantanément la CI/CD, les déploiements et l'accès administrateur — les refus VPC-SC sont des échecs stricts au niveau de l'API. Séquence correcte : déployer en mode simulation (dry-run), surveiller les journaux d'audit pour détecter les violations potentielles pendant plusieurs jours, ajouter les IP/comptes de service manquants aux niveaux d'accès, puis basculer `vpc_sc_dry_run = false`. Le mode simulation (dry-run) journalise les violations sans bloquer.
</details>

**Lab optionnel** — Dans [Gemini Enterprise](https://docs.radmodules.dev/docs/labs/Gemini_Enterprise), la démo 4 applique un modèle Model Armor aux prompts et aux réponses, et montre comment il bloque les données sensibles et les injections de prompt. Il s'agit de la partie pratique du point du programme « sécurisation de l'IA ».

**Au-delà des modules** — Quatre domaines évalués sont absents. (1) **Hiérarchie des ressources et politiques d'organisation** : dossiers, héritage, contraintes telles que `iam.disableServiceAccountKeyCreation` — étudiez le service « Organization Policy Service » et essayez `gcloud resource-manager org-policies list` dans un projet rattaché à une organisation. (2) **Politiques de pare-feu hiérarchiques et Cloud NGFW** — les modules n'utilisent que les règles de pare-feu VPC classiques. (3) **Accès distant sécurisé au-delà d'IAP** : Chrome Enterprise Premium (le produit d'accès zero-trust anciennement appelé BeyondCorp Enterprise) et les niveaux d'accès contextuels pour les utilisateurs et les appareils ; le guide de renouvellement liste également OS Login pour SSH et RDP. (4) **Sécurisation de l'IA** : Model Armor (filtrage des invites et des réponses contre les injections d'invites, les évasions de prison (jailbreaks) et les fuites de données sensibles), Sensitive Data Protection pour la découverte et la pseudonymisation des données personnelles (PII) dans les données d'entraînement et de contextualisation, ainsi que le déploiement sécurisé de modèles (identités de service au moindre privilège, points de terminaison privés, VPC-SC autour des API d'IA). L'examen de renouvellement liste en outre **Gemini in Security** — l'assistance par IA au sein des produits de sécurité de Google tels que Security Command Center. (Workload Identity Federation, auparavant absent, est désormais disponible : `enable_workload_identity_federation` dans Services_GCP crée le pool `wif-pool` avec un fournisseur GitHub Actions / GitLab CI / OIDC générique selon `wif_provider_type` — un lab de CI sans clé fonctionnel.)

**⚠️ Piège d'examen** — IAP et Cloud Armor répondent à des questions différentes : IAP authentifie les *identités* (qui êtes-vous ?) ; Cloud Armor filtre le *trafic* (cette requête est-elle malveillante ?). « Seuls les employés peuvent accéder à l'application » → IAP ; « bloquer les injections SQL et les attaques DDoS » → Cloud Armor. Les scénarios nécessitent souvent les deux, mais jamais l'un en remplacement de l'autre.

---

## 3.2 Designing for compliance {#32-designing-for-compliance}

> ⏱ ~60 min · 💰 faible à modéré — Les journaux d'audit d'accès aux données (Data Access) peuvent augmenter les coûts de stockage des logs · ⚙️ Nécessite : `enable_audit_logging = true` ; les étapes SCC nécessitent `enable_security_command_center = true` (rôles au niveau de l'organisation requis pour les notifications)

**Pourquoi l'examen y attache de l'importance** — Les questions de conformité testent la traçabilité (evidence) et le mapping des contrôles : quels journaux prouvent qui a fait quoi (Admin Activity vs Data Access), comment les incidents (findings) sont remontés et acheminés, et comment les contraintes régionales/réglementaires (HIPAA, PCI-DSS, souveraineté des données) façonnent l'architecture.

**Comment RAD l'implémente**

*Piste d'audit.* `enable_audit_logging` (par défaut `false`) configure les journaux d'audit `allServices` pour `ADMIN_READ`, `DATA_READ` et `DATA_WRITE` — Admin Activity (`ADMIN_WRITE`) est toujours actif et gratuit, mais les journaux Data Access doivent être explicitement activés, ce que fait exactement la plateforme, avec en plus des configurations explicites par service pour Secret Manager et Cloud KMS afin de garantir que l'accès aux secrets et aux clés est de manière prouvée consigné.

*Incidents et posture de sécurité.* `enable_security_command_center` (par défaut `false`) plus `enable_scc_notifications` acheminent les incidents vers un topic Pub/Sub (`scc-{prefix}-findings`). La configuration des notifications est soumise à une sonde de permissions au niveau de l'organisation — si le compte de service qui déploie ne dispose pas des rôles SCC au niveau de l'organisation, la fonctionnalité est ignorée avec un avertissement plutôt que de faire échouer l'apply. Les clusters GKE activent en outre la gestion de la posture de sécurité (mode `BASIC`, mode de vulnérabilité `VULNERABILITY_BASIC`).

*Contrôles d'exfiltration et de résidence des données.* VPC-SC (3.1) apporte également la réponse de conformité aux exigences de périmètre de données ; l'emplacement géographique (région) est contrôlé par `availability_regions`.

**Essayez par vous-même**

1. Activez `enable_audit_logging = true`, puis lisez ou écrivez une version de secret et recherchez l'événement d'accès :

```bash
gcloud logging read \
  'logName:"cloudaudit.googleapis.com%2Fdata_access" AND protoPayload.serviceName="secretmanager.googleapis.com"' \
  --limit=5 --format="table(timestamp, protoPayload.methodName, protoPayload.authenticationInfo.principalEmail)"
```

2. Dans **Console > IAM & Admin > Audit Logs**, vérifiez que Data Read/Write sont activés pour « All services » avec des lignes par service pour Secret Manager et KMS.
3. Si SCC est actif, parcourez **Console > Security > Security Command Center > Findings** et vérifiez la présence du topic `scc-{prefix}-findings` dans **Pub/Sub**.
4. Vous saurez que cela a fonctionné lorsque la requête de journal renverra l'e-mail du principal et la méthode pour votre accès au secret — une preuve d'audit à la demande.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Un auditeur demande la preuve de chaque lecture de secrets de données de patients au cours des 30 derniers jours. La journalisation de projet par défaut ne peut pas le fournir — pourquoi, et que modifie cette plateforme ?</summary>

A : Les lectures sont des événements Data Access (`DATA_READ`), que Google désactive par défaut pour des raisons de coût ; seule l'activité administrative (Admin Activity) est toujours active. `enable_audit_logging = true` active tous les services pour `ADMIN_READ`/`DATA_READ`/`DATA_WRITE`, avec une couverture explicite de Secret Manager — rendant la piste de lecture interrogueable dans Logs Explorer (et exportable vers BigQuery pour une conservation à long terme).
</details>

<details>
<summary>Q2 : Pourquoi la fonctionnalité de notification SCC « s'ignore-t-elle silencieusement avec un avertissement » au lieu d'échouer, et quel est le principe de conception sous-jacent ?</summary>

A : Les configurations de notification SCC nécessitent des permissions au niveau de l'organisation que le compte de service de déploiement ne possède peut-être pas dans chaque projet locatif. La sonde de permissions dégrade le service de manière élégante (graceful degradation) — une posture de sécurité partielle plutôt qu'un échec du déploiement de la plateforme. Le principe : séparer la *disponibilité du mécanisme* de la *disponibilité des privilèges*, et ne jamais laisser un contrôle optionnel bloquer le chemin critique. Retenez pour l'examen que la gestion complète de SCC est limitée à l'organisation.
</details>

**Beyond the modules** — Non couvert : Assured Workloads (régions réglementées / contrôles du personnel), Access Transparency (journaux d'accès du personnel *Google*), résidence des données basée sur des politiques d'organisation (`gcp.resourceLocations`), DLP / Sensitive Data Protection pour la découverte et le masquage des PII, et correspondances de conformité formelles (HIPAA BAA, répartitions des responsabilités PCI-DSS). Le guide d'examen mentionne également la confidentialité des enfants (COPPA aux États-Unis), la confidentialité des données, la propriété et la souveraineté (le RGPD étant l'exemple classique), ainsi que les certifications sectorielles telles que SOC 2. Sachez que les rapports SOC 2 et ISO de Google, téléchargés depuis Compliance Reports Manager, couvrent uniquement la plateforme : votre charge de travail nécessite toujours ses propres contrôles et preuves. Étudiez le centre de ressources sur la conformité (« Compliance resource center ») et exécutez un modèle d'inspection DLP sur un bucket d'exemple dans un projet bac à sable.

**⚠️ Piège d'examen** — Les journaux d'activité administrative (Admin Activity) sont gratuits, toujours actifs et immuables ; les journaux d'accès aux données (Data Access) sont optionnels, à volume élevé et facturables (BigQuery et certains services diffèrent). Un scénario portant sur « qui a *modifié* le pare-feu » ne nécessite aucune configuration ; un scénario portant sur « qui a *lu* les données » nécessite que les journaux Data Access soient activés *avant* l'incident — vous ne pouvez pas les activer rétroactivement.
