---
title: "Préparation à l'examen ACE Section 4 : Configuration de l'accès et de la sécurité"
description: "Préparez-vous à la section 4 de l'examen Associate Cloud Engineer (ACE) — configuration de l'accès et de la sécurité — avec des labs pratiques RAD sur Google Cloud."
---

<!-- translated-from: docs/certification/ACE_Section_4_Exploration_Guide.md @ 2ea88681 sha256:ccc394117607 -->

# Guide de préparation à la certification ACE : Section 4 — Configuration de l'accès et de la sécurité (~20 % de l'examen) {#ace-certification-preparation-guide-section-4--configuring-access-and-security-20-of-the-exam}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-training/certification/ace_section4.png" alt="Guide de préparation à la certification ACE : Section 4 — Configuration de l'accès et de la sécurité (~20 % de l'examen)" style={{maxWidth: "100%", borderRadius: "8px"}} />

> 📚 **Guide d'examen officiel :** [Certification Associate Cloud Engineer](https://cloud.google.com/learn/certification/cloud-engineer) — vérifiez toujours la pondération des sections par rapport au guide d'examen Google Cloud actuel.

Ce guide couvre la section 4 de l'examen à l'aide des modules de socle de la plateforme RAD. La sécurité est le domaine où les modules brillent en tant que lab : chaque déploiement crée des comptes de service dédiés (`Services_GCP` plus la couche IAM de la plateforme), `App_GKE` utilise Workload Identity, `Services_GCP` peut configurer Workload Identity Federation, et les secrets résident exclusivement dans Secret Manager. Déployez le profil **Serverless application** ainsi que le profil **Operations & security add-ons** (IAP, journalisation des audits) à partir de la [carte des labs](ACE_Certification_Guide.md).

À l'examen de **renouvellement** ACE, seul l'objectif 4.2 (Gestion des comptes de service) est évalué pour cette section ; l'objectif 4.1 ne l'est pas.

---

## 4.1 Gestion d'IAM {#41-managing-iam}

> ⏱ ~60 min · 💰 aucun coût supplémentaire (la journalisation des audits augmente le volume de logs) · ⚙️ Nécessite : n'importe quel profil déployé ; `enable_audit_logging = true` pour le lab des journaux d'audit

**Pourquoi l'examen aborde ce sujet** — Les questions IAM testent la consultation et la création de stratégies IAM, le modèle de stratégie (principal + rôle + ressource), l'attribution de rôles au niveau de l'organisation, du dossier et du projet ainsi que leur héritage dans la hiérarchie de l'organisation, les trois types de rôles (de base, prédéfinis, personnalisés) et le contexte d'utilisation de chacun, ainsi que la lecture et le dépannage des accès effectifs. Le critère de décision récurrent : privilégier les rôles prédéfinis sur les groupes ; ne jamais attribuer `roles/owner`/`roles/editor` en production ; les rôles de base sont des reliques de l'ère pré-IAM.

