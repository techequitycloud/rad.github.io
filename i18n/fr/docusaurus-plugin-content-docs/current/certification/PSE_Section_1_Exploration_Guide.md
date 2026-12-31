---
title: "Préparation à la section 1 du PSE : Configuration des accès"
description: "Préparez-vous à la section 1 de l'examen Professional Cloud Security Engineer (PSE) — configuration des accès — grâce à des labs pratiques RAD sur Google Cloud."
---

<!-- translated-from: docs/certification/PSE_Section_1_Exploration_Guide.md @ 2ea88681 sha256:961ef80cba32 -->

# Guide de préparation à la certification PSE : Section 1 — Configuration des accès (~25 % de l'examen) {#pse-certification-preparation-guide-section-1--configuring-access-25-of-the-exam}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-training/certification/pse_section1.png" alt="Guide de préparation à la certification PSE : Section 1 — Configuration des accès (~25 % de l'examen)" style={{maxWidth: "100%", borderRadius: "8px"}} />

> 📚 **Guide d'examen officiel :** [Certification Professional Cloud Security Engineer](https://cloud.google.com/learn/certification/cloud-security-engineer) — vérifiez toujours la pondération des sections par rapport au guide d'examen Google Cloud actuel.

Ce guide couvre la section 1 de l'examen Professional Cloud Security Engineer à travers les modules socles (foundation) de la plateforme RAD. `Services_GCP` crée les comptes de service dédiés et leurs attributions de rôles au niveau du projet ; `App_CloudRun` et `App_GKE` intègrent ces identités dans les charges de travail (Workload Identity sur GKE, comptes de service d'exécution dédiés sur Cloud Run, IAP pour l'authentification des utilisateurs finaux) ; `App_Common` applique des liaisons de moindre privilège au niveau des ressources. Déployez le profil **secure-platform** ainsi que **guarded-edge** (Cloud Run) ou **zero-trust-gke** depuis la carte des labs avant de commencer.

---

## 1.1 Gestion de Cloud Identity {#11-managing-cloud-identity}

> ⏱ ~45 min (principalement de la lecture) · 💰 aucun coût supplémentaire · ⚙️ Nécessite : déploiement par défaut

**Pourquoi l'examen aborde ce sujet** — L'examen vérifie si vous savez choisir la bonne architecture d'identité : Google Cloud Directory Sync (GCDS) par rapport à Workforce Identity Federation ou à Cloud Identity standard, dans quels cas le protocole SAML SSO fait de Google le fournisseur de services ou le fournisseur d'identité, et comment protéger les comptes super-administrateurs. Ce sont des décisions de conception concernant le cycle de vie des identités *humaines*, qui se situent au-dessus de tout projet individuel.

**Comment RAD l'implémente** — Non implémenté par les modules socles. Les modules *consomment* les identités existantes plutôt que de les gérer : `iap_authorized_users` et `iap_authorized_groups` (tous deux par défaut `[]`) acceptent les principaux `user:`, `group:`, `serviceAccount:` et `domain:` (la plateforme normalise le format des principaux), et `support_users` (par défaut `[]`) alimente les canaux de notification de surveillance (monitoring). Cela reflète la réalité : l'ingénieur de sécurité reçoit les groupes de l'équipe de gestion des identités et les associe aux ressources.

**Essayez par vous-même**
1. Dans votre portail de déploiement, ajoutez un groupe Google à `iap_authorized_groups` (format `group:team@example.com`) sur un déploiement doté de `enable_iap = true`, puis redéployez.
2. Dans **Console > IAM & Admin > IAM**, filtrez par le groupe et confirmez qu'il détient désormais `roles/iap.httpsResourceAccessor` au niveau du projet.
3. Vérification via la CLI :
```bash
gcloud projects get-iam-policy $GOOGLE_PROJECT_ID \
  --flatten="bindings[].members" \
  --filter="bindings.role:roles/iap.httpsResourceAccessor" \
  --format="table(bindings.members)"
```
4. Vous savez que cela a fonctionné lorsque le groupe apparaît dans la liste des liaisons, et sa suppression de la variable du portail ainsi qu'un nouveau déploiement suppriment à nouveau la liaison.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Votre entreprise compte 5 000 utilisateurs dans un annuaire Active Directory sur site et souhaite qu'ils accèdent à GCP avec leurs identifiants d'entreprise existants, sans créer de mots de passe chez Google. Que configurez-vous ?</summary>