**Comment RAD l'implémente** — Les modules constituent un cas pratique de moindre privilège :
- `Services_GCP` crée `cloudbuild-sa-{prefix}`, `clouddeploy-sa-{prefix}`, `cloudrun-sa-{prefix}`, `nfs-sa-{prefix}` et `gke-sa-{prefix}`, chacun disposant de rôles prédéfinis adaptés à sa tâche, avec un rôle de base à identifier : `cloudbuild-sa-{prefix}` détient `roles/viewer` au niveau du projet.
- La couche IAM de la plateforme ajoute des attributions *au niveau des ressources* : le compte de service d'exécution obtient `roles/secretmanager.secretAccessor` *par secret* et `roles/storage.objectAdmin` *par bucket*, tandis que Cloud Build obtient `roles/iam.serviceAccountUser` sur l'identité de charge de travail avec laquelle il se déploie. Notez toutefois que `Services_GCP` accorde également aux comptes de service d'exécution partagés (`cloudrun-sa-*`, `gke-sa-*`) les rôles `secretAccessor` et `storage.objectAdmin` au niveau du *projet*, et à Cloud Build le rôle `serviceAccountUser` à l'échelle du projet. Par conséquent, l'accès effectif est l'union des deux, et les attributions au niveau des ressources ne constituent pas la limite effective. Lire les accès effectifs à travers ces deux niveaux est précisément la compétence testée par cet objectif.
- `enable_audit_logging` (par défaut `false`, disponible sur `Services_GCP` et les deux modules d'application) — les journaux d'audit relèvent désormais de l'objectif 3.4 dans le guide d'examen actuel, mais ils permettent de répondre à la question « qui a modifié cette stratégie IAM », ils restent donc dans ce lab — active les journaux d'audit d'accès aux données (`ADMIN_READ`/`DATA_READ`/`DATA_WRITE`) pour `allServices` ainsi que des configurations explicites pour Secret Manager et KMS, ce qui constitue le mécanisme permettant de répondre à « qui a fait quoi ».
- `support_users` (par défaut `[]`) constitue le point d'entrée pour les principaux humains : les e-mails deviennent des cibles de notification de surveillance ; associez vos opérateurs à des groupes dans la mesure du possible.

**Essayer**
1. Exportez et lisez la stratégie IAM du projet de la manière attendue par l'examen :
   ```bash
   gcloud projects get-iam-policy $GOOGLE_CLOUD_PROJECT \
     --flatten="bindings[].members" \
     --filter="bindings.members:serviceAccount" \
     --format="table(bindings.members, bindings.role)" | sort
   ```
   Confirmez que les comptes de service du module détiennent des rôles prédéfinis et trouvez l'unique rôle de base (`roles/viewer` sur `cloudbuild-sa-*`).
2. Observez une attribution *au niveau de la ressource* (un concept que de nombreux candidats oublient) :
   ```bash
   gcloud secrets get-iam-policy <secret-name>
   gcloud storage buckets get-iam-policy gs://<bucket-name>
   ```
   Le compte de service d'exécution apparaît ici *et* (depuis l'étape 1) dans la stratégie du projet avec les mêmes rôles — l'accès effectif correspond à l'union des deux, de sorte que l'attribution plus restrictive au niveau de la ressource ne limite rien tant que celle au niveau du projet est active.
3. Explorez les définitions de rôles : `gcloud iam roles describe roles/secretmanager.secretAccessor` — notez qu'il ne contient essentiellement qu'une seule permission (`secretmanager.versions.access`). Comparez avec `gcloud iam roles describe roles/editor` pour comprendre pourquoi les rôles de base sont déconseillés.
4. Une fois la journalisation des audits activée, modifiez n'importe quelle attribution IAM dans la console, puis recherchez-la :
   ```bash
   gcloud logging read 'protoPayload.methodName="SetIamPolicy"' --limit=5 \
     --format="table(timestamp, protoPayload.authenticationInfo.principalEmail)"
   ```
5. Vous saurez que cela a fonctionné lorsque les étapes 2 à 4 affichent des attributions par ressource, un rôle prédéfinis à quasi-permission unique, et votre propre e-mail sur l'entrée `SetIamPolicy`.

**Vérifier vos connaissances**
<details>
<summary>Q1 : Un développeur doit pouvoir afficher les services Cloud Run et lire leurs journaux, et rien d'autre. Quels rôles faut-il attribuer, et pourquoi pas <code>roles/viewer</code> ?</summary>

A : `roles/run.viewer` plus `roles/logging.viewer` — des rôles prédéfinis limités précisément aux services nécessaires. `roles/viewer` (un rôle de base) accorde un accès en lecture à la quasi-totalité des services du projet, ce qui viole le principe de moindre privilège et expose des données (par exemple lister des secrets, lire les métadonnées de buckets) que le développeur n'a pas à consulter.
</details>

<details>
<summary>Q2 : Un compte de service dispose du rôle <code>roles/secretmanager.secretAccessor</code> uniquement sur le secret <code>app-db-password</code>, mais le scénario d'examen indique qu'il « ne peut pas lister les secrets dans la console ». Y a-t-il un problème ?</summary>

A : Non — `secretAccessor` permet de *lire les versions* de ce secret spécifique, mais pas de lister les secrets (cette action nécessite `secretmanager.secrets.list`, inclus dans des rôles tels que `roles/secretmanager.viewer` au niveau du projet). Les attributions au niveau des ressources ne confèrent pas d'accès de navigation au niveau du projet ; cette asymétrie est voulue et fréquemment testée.
</details>

<details>
<summary>Q3 : Un accès est accordé au niveau d'un dossier. Un administrateur de niveau projet dans un projet enfant peut-il le supprimer ?</summary>

A : Non. Les stratégies IAM sont héritées vers le bas et la stratégie *effective* correspond à l'union de tous les niveaux ; une ressource enfant ne peut pas révoquer ou restreindre une attribution effectuée sur son ancêtre. Il faudrait modifier l'attribution au niveau du dossier (ou utiliser des conditions ou des stratégies de refus IAM gérées au-dessus du projet).
</details>

**Au-delà des modules** — Non implémenté : la création de rôles personnalisés, l'association de rôles au niveau de l'organisation ou d'un dossier, les conditions IAM, Policy Troubleshooter et l'administration des stratégies au niveau de l'organisation. Pour l'examen : créez un rôle personnalisé jetable (`gcloud iam roles create labRole --project=$GOOGLE_CLOUD_PROJECT --permissions=run.services.list`), attribuez un rôle sur un dossier brouillon (`gcloud resource-manager folders add-iam-policy-binding`) et confirmez qu'il apparaît comme hérité sur un projet enfant dans **IAM**, exécutez **IAM et administration > Policy Troubleshooter** pour un trio principal/ressource/permission, et examinez les recommandations de rôles IAM dans **IAM** (Active Assist signale les attributions excessives basées sur l'utilisation sur 90 jours).