A : GCDS pour synchroniser les utilisateurs et les groupes de manière unidirectionnelle depuis AD vers Cloud Identity, ainsi que le protocole SAML SSO avec l'IdP de l'entreprise, de sorte que Google agisse en tant que fournisseur de services et ne stocke ni ne vérifie jamais les mots de passe. Alternativement, Workforce Identity Federation évite totalement la synchronisation en émettant des identifiants fédérés à courte durée de vie — choisissez cette option lorsque vous ne souhaitez pas du tout d'objets utilisateurs dans Cloud Identity.
</details>

<details>
<summary>Q2 : Quelle est la différence entre Workforce Identity Federation et Workload Identity Federation ?</summary>

A : Workforce Identity Federation fédère des utilisateurs *humains* provenant d'un IdP externe (OIDC/SAML) vers Google Cloud sans provisionner de comptes Cloud Identity. Workload Identity Federation fédère des charges de travail *non humaines* (GitHub Actions, AWS, etc.) afin qu'elles puissent emprunter l'identité (impersonation) de comptes de service sans clés JSON exportées. L'examen permute fréquemment ces termes dans les distracteurs.
</details>

**Au-delà des modules** — Étudiez : l'architecture de synchronisation unidirectionnelle de GCDS ; la configuration SAML 2.0 SSO dans la console d'administration (**Sécurité > Authentification > SSO avec un IdP tiers**) ; les bonnes pratiques relatives aux super-administrateurs (≥ 2 comptes de secours, clés de sécurité matérielles, pas d'utilisation quotidienne) ; l'API Admin SDK Directory pour l'automatisation du cycle de vie ; ainsi que les pools et fournisseurs de Workforce Identity Federation (**IAM et administration > Fédération des identités pour la main-d'œuvre (Workforce Identity Federation)**). Essayez dans une organisation bac à sable (scratch org) : `gcloud iam workforce-pools list --location=global --organization=ORG_ID`.

**⚠️ Piège d'examen** — GCDS effectue une synchronisation *depuis* l'environnement sur site *vers* Cloud Identity, jamais dans le sens inverse, et il ne synchronise pas les mots de passe par défaut — l'authentification s'effectue toujours via le protocole SSO ou les mots de passe Google.

---

## 1.2 Gestion des comptes de service {#12-managing-service-accounts}

> ⏱ ~1h30 · 💰 aucun coût supplémentaire · ⚙️ Nécessite : secure-platform ; zero-trust-gke pour Workload Identity

**Pourquoi l'examen aborde ce sujet** — L'examen teste la hiérarchie des risques liés aux identifiants : clés de compte de service exportées (pire) → rotation des clés → emprunt d'identité (impersonation) / jetons à courte durée de vie → Workload Identity / fédération (le mieux, sans clé). Vous devez savoir quand créer des comptes de service dédiés au lieu d'utiliser ceux par défaut, et comment Workload Identity de GKE associe un compte de service Kubernetes (KSA) à un compte de service Google (GSA).

**Comment RAD l'implémente** — `Services_GCP` ne s'appuie jamais sur le compte de service Compute Engine par défaut pour les charges de travail. Il crée des comptes à portée dédiée :

| Compte de service | Objectif | Exemples de rôles |
|---|---|---|
| `cloudrun-sa-{prefix}` | Exécution Cloud Run | `roles/run.admin`, `roles/secretmanager.secretAccessor`, `roles/cloudsql.client`, `roles/storage.objectAdmin`, `roles/compute.networkUser` |
| `cloudbuild-sa-{prefix}` | Builds CI/CD | 17 rôles incl. `roles/cloudkms.signerVerifier`, `roles/binaryauthorization.attestorsViewer`, `roles/containeranalysis.admin` |
| `clouddeploy-sa-{prefix}` | Livraison progressive | `roles/clouddeploy.jobRunner`, `roles/run.admin`, `roles/container.admin` |
| `gke-sa-{prefix}` | Nouds GKE + charges de travail | rôles de nœud (`roles/logging.logWriter`, `roles/monitoring.metricWriter`, `roles/artifactregistry.reader`) et rôles de charge de travail (`roles/cloudsql.client`, `roles/secretmanager.secretAccessor`) |
| `nfs-sa-{prefix}` | VM serveur NFS | rôles minimaux de calcul et de surveillance |

Sur GKE, `App_GKE` annote le KSA de l'espace de noms (namespace) avec `iam.gke.io/gcp-service-account` et associe `roles/iam.workloadIdentityUser` au membre `serviceAccount:{project}.svc.id.goog[namespace/ksa]`. Le pool de charges de travail du cluster est `{project}.svc.id.goog` (explicite pour le mode STANDARD, automatique sur Autopilot). Aucune clé JSON n'est créée nulle part dans les modules. L'emprunt d'identité est également démontré : `cloudbuild-sa` se voit accorder `roles/iam.serviceAccountUser` sur `clouddeploy-sa`, et `roles/iam.serviceAccountTokenCreator` au niveau du projet.

Workload Identity Federation est actif dans `Services_GCP` : `enable_workload_identity_federation` (par défaut `false`) crée le pool `wif-pool` avec un fournisseur OIDC choisi par `wif_provider_type` — `"github"` (par défaut) → fournisseur `github-actions` avec l'émetteur `https://token.actions.githubusercontent.com` et une condition d'attribut optionnelle épinglant le propriétaire du dépôt à `wif_github_org` ; `"gitlab"` → fournisseur `gitlab-ci` pour `wif_gitlab_hostname` ; `"generic"` → fournisseur `oidc-provider` avec `wif_oidc_issuer_uri` et `wif_allowed_audiences`. Les identités du pool (`principalSet://.../*`) obtiennent `roles/iam.workloadIdentityUser` sur les comptes de service Cloud Build, Cloud Deploy et Cloud Run, de sorte que la CI externe échange son jeton OIDC contre des identifiants GCP à courte durée de vie — aucune clé exportée. Notez que l'ensemble de principaux avec caractères génériques (wildcard) est délibérément large ; les configurations de production ciblent un attribut de dépôt spécifique. Ces paramètres WIF ne sont proposés que lorsque vous déployez `Services_GCP` dans un projet qui vous appartient : dans un projet géré par RAD, ils sont supprimés du formulaire, car fédérer un système de CI externe dans un projet au sein de l'organisation de RAD constitue une relation de confiance qui perdure au-delà du déploiement.

**Essayez par vous-même**
1. Déployez zero-trust-gke. Dans **Console > IAM & Admin > Service Accounts**, localisez `gke-sa-{prefix}` et ouvrez son onglet **Permissions** — vous y verrez l'attribution de `roles/iam.workloadIdentityUser` au principal KSA.
2. Inspectez l'annotation du KSA et prouvez l'échange de jetons sans clé :
```bash
gcloud container clusters get-credentials <cluster> --region us-central1
kubectl get serviceaccount -n <namespace> <prefix> \
  -o jsonpath='{.metadata.annotations.iam\.gke\.io/gcp-service-account}'
# From inside an application pod — token comes from the GKE metadata server:
kubectl exec -n <namespace> deploy/<prefix> -- \
  curl -s -H "Metadata-Flavor: Google" \
  "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/email"
```
3. Confirmez qu'aucune clé gérée par l'utilisateur n'existe :
```bash
for SA in $(gcloud iam service-accounts list --format="value(email)"); do
  gcloud iam service-accounts keys list --iam-account=$SA \
    --managed-by=user --format="value(name)"
done
```
4. Vous savez que cela a fonctionné lorsque le pod renvoie l'adresse e-mail du GSA (et non un compte par défaut du nœud) et que la liste des clés ne renvoie rien.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Un pod de l'espace de noms `app1` doit lire un secret Secret Manager sans aucun fichier de clés monté. Quels sont les trois éléments qui permettent de réaliser cette opération ?</summary>

A : (1) le pool Workload Identity du cluster `{project}.svc.id.goog` ; (2) le KSA annoté avec `iam.gke.io/gcp-service-account: gsa@project.iam.gserviceaccount.com` ; (3) une liaison IAM accordant `roles/iam.workloadIdentityUser` sur le GSA à `serviceAccount:{project}.svc.id.goog[app1/ksa-name]`. Le pod reçoit ensuite des jetons GSA à courte durée de vie provenant du serveur de métadonnées GKE.
</details>

<details>
<summary>Q2 : Scénario — un auditeur découvre que des développeurs téléchargent des clés JSON pour un pipeline CI s'exécutant sur GitHub Actions. Que recommandez-vous ?</summary>