**⚠️ Piège d'examen** — Supprimer un utilisateur d'IAM n'invalide pas les jetons d'accès déjà émis (valables jusqu'à environ 1 heure) et n'affecte pas les attributions au niveau des ressources que vous auriez pu oublier. Vérifier *à la fois* les stratégies de projet et de ressource constitue la réponse complète.

---

## 4.2 Gestion des comptes de service {#42-managing-service-accounts}

> ⏱ ~75 min · 💰 aucun coût supplémentaire · ⚙️ Nécessite : le profil d'application Serverless ou Kubernetes ; `enable_iap = true` avec des utilisateurs autorisés pour le lab IAP

**Pourquoi l'examen aborde ce sujet** — Les comptes de service constituent le cœur de la gestion des identités des charges de travail : création de comptes de service dédiés au lieu d'utiliser les comptes par défaut, association à des ressources de calcul, évitement des clés JSON exportées (au profit de Workload Identity, Workload Identity Federation ou de l'emprunt d'identité) et protection des identifiants des applications. Le guide actuel mentionne également les comptes de service gérés par Google, la gestion des permissions IAM *sur* un compte de service (qui peut l'utiliser ou emprunter son identité), la création d'identifiants à durée de vie courte et le provisionnement de Workload Identity Federation. Le thème récurrent de l'examen : *les clés constituent un dernier recours*.

**Comment RAD l'implémente** —

*Identités d'exécution dédiées :* le service Cloud Run s'exécute sous son propre `cloudrun-sa-*` limité au locataire, et jamais sous le compte de service Compute Engine par défaut. Sur GKE, `App_GKE` implémente Workload Identity de bout en bout : un Kubernetes ServiceAccount annoté `iam.gke.io/gcp-service-account`, et une liaison `roles/iam.workloadIdentityUser` vers `serviceAccount:{project}.svc.id.goog[namespace/ksa]`. Les pods obtiennent ainsi des identifiants Google à durée de vie courte, sans aucun fichier de clé stocké nulle part.

*CI/CD sans clé :* `Services_GCP` via `enable_workload_identity_federation` (par défaut `false`) crée le pool `wif-pool` doté d'un fournisseur par `wif_provider_type` (par défaut `"github"` ; également `gitlab` ou `generic` OIDC) et associe les principaux du pool (`roles/iam.workloadIdentityUser`) aux comptes de service Cloud Build, Cloud Deploy et Cloud Run. L'outil CI externe s'authentifie en échangeant son jeton OIDC, sans aucune clé exportée.

*Comptes de service gérés par Google :* avec `enable_cmek = true`, `Services_GCP` veille à ce que les agents de service Cloud SQL, AlloyDB et Artifact Registry existent (`google_project_service_identity`), recherche l'agent de service Cloud Storage, puis accorde à chacun le rôle `roles/cloudkms.cryptoKeyEncrypterDecrypter` sur sa clé. Les agents de service sont des identités créées par Google auxquels vous attribuez des rôles, mais que vous ne créez jamais et dont vous ne gérez jamais les clés vous-même.

*Permissions IAM sur un compte de service :* le compte de service est également une ressource. `App_Common` accorde à Cloud Build le rôle `roles/iam.serviceAccountUser` *sur le compte de service de la charge de travail elle-même* (une attribution dans la propre stratégie IAM du compte de service), et `Services_GCP` permet à Cloud Build d'agir en tant que compte de service Cloud Deploy de la même manière. Vous pouvez les afficher avec `gcloud iam service-accounts get-iam-policy <sa-email>`.

*Emprunt d'identité :* la plateforme elle-même s'exécute en tant que `resource_creator_identity`, et `impersonation_service_account` (par défaut `""`) permet aux scripts shell des modules d'appeler les API GCP en tant que compte de service cible, reproduisant le même modèle `--impersonate-service-account` testé par l'examen pour les utilisateurs humains.

*Secrets :* `secret_environment_variables` associe des noms de variables d'environnement à des secrets Secret Manager résolus à l'exécution (une source de variable d'environnement référençant un secret sur Cloud Run ; le pilote CSI Secret Manager sur GKE). Le mot de passe de la base de données est généré aléatoirement (`database_password_length` par défaut `32`), stocké uniquement dans Secret Manager, et `enable_auto_password_rotation` (par défaut `false`) déploie un job de rotation déclenché par Eventarc effectuant une rotation sans interruption à double version (`rotation_propagation_delay_sec` par défaut `90`). L'élément `secret_rotation_period` simple (par défaut `"2592000s"`) publie uniquement des *notifications* de rotation, sans rien faire pivoter par lui-même.

*Accès protégé par l'identité :* Secret Manager et IAP ne sont pas mentionnés dans le guide d'examen actuel, mais ils restent dans ce lab en tant qu'exemples pratiques d'attributions à permissions minimales impliquant des comptes de service. `enable_iap` (par défaut `false`) active IAP. Sur Cloud Run, le service v2 active IAP (phase de lancement BETA) et le module accorde `roles/run.invoker` à l'agent de service IAP ainsi que `roles/iap.httpsResourceAccessor` à `iap_authorized_users`/`iap_authorized_groups`. Sur GKE, IAP requiert en outre `iap_oauth_client_id`, `iap_oauth_client_secret`, `iap_support_email`, ainsi qu'au moins un principal autorisé, l'ensemble étant validé au moment du plan Terraform.

**Essayer**
1. Confirmez que la charge de travail s'exécute sous un compte de service dédié et non sous le compte par défaut :
   ```bash
   gcloud run services describe <service-name> --region=us-central1 \
     --format="value(spec.template.spec.serviceAccountName)"
   ```
2. Sur GKE, vérifiez Workload Identity depuis l'intérieur d'un pod :
   ```bash
   kubectl get serviceaccount -n <namespace> -o yaml | grep gcp-service-account
   kubectl run wi-test -n <namespace> --rm -it --image=google/cloud-sdk:slim \
     --overrides='{"spec":{"serviceAccountName":"<ksa-name>"}}' \
     -- gcloud auth list
   ```
   Le compte actif est le compte de service Google, et aucune clé n'a été montée.
3. Exercez-vous à l'emprunt d'identité (attribuez-vous d'abord `roles/iam.serviceAccountTokenCreator` sur le compte de service) :
   ```bash
   gcloud storage ls --impersonate-service-account=cloudrun-sa-<prefix>@$GOOGLE_CLOUD_PROJECT.iam.gserviceaccount.com
   ```
4. Inspectez la gestion des secrets : `gcloud secrets versions list <secret-name>` et, après avoir activé `enable_auto_password_rotation`, observez l'apparition d'une nouvelle version tandis que la précédente est désactivée (rotation à double version).
5. Activez IAP avec `iap_authorized_users = ["user:you@example.com"]`, redeployez, puis ouvrez l'URL du service dans une fenêtre de navigation privée : vous êtes invité à vous connecter via Google, et un compte non autorisé reçoit une erreur 403. Vous saurez que cela a fonctionné lorsque votre compte passe et que les autres sont bloqués.

**Vérifier vos connaissances**
<details>
<summary>Q1 : Un pod GKE doit lire un bucket GCS. Un collègue suggère de monter une clé JSON de compte de service en tant que Secret Kubernetes. Quelle est l'alternative préconisée par l'examen et pourquoi ?</summary>

A : Workload Identity — associez le KSA du pod à un compte de service Google à l'aide de `roles/storage.objectViewer` (le modèle `roles/iam.workloadIdentityUser` utilisé par `App_GKE`). Les clés JSON n'expirent jamais, peuvent être exfiltrées par quiconque peut lire les secrets de l'espace de noms et nécessitent une rotation manuelle. Workload Identity émet automatiquement des jetons à durée de vie courte avec une attribution complète dans les journaux d'audit.
</details>

<details>
<summary>Q2 : GitHub Actions doit effectuer un déploiement sur Cloud Run. Options : télécharger une clé pour le compte de service Cloud Build, ou utiliser Workload Identity Federation. Comparez ces approches.</summary>

A : WIF (l'association de `wif-pool` du module et du fournisseur OIDC GitHub) permet au workflow d'échanger son jeton OIDC émis par GitHub contre des identifiants GCP à durée de vie courte, sans rien stocker dans les secrets du dépôt, de manière automatiquement limitée en portée et traçable. Une clé téléchargée est un identifiant à long terme stocké dans les secrets GitHub ; si elle fuit, elle fonctionne jusqu'à sa destruction manuelle. La réponse de l'examen privilégie quasi systématiquement WIF (ou l'emprunt d'identité) aux dépens des clés.
</details>

<details>
<summary>Q3 : Avec IAP activé sur Cloud Run, un utilisateur s'authentifie avec succès via son compte Google mais obtient toujours une erreur 403. Quelles sont les deux attributions qui doivent impérativement exister simultanément ?</summary>

A : L'*utilisateur* a besoin du rôle `roles/iap.httpsResourceAccessor` (via `iap_authorized_users`/`iap_authorized_groups`), et l'*agent de service IAP* a besoin du rôle `roles/run.invoker` sur le service afin de pouvoir transférer les requêtes authentifiées. La réussite de l'authentification (qui vous êtes) alors que l'autorisation (ce auquel vous avez accès) échoue illustre précisément cette distinction — le module crée les deux attributions pour vous.
</details>

**Au-delà des modules** — Non implémenté : les flux de création et de rotation de clés de compte de service (délibérément, les modules évitent totalement les clés), la génération de jetons à durée de vie courte (`gcloud auth print-access-token --impersonate-service-account=...`, `gcloud auth print-identity-token`), la désactivation ou la restauration de comptes de service, et l'utilisation de comptes de service inter-projets. Exercez-vous dans un projet brouillon : `gcloud iam service-accounts create`, `gcloud iam service-accounts keys create` (puis supprimez-le et expliquez pourquoi), et `gcloud iam service-accounts add-iam-policy-binding <sa> --member=user:you@... --role=roles/iam.serviceAccountTokenCreator` pour configurer l'emprunt d'identité. Examinez également le compte de service Compute Engine par défaut (`PROJECT_NUMBER-compute@developer.gserviceaccount.com`) et pourquoi l'associer avec un accès de niveau Editor constitue l'anti-modèle canonique.

**⚠️ Piège d'examen** — `roles/iam.serviceAccountUser` (attacher/exécuter *en tant que* compte de service) et `roles/iam.serviceAccountTokenCreator` (générer des jetons pour *emprunter son identité*) sont des rôles différents ; les questions reposent souvent sur celui dont un déployeur ou un utilisateur procédant à un emprunt d'identité a réellement besoin. Les modules accordent `serviceAccountUser` à Cloud Build précisément pour lui permettre de déployer des services qui s'exécutent sous l'identité du compte de service d'exécution.