A : Workload Identity Federation : créez un pool d'identités de charge de travail avec un fournisseur OIDC GitHub, restreignez-le à l'aide d'une condition d'attribut sur le propriétaire du dépôt, et accordez au principal fédéré `roles/iam.workloadIdentityUser` sur le compte de service du pipeline. Les jetons OIDC propres à GitHub sont échangés contre des identifiants Google à courte durée de vie ; aucune clé n'est jamais exportée. Appliquez en outre `constraints/iam.disableServiceAccountKeyCreation`.
</details>

<details>
<summary>Q3 : Pourquoi la plateforme crée-t-elle `cloudbuild-sa-{prefix}` au lieu d'utiliser l'agent de service Cloud Build par défaut pour tout ?</summary>

A : Un compte de service dédié obtient exactement les rôles dont le pipeline a besoin (signer des attestations, pousser vers AR, déployer) et est auditable par déploiement ; le compte par défaut hérité `{project_number}@cloudbuild.gserviceaccount.com` est partagé par tous les builds du projet, ce qui élargit la portée d'un impact potentiel (blast radius) et brouille les pistes d'audit.
</details>

**Au-delà des modules** — Inspectez la configuration WIF déployée avec `gcloud iam workload-identity-pools providers list --workload-identity-pool=wif-pool --location=global` et apprenez les équivalents manuels : `gcloud iam workload-identity-pools create demo-pool --location=global` puis `gcloud iam workload-identity-pools providers create-oidc github --workload-identity-pool=demo-pool --location=global --issuer-uri=https://token.actions.githubusercontent.com --attribute-mapping="google.subject=assertion.sub"`. Étudiez également les règles d'organisation `constraints/iam.disableServiceAccountKeyCreation` et `constraints/iam.automaticIamGrantsForDefaultServiceAccounts`, l'audit de l'âge des clés, la désactivation d'un compte de service sans le supprimer (`gcloud iam service-accounts disable SA`), les identifiants à courte durée de vie via l'API IAM Service Account Credentials, et l'emprunt d'identité (impersonation) via `gcloud auth print-access-token --impersonate-service-account=SA`.

**⚠️ Piège d'examen** — `roles/iam.serviceAccountUser` permet à un principal de *se connecter en tant que / d'utiliser* un compte de service (au moment du déploiement), tandis que `roles/iam.serviceAccountTokenCreator` lui permet de *générer des jetons* pour le compte de service (emprunt d'identité). Accorder l'un ou l'autre au niveau du projet cède effectivement le contrôle de tous les comptes de service du projet — accordez-le plutôt sur la ressource de compte de service individuelle.

---

## 1.3 Gestion de l'authentification {#13-managing-authentication}

> ⏱ ~1h · 💰 aucun coût supplémentaire (IAP est gratuit en soi) · ⚙️ Nécessite : guarded-edge ou zero-trust-gke avec `enable_iap = true`

**Why the exam cares** — L'examen teste l'authentification contextuelle basée sur un proxy (IAP en tant que composant de base BeyondCorp) par rapport à l'accès basé sur le réseau (VPN), le flux de consentement OAuth, le contrôle de session et les niveaux d'application de la validation en deux étapes (2-Step Verification). Vous devez savoir ce qu'IAP authentifie (l'identité Google, via OAuth) et ce qu'il autorise ensuite (`roles/iap.httpsResourceAccessor`).

**How RAD implements it** — Deux schémas d'intégration IAP différents, tous deux situés derrière `enable_iap` (par défaut `false`) :

| Aspect | App_CloudRun | App_GKE |
|---|---|---|
| Mécanisme | IAP natif Cloud Run v2 — le service est créé avec IAP activé et s'exécute dans la phase de lancement BETA | `GCPBackendPolicy` sur le backend de la passerelle (Gateway) référençant un Secret Kubernetes `{service}-iap-oauth` contenant le secret client OAuth |
| Entrées requises | ≥ 1 parmi `iap_authorized_users` / `iap_authorized_groups` (validation au moment de la planification) | idem, plus `iap_oauth_client_id`, `iap_oauth_client_secret` et `iap_support_email` (validations au moment de la planification) |
| Agent de service | `roles/run.invoker` accordé à `service-{project_number}@gcp-sa-iap.iam.gserviceaccount.com` | IAP configuré sur le service backend de l'équilibreur de charge (LB) |
| Autorisation utilisateur | `roles/iap.httpsResourceAccessor` au niveau du projet + `roles/run.invoker` sur le service | `roles/iap.httpsResourceAccessor` accordé par backend |
| Protection contre le verrouillage | l'identité effectuant le déploiement est automatiquement ajoutée à la liste des personnes autorisées (découverte à partir des informations utilisateur OpenID de l'appelant) | même logique d'ajout automatique |

Notez que sur Cloud Run, l'IAP natif protège également l'URL directe `*.run.app`, de sorte qu'aucune restriction d'entrée (ingress) n'est nécessaire pour l'IAP seul.

**Essayez par vous-même**
1. Activez `enable_iap = true` avec votre adresse e-mail dans `iap_authorized_users` et redéployez.
2. Ouvrez l'URL du service dans une fenêtre de navigation privée — vous êtes redirigé vers la page de connexion Google ; après vous être authentifié avec un compte *non autorisé*, vous obtenez la page IAP "Vous n'avez pas accès".
3. Dans **Console > Security > Identity-Aware Proxy**, recherchez la ressource et examinez les principaux.
4. Vérifications via la CLI :
```bash
# Cloud Run: IAP-enabled services run in the BETA launch stage
gcloud run services describe <service> --region us-central1 \
  --format="value(launchStage)"
# Who can pass IAP?
gcloud projects get-iam-policy $GOOGLE_PROJECT_ID \
  --flatten="bindings[].members" \
  --filter="bindings.role:roles/iap.httpsResourceAccessor" \
  --format="table(bindings.members)"
```
5. Vous savez que cela a fonctionné lorsqu'un compte Google non autorisé est bloqué par IAP *avant* que la requête n'atteigne votre conteneur (aucune entrée de journal d'application n'est produite).

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Scénario — la mission d'un prestataire prend fin. L'IAP protégeant l'application interne, comment révoquer l'accès et en combien de temps ?</summary>

A : Supprimez l'utilisateur (ou son appartenance au groupe) de `iap_authorized_users`/`iap_authorized_groups` et redéployez — la liaison `roles/iap.httpsResourceAccessor` est supprimée et l'IAP lui refuse l'accès au niveau de la périphérie Google en quelques minutes. Aucune révocation de certificat VPN, modification de pare-feu ou déconnexion d'application n'est nécessaire ; c'est l'avantage BeyondCorp recherché par l'examen.
</details>

<details>
<summary>Q2 : Pourquoi App_GKE nécessite-t-il un ID client OAuth et un secret alors que App_CloudRun n'en a pas besoin ?</summary>

A : Cloud Run v2 expose l'IAP natif (`iap_enabled`), qui utilise une configuration OAuth gérée par Google. Le chemin de la passerelle GKE utilise l'IAP classique pour le service backend, ce qui vous oblige toujours à créer un client OAuth dans **APIs & Services > Credentials** et à le fournir via `iap_oauth_client_id`/`iap_oauth_client_secret` ; le module stocke le secret dans un Secret Kubernetes référencé par `GCPBackendPolicy`.
</details>

**Au-delà des modules** — Non couvert : la politique de mots de passe et la gestion des sessions pour les comptes utilisateurs (**Admin Console > Security > Password management**, et le contrôle de session Google Cloud pour la fréquence de réauthentification), l'application de la validation en deux étapes (2SV) (**Admin Console > Security > 2-step verification** ; sachez que les clés matérielles FIDO2 sont la seule méthode résistante au hameçonnage), le réglage de la durée de session IAP, l'accès contextuel (combinant l'IAP avec les niveaux d'accès d'Access Context Manager pour les conditions de périphérique/IP), l'intégration d'applications SAML, et le transfert TCP IAP pour SSH/RDP — essayez `gcloud compute ssh VM --tunnel-through-iap` dans un projet bac à sable (la règle de pare-feu `fw-allow-iap-ssh` de la plateforme pour `35.235.240.0/20` autorise déjà ce chemin).

**⚠️ Piège d'examen** — IAP authentifie l'utilisateur, mais un service Cloud Run doit *également* autoriser la requête transférée : sans `roles/run.invoker` pour l'utilisateur (ou l'agent de service IAP), les requêtes continuent d'échouer après une connexion réussie. Le module accorde les deux — rappelez-vous de cette paire pour l'examen.

---

## 1.4 Gestion et mise en œuvre des contrôles d'autorisation {#14-managing-and-implementing-authorization-controls}

> ⏱ ~1h · 💰 aucun coût supplémentaire · ⚙️ Nécessite : déploiement par défaut de n'importe quel module d'application

**Pourquoi l'examen aborde ce sujet** — Les questions de scénario reposent sur l'*emplacement* d'attribution d'un rôle : accorder un rôle au niveau du projet `roles/editor` est presque toujours une mauvaise réponse ; les attributions de rôles prédéfinis au niveau des ressources constituent le modèle attendu. Vous devez également connaître l'accès uniforme au niveau des buckets (uniform bucket-level access), les conditions IAM (IAM Conditions), les règles de refus (deny policies) et les outils Policy Intelligence.

**How RAD implements it** — La couche IAM au niveau des ressources de la plateforme constitue un catalogue fonctionnel de moindre privilège :

| Liaison | Portée | Rôle |
|---|---|---|
| Lecture du secret du mot de passe de la base de données | Le secret individuel | `roles/secretmanager.secretAccessor` |
| Secrets d'application inscriptibles | Le secret individuel | `roles/secretmanager.secretVersionManager` |
| Accès aux données du bucket d'application | Le bucket individuel | `roles/storage.objectAdmin` |
| Métadonnées du bucket d'application | Le bucket individuel | `roles/storage.legacyBucketReader` |
| Jeton GitHub | Le secret individuel | `roles/secretmanager.secretAccessor` (uniquement pour les comptes de service de build) |
| Déploiement Cloud Build | Projet | `var.deployment_role` + `roles/iam.serviceAccountUser` sur le compte de service d'exécution |

Les buckets créés par la couche de stockage d'objets de la plateforme définissent un accès uniforme au niveau des buckets par bucket, et le bucket de sauvegarde dispose d'un accès uniforme au niveau du bucket activé avec la prévention de l'accès public (public access prevention) appliquée. Les secrets sont injectés dans les charges de travail par référence uniquement — `secret_environment_variables` (par défaut `{}`) associe les noms de variables d'environnement aux ID de secret Secret Manager, résolus à l'exécution.

Deux autres objectifs d'examen apparaissent ici. *Permissions via des groupes* : `iap_authorized_groups` associe un groupe Google plutôt que des individus, de sorte que les modifications d'adhésion dans Cloud Identity modifient l'accès sans nécessiter de redéploiement. *Access Context Manager* : lorsque `enable_vpc_sc = true` est activé, la plateforme crée des niveaux d'accès Access Context Manager (CIDR de sous-réseau VPC, `admin_ip_ranges`, l'agent de service IAP et les comptes de service CI/CD) — voir la section 2.2. Ces paramètres ne sont proposés que dans un projet que vous apportez ; un projet géré par RAD les retire du formulaire, car une organisation possède une seule politique d'accès et un locataire (tenant) ne doit pas modifier celle de RAD.

**Essayez par vous-même**
1. Dans **Console > Security > Secret Manager**, ouvrez le secret du mot de passe de la base de données (nommé `secret-{instance}-{service}`) et vérifiez **Permissions** — seuls les comptes de service de charge de travail et de build apparaissent, et non les principaux à l'échelle du projet.
2. Comparez la politique au niveau des ressources et celle au niveau du projet :
```bash
gcloud secrets get-iam-policy secret-<instance>-<service> \
  --format="table(bindings.role, bindings.members)"
gcloud storage buckets describe gs://<app-bucket> \
  --format="value(uniform_bucket_level_access)"
```
3. Test négatif : créez un nouveau secret manuellement (`gcloud secrets create scratch-secret --replication-policy=automatic`), puis exécutez une commande dans la charge de travail (exec) pour tenter de le lire — l'accès est refusé car l'attribution `secretAccessor` du compte de service s'applique par secret et non au niveau du projet. (Sur GKE, `gke-sa` détient également une attribution `secretAccessor` au niveau du projet provenant de Services_GCP ; effectuez donc ce test sur le déploiement Cloud Run pour obtenir un résultat probant.)
4. Ajoutez le secret à `secret_environment_variables` dans le portail, redéployez et testez à nouveau. Vous savez que cela a fonctionné lorsque la lecture précédemment refusée réussit désormais.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Scénario — une application a besoin de lire un bucket et un secret. Un coéquipier propose d'accorder `roles/editor` "pour faire simple". Que faites-vous et pourquoi ?</summary>

A : Accordez `roles/storage.objectViewer` (ou `objectAdmin` s'il s'agit d'une écriture) sur ce bucket et `roles/secretmanager.secretAccessor` sur ce secret uniquement. Si le compte de service est compromis, l'attaquant accède à deux ressources au lieu de l'ensemble du projet. L'examen attend des rôles prédéfinis à la portée de ressource la plus étroite ; des rôles personnalisés uniquement lorsqu'aucun rôle prédéfini ne convient.
</details>

<details>
<summary>Q2 : Une liste de contrôle d'accès (ACL) d'objet héritée accorde `allUsers` en lecture sur un objet dans un bucket. Comment garantir que l'IAM est la source unique de vérité ?</summary>

A : Activez l'accès uniforme au niveau des buckets sur le bucket — les ACL d'objets cessent complètement d'être évaluées et l'IAM du bucket/projet régit tout l'accès. Associez cette mesure à `public_access_prevention = enforced` pour bloquer toute future attribution de `allUsers`/`allAuthenticatedUsers`, comme le fait le bucket de sauvegarde du module.
</details>

<details>
<summary>Q3 : Comment empêcher *tout le monde*, y compris les propriétaires du projet (project owners), de supprimer les flux de journaux d'audit (audit log sinks) ?</summary>

A : Une politique de refus (deny policy) IAM — les règles de refus sont évaluées avant les liaisons d'autorisation et les remplacent. Attachez une politique de refus sur les permissions pertinentes (par exemple, `logging.sinks.delete`) avec un ensemble de principaux d'exception pour l'identité de secours (break-glass). Cela ne peut pas être réalisé uniquement par l'hygiène des politiques d'autorisation (allow-policy hygiene).
</details>

**Au-delà des modules** — Non implémenté : la gestion des permissions ACL de Cloud Storage parallèlement à l'IAM (accès granulaire par rapport à un accès uniforme au niveau des buckets, que la plateforme utilise et qui désactive les ACL), les conditions IAM (liaisons liées au temps ou aux attributs de ressource — essayez `gcloud projects add-iam-policy-binding $GOOGLE_PROJECT_ID --member=user:x@example.com --role=roles/viewer --condition='expression=request.time < timestamp("2026-12-31T00:00:00Z"),title=temp'`), les politiques de refus IAM (`gcloud iam policies create ... --kind=denypolicies`), Privileged Access Manager (attributions temporaires juste à temps, soumises à approbation — connaissez ses cas d'utilisation : secours/break-glass, modifications de production, séparation des tâches), et Policy Intelligence (recommandations de rôles IAM Recommender, Policy Analyzer, Policy Troubleshooter). La conception du niveau d'accès pour l'accès contextuel (conditions relatives au périphérique, à l'IP et à l'identité) vaut également la peine d'être étudiée au-delà des niveaux basés sur le réseau et l'identité créés par la plateforme.

**⚠️ Piège d'examen** — `roles/secretmanager.secretAccessor` permet de lire les *charges utiles* (payloads) des secrets ; `roles/secretmanager.viewer` lit uniquement les métadonnées. Les distracteurs les permutent. Le module accorde `secretAccessor` pour les lectures et `secretVersionManager` (gestion des versions) pour le parcours de rotation.

---

## 1.5 Définition de la hiérarchie des ressources {#15-defining-the-resource-hierarchy}

> ⏱ ~45 min · 💰 aucun coût supplémentaire · ⚙️ Nécessite : un projet au sein d'une organisation pour observer les effets de la hiérarchie

**Pourquoi l'examen aborde ce sujet** — L'héritage Organisation → dossier (folder) → projet détermine la politique effective : les liaisons d'autorisation IAM se propagent vers le bas, le refus l'emporte sur l'autorisation, et les contraintes de politique d'organisation établissent des garde-fous qu'aucun administrateur de projet ne peut contourner. L'examen teste la conception des dossiers, les contraintes de politique d'organisation personnalisées (CEL) et l'ordre d'évaluation de la politique effective.

**How RAD implements it** — Les modules sont limités au niveau du projet et ne gèrent pas les dossiers ni les politiques d'organisation. Si votre projet de lab est un projet géré par RAD, il se trouve toutefois dans l'un des dossiers de niveau de RAD et *hérite* des politiques d'organisation de ce dossier — et les modules sont écrits pour les satisfaire : le modèle d'instance du serveur NFS définit `enable-oslogin = true` pour `constraints/compute.requireOsLogin` et Shielded VM pour `constraints/compute.requireShieldedVm` (tous deux appliqués sur les dossiers de développement et de production), les buckets utilisent par défaut un accès uniforme au niveau des buckets pour `constraints/storage.uniformBucketLevelAccess`, et `gcp.resourceLocations` limite les régions que vous pouvez sélectionner. Le seul endroit où la hiérarchie est visible est la découverte de l'organisation pour les contrôles de service VPC (VPC Service Controls) : la plateforme lit l'ID d'organisation du projet et distingue trois cas — projet directement sous l'organisation (ID d'organisation découvert automatiquement, VPC-SC se poursuit), projet niché sous un dossier (ID de dossier défini mais ID d'organisation vide → un avertissement vous invite à définir explicitement `organization_id`), et projet autonome (aucune organisation du tout → VPC-SC définitivement indisponible, ignoré avec un avertissement). Il s'agit d'une leçon pratique sur la manière dont l'emplacement du projet dans la hiérarchie modifie les fonctionnalités de sécurité que vous pouvez réellement utiliser.

**Essayez par vous-même**
1. Découvrez où se trouve votre projet de lab :
```bash
gcloud projects describe $GOOGLE_PROJECT_ID --format="value(parent.type, parent.id)"
```
2. Dans **Console > IAM & Admin > Organization Policies**, examinez les contraintes effectives sur le projet (par exemple, `constraints/iam.disableServiceAccountKeyCreation`, `constraints/gcp.resourceLocations`) et notez à quel niveau chacune est définie :
```bash
gcloud org-policies list --project=$GOOGLE_PROJECT_ID
```
3. Si vous disposez de privilèges d'administration des politiques d'organisation (org-policy admin) dans un bac à sable, définissez une contrainte de localisation sur un dossier de test et tentez de déployer un bucket en dehors de la région autorisée à partir du portail — l'application échoue en raison d'une violation de politique.
4. Vous savez que cela a fonctionné lorsque vous pouvez expliquer, pour une contrainte donnée, quel ancêtre l'a définie et pourquoi le projet ne peut pas la contourner.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Scénario — `enable_vpc_sc = true` se déploie proprement mais aucun périmètre n'apparaît, et le journal indique que l'ID de l'organisation n'a pas pu être découvert automatiquement. Le projet réside sous un dossier. Quelle est la correction ?</summary>

A : Définissez explicitement `organization_id` dans les variables du portail App_CloudRun/App_GKE. `data.google_project` n'expose `org_id` que pour les projets rattachés *directement* à l'organisation ; les projets imbriqués dans des dossiers renvoient `folder_id` à la place, de sorte que la découverte automatique échoue par conception et que le module ignore le contrôle VPC-SC en émettant un avertissement plutôt que d'essayer de deviner.
</details>

<details>
<summary>Q2 : Un rôle IAM accordé au niveau de l'organisation entre en conflit avec une politique de refus au niveau d'un dossier. Qui l'emporte ?</summary>

A : La politique de refus. Le refus est évalué avant l'autorisation à tous les niveaux ; une autorisation héritée au niveau de l'organisation ne peut pas supplanter un refus au niveau d'un dossier. Utilisez Policy Troubleshooter pour tracer la décision effective.
</details>

**Au-delà des modules** — Étudiez : la gestion des dossiers et des projets à grande échelle (conception des dossiers par environnement/unité commerciale/niveau de conformité, automatisation par project-factory), les contraintes de politique d'organisation pré-construites par rapport aux contraintes personnalisées en CEL (**IAM et administration > Politiques de l'organisation (Organization Policies) > Contraintes personnalisées (Custom constraints)**). Commande de bac à sable utile : `gcloud org-policies describe constraints/iam.disableServiceAccountKeyCreation --effective --project=$GOOGLE_PROJECT_ID`.

**⚠️ Piège d'examen** — Les contraintes de politique d'organisation restreignent la *configuration des ressources* (ce qui peut être créé et comment) ; l'IAM contrôle *qui* peut agir. "Utiliser une politique d'organisation pour supprimer l'accès d'un utilisateur" est une mauvaise réponse classique — et vice versa.
