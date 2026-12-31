---
title: "Préparation à l'examen ACE - Section 1 : Configuration d'un environnement de solution Cloud"
description: "Préparez-vous à la section 1 de l'examen Associate Cloud Engineer (ACE) — configuration d'un environnement de solution Cloud — grâce aux labs pratiques RAD sur Google Cloud."
---

<!-- translated-from: docs/certification/ACE_Section_1_Exploration_Guide.md @ 2ea88681 sha256:32ad90e1cc30 -->

# Guide de préparation à la certification ACE : Section 1 — Configuration d'un environnement de solution Cloud (~20 % de l'examen) {#ace-certification-preparation-guide-section-1--setting-up-a-cloud-solution-environment-20-of-the-exam}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-training/certification/ace_section1.png" alt="Guide de préparation à la certification ACE : Section 1 — Configuration d'un environnement de solution Cloud (~20 % de l'examen)" style={{maxWidth: "100%", borderRadius: "8px"}} />

> 📚 **Guide d'examen officiel :** [Certification Associate Cloud Engineer](https://cloud.google.com/learn/certification/cloud-engineer) — vérifiez toujours la pondération des sections par rapport au guide d'examen Google Cloud actuel.

Ce guide aborde la section 1 de l'examen en utilisant les modules du socle de la plateforme RAD comme lab pratique. Le module manipulé ici relève presque entièrement de `Services_GCP` — la couche de plateforme déployée une fois par projet. Déployez le profil **Baseline platform** depuis la [carte des labs](ACE_Certification_Guide.md) avant de commencer ; ajoutez le profil **Operations & security add-ons** (plus précisément `create_billing_budget = true`) pour la sous-section 1.2.

---

## 1.1 Configuration des projets et des comptes Cloud {#11-setting-up-cloud-projects-and-accounts}

> ⏱ ~60 min · 💰 aucun coût supplémentaire au-delà du profil de base · ⚙️ Prérequis : déploiement par défaut de la plateforme Baseline

**Pourquoi l'examen aborde ce sujet** — L'examen vérifie si vous comprenez que le projet constitue la limite fondamentale en matière de facturation, d'IAM et d'API : comment les projets sont reliés aux dossiers et aux organisations, pourquoi les API doivent être activées avant de pouvoir créer des ressources, comment les identités (utilisateurs, groupes, comptes de service) se voient attribuer des rôles, et comment vérifier les quotas avant qu'ils ne posent problème. Le guide actuel liste également les stratégies d'organisation, les organisations autonomes, la gestion des utilisateurs et des groupes Cloud Identity (manuelle et automatisée), la configuration de la mise en réseau et de Google Cloud Observability, la vérification de la disponibilité des produits par région/zone, Cloud Asset Inventory avec Gemini Cloud Assist, ainsi que la fédération des identités de externalisation (Workforce Identity Federation). Les questions de scénario reposent souvent sur le fait qu'un ID de projet est immuable, que les API sont activées par projet et que les groupes sont préférés aux attributions d'utilisateurs individuels.

**Comment RAD met cela en œuvre** — Chaque module se déploie dans un projet *existant* nommé par `project_id` (obligatoire, aucune valeur par défaut) ; les modules ne créent jamais de projets, de dossiers ou d'organisations. Lors de l'apply, `Services_GCP` active environ 45 API de service lorsque `enable_services` (par défaut `true`) est défini — la liste comprend `compute.googleapis.com`, `run.googleapis.com`, `container.googleapis.com`, `sqladmin.googleapis.com`, `secretmanager.googleapis.com`, `cloudkms.googleapis.com` et bien d'autres ; `additional_apis` (par défaut `[]`) ajoute les vôtres. Association des identités :

| Variable | Valeur par défaut | Effet |
|---|---|---|
| `project_id` | — (requis) | Projet cible pour toutes les ressources |
| `tenant_id` | `"demo"` | Suffixe de locataire (tenant) utilisé pour nommer les ressources |
| `enable_services` | `true` | Active les ~45 API requises au moment de l'apply |
| `additional_apis` | `[]` | API supplémentaires à activer |
| `support_users` | `[]` | Adresses e-mail recevant les canaux de notification de surveillance/budget |
| `resource_labels` | `{}` | Libellés fusionnés sur chaque ressource gérée par le module |
| `resource_creator_identity` | SA du déployeur de plateforme | Compte de service avec lequel Terraform s'exécute |

`Services_GCP` crée cinq comptes de service dédiés par déploiement — `cloudbuild-sa-{prefix}`, `clouddeploy-sa-{prefix}`, `cloudrun-sa-{prefix}`, `nfs-sa-{prefix}` et `gke-sa-{prefix}` — liés à des rôles prédéfinis, à l'exception notable suivante : `cloudbuild-sa-{prefix}` détient également le rôle de base `roles/viewer` au niveau du projet. Le même module construit également le réseau du projet (VPC en mode personnalisé, sous-réseaux, Cloud NAT — voir la [section 2.3](ACE_Section_2_Exploration_Guide.md#23-planning-and-implementing-networking-resources)) ainsi que ses premières alertes Cloud Monitoring et ses canaux de notification (voir la [section 3.4](ACE_Section_3_Exploration_Guide.md#34-monitoring-and-logging)). Le contexte de l'organisation est découvert automatiquement : la plateforme lit `org_id` à partir de la source de données du projet, et les fonctionnalités dépendant de l'organisation (VPC-SC, notifications SCC) sont ignorées sans erreur lorsque le projet n'a pas d'organisation ou que l'appelant ne dispose pas des permissions au niveau de l'organisation.

**Essayez par vous-même**
1. Dans le portail, définissez `resource_labels = { environment = "dev", team = "platform" }` et relancez le déploiement. Dans la console, accédez à **Cloud SQL > votre instance** et vérifiez que les libellés apparaissent dans les détails de l'instance.
2. Inspectez le projet et ses API activées depuis Cloud Shell :
   ```bash
   gcloud projects describe $GOOGLE_CLOUD_PROJECT
   gcloud services list --enabled --filter="config.name:run.googleapis.com OR config.name:sqladmin.googleapis.com"
   ```
   Notez les trois identifiants dans la sortie de `describe` : l'ID de projet (immuable), le numéro de projet et le nom d'affichage (modifiable).
3. Listez les comptes de service créés par le module et inspectez une liaison :
   ```bash
   gcloud iam service-accounts list --filter="email:cloudrun-sa"
   gcloud projects get-iam-policy $GOOGLE_CLOUD_PROJECT \
     --flatten="bindings[].members" \
     --filter="bindings.members:cloudrun-sa" \
     --format="table(bindings.role)"
   ```
4. Vérifiez un quota consommé par votre déploiement : **IAM & Admin > Quotas & System Limits**, filtrez par *Cloud SQL Admin API*. Équivalent CLI : `gcloud compute regions describe us-central1 --format="table(quotas.metric,quotas.usage,quotas.limit)"` pour les quotas Compute.
5. Vous saurez que cela a fonctionné lorsque la requête de stratégie IAM ne renvoie aucun `roles/owner` ni `roles/editor` (exécutez la même requête pour `cloudbuild-sa` afin de trouver l'unique rôle de base, `roles/viewer`) et que la liste des services activés contient les API ci-dessus.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Un coéquipier déploie le profil de la plateforme Baseline dans un nouveau projet et l'apply échoue avec des erreurs « API non activée » pour Compute Engine. Il avait défini <code>enable_services = false</code>. Quelle est la correction la plus rapide et pourquoi le comportement par défaut évite-t-il cela ?</summary>

A : Réactivez `enable_services = true` (ou exécutez `gcloud services enable compute.googleapis.com ...` manuellement). GCP refuse de créer toute ressource dont l'API est désactivée dans le projet ; la valeur par défaut du module active au préalable l'ensemble des ~45 API requises précisément pour que les ressources en aval (VPC, Cloud SQL, NAT) puissent être créées en un seul apply.
</details>

<details>
<summary>Q2 : Vous devez permettre à 12 ingénieurs des opérations de recevoir des alertes de surveillance. Devez-vous lister 12 adresses dans <code>support_users</code> ou une seule adresse de groupe Google ?</summary>

A : Utilisez une seule adresse de groupe. Le module crée un canal de notification par entrée, et les bonnes pratiques de gestion IAM et des notifications consistent à lier des groupes, et non des individus — les modifications de membres dans Cloud Identity / Google Workspace se propagent alors automatiquement sans toucher au déploiement.
</details>

<details>
<summary>Q3 : quelle est la différence entre l'ID de projet, le numéro de projet et le nom du projet ?</summary>

A : L'ID de projet est une chaîne de caractères unique au monde, immuable et choisie par l'utilisateur, utilisée dans les API et les URL ; le numéro de projet est un identifiant numérique unique au monde et immuable attribué par Google (il apparaît dans les adresses e-mail des comptes de service par défaut) ; le nom du projet est un libellé d'affichage modifiable sans exigence d'unicité.
</details>

**Au-delà des modules** — L'examen teste également des aspects que les modules ne gèrent délibérément pas :
- *Création de projets et de hiérarchie :* entraînez-vous à utiliser `gcloud projects create my-lab-project --folder=FOLDER_ID` et parcourez **IAM & Admin > Manage Resources** pour observer l'héritage Organisation → Dossier → Projet.
- *Organisations autonomes :* comprenez comment une ressource d'organisation voit le jour (un domaine Cloud Identity ou Google Workspace) et ce qui change pour les projets créés sans organisation au-dessus d'eux.
- *Cloud Identity :* le cycle de vie des utilisateurs et des groupes est géré dans admin.google.com, et non dans GCP — manuellement dans la console d'administration, ou de manière automatisée (par exemple, Google Cloud Directory Sync à partir d'un annuaire existant, ou via les API Cloud Identity). Sachez que les stratégies IAM peuvent lier les principes `user:`, `group:`, `serviceAccount:` et `domain:`.
- *Fédération des identités de externalisation (Workforce Identity Federation) :* permet aux utilisateurs d'un fournisseur d'identité externe (IdP OIDC ou SAML) d'accéder à Google Cloud sans compte Cloud Identity, via un pool de main-d'œuvre créé au niveau de l'organisation. À ne pas confondre avec la fédération d'identités de charges de travail (*Workload* Identity Federation, pour les charges de travail — voir la section 4.2), que `Services_GCP` met bel et bien en œuvre.
- *Augmentations de quota :* recherchez un quota dans **IAM & Admin > Quotas & System Limits** et parcourez (sans soumettre) le flux de demande d'augmentation **Edit Quotas** ; les augmentations de quota sont des requêtes, pas des modifications instantanées.
- *Stratégies d'organisation (Org policies) :* parcourez **IAM & Admin > Organization Policies** (par exemple, `constraints/compute.vmExternalIpAccess`). Les modules ne gèrent pas les contraintes de stratégie d'organisation, mais ils sont écrits pour en respecter certaines : le modèle d'instance de la machine virtuelle NFS définit `enable-oslogin = true` et les options de machine virtuelle blindée (Shielded VM) précisément parce que `constraints/compute.requireOsLogin` et `constraints/compute.requireShieldedVm` peuvent être appliquées au-dessus du projet.
- *Disponibilité des produits par emplacement :* tous les produits ou types de machine n'existent pas dans toutes les régions ou zones. Vérifiez avec `gcloud compute zones list`, `gcloud compute machine-types list --filter="zone:us-central1-a"` et la page des emplacements du produit avant de choisir `availability_regions`.
- *Cloud Asset Inventory et Gemini Cloud Assist :* recherchez et exportez les métadonnées des ressources à travers les projets (`gcloud asset search-all-resources --scope=projects/$GOOGLE_CLOUD_PROJECT`, `gcloud asset export`), et demandez à Gemini Cloud Assist dans la console de résumer ou d'analyser ces ressources. Aucun des deux n'est configuré par les modules — essayez les deux sur les ressources créées par votre déploiement.

**⚠️ Piège d'examen** — L'activation d'une API et l'attribution d'une permission IAM sont indépendantes : un utilisateur disposant de `roles/run.admin` ne peut toujours pas déployer sur Cloud Run si `run.googleapis.com` est désactivée dans le projet, et l'activation de l'API ne confère aucun accès à qui que ce soit.

---

## 1.2 Gestion de la configuration de facturation {#12-managing-billing-configuration}

> ⏱ ~40 min · 💰 le budget en lui-même est gratuit ; les e-mails d'alerte sont gratuits · ⚙️ Prérequis : `create_billing_budget = true` (profil d'add-ons Operations & security)

**Pourquoi l'examen aborde ce sujet** — L'examen s'attend à ce que vous sachiez créer des comptes de facturation, y associer des projets, créer des budgets assortis d'alertes de seuil et exporter les données de facturation à des fins d'analyse. Critères de décision : les budgets *notifient*, ils n'arrêtent jamais les dépenses ; les exportations de facturation vers BigQuery constituent le seul moyen d'analyser les coûts historiques par libellé ; le rôle d'administrateur de compte de facturation est distinct de l'IAM des projets.

**Comment RAD met cela en œuvre** — `Services_GCP` crée un véritable budget de facturation Cloud lorsque `create_billing_budget` (par défaut `false`) est activé. Le compte de facturation est *découvert automatiquement* à partir du projet — il n'y a pas de variable de compte de facturation, et le module ne lie ni ne délie jamais de projets. Le budget est délimité par un filtre `budget_filter` ciblant uniquement le projet actuel.

| Variable | Valeur par défaut | Effet |
|---|---|---|
| `create_billing_budget` | `false` | Crée le budget délimité au projet |
| `budget_amount` | `100` | Montant du budget dans la devise du compte de facturation |
| `budget_alert_thresholds` | `[0.5, 0.9, 1.0]` | Une règle de seuil par entrée (50 %, 90 %, 100 %) |
| `budget_alert_emails` | `[]` | Fusionné avec `support_users` dans les canaux de notification par e-mail |

Le budget connecte les canaux de e-mail et maintient les destinataires IAM par défaut activés, de sorte que les administrateurs et utilisateurs du compte de facturation reçoivent également des notifications. Par ailleurs, `resource_labels` (par défaut `{}`) se propage à toutes les ressources gérées par le module, ce qui permet le filtrage des coûts par libellé dans les rapports de facturation et les exportations BigQuery.

**Essayez par vous-même**
1. Dans le portail, définissez `create_billing_budget = true`, `budget_amount = 50` et ajoutez votre e-mail à `budget_alert_emails`. Redéployez `Services_GCP`.
2. Vérifiez dans la console sous **Billing > Budgets & alerts** — vous devriez voir « Budget pour `<project-id>` » avec trois règles de seuil. CLI :
   ```bash
   BILLING_ACCOUNT=$(gcloud billing projects describe $GOOGLE_CLOUD_PROJECT \
     --format="value(billingAccountName)")
   gcloud billing budgets list --billing-account=${BILLING_ACCOUNT##*/}
   ```
3. Explorez l'imputation des coûts par libellé : **Billing > Reports**, ouvrez le filtre **Labels** sur la droite et sélectionnez une clé que vous avez définie dans `resource_labels` (les données apparaissent avec un délai pouvant aller jusqu'à un jour).
4. Vous savez que cela a fonctionné lorsque `gcloud billing budgets list` affiche votre budget avec `thresholdRules` à 0,5, 0,9 et 1,0.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Votre budget a déclenché son alerte de 100 %, mais les ressources continuent de s'exécuter et les coûts s'accumulent. Y a-t-il un dysfonctionnement ?</summary>

A : Non. Les budgets envoient uniquement des notifications (e-mail et éventuellement Pub/Sub) — ils ne plafonnent jamais les dépenses et n'arrêtent jamais les ressources. Une réponse automatisée aux coûts nécessite de relier une notification de budget Pub/Sub à votre propre automatisation (par exemple, une fonction qui désactive la facturation), ce dont l'examen s'attend à ce que vous sachiez qu'il s'agit d'un développement personnalisé et non d'une simple case à cocher.
</details>

<details>
<summary>Q2 : La comptabilité souhaite obtenir une ventilation mensuelle par équipe des coûts de tout ce que la plateforme RAD déploie. Quels sont les deux éléments qui rendent cela possible ?</summary>

A : (1) Des libellés cohérents `resource_labels` (par exemple, `team = "platform"`) sur chaque ressource, que les modules appliquent automatiquement, et (2) une exportation de facturation vers BigQuery, configurée au niveau du compte de facturation sous **Billing > Billing export**, que vous interrogez ensuite en regroupant par la clé de libellé. Le filtrage des rapports de facturation par libellé fonctionne pour les vues ponctuelles, mais BigQuery est la solution de référence pour le reporting programmatique ou par imputation interne (chargeback).
</details>

**Au-delà des modules** — Non implémenté par les modules du socle ; entraînez-vous directement sur ces points :
- *Création de comptes de facturation :* **Billing > Manage billing accounts > Create account** — sachez qu'un compte de facturation peut financer de nombreux projets, et que sa création sous une organisation nécessite le rôle de créateur de compte de facturation (`roles/billing.creator`).
- *Liaison d'un projet à un compte de facturation :* `gcloud billing projects link my-project --billing-account=0X0X0X-0X0X0X-0X0X0X` (nécessite le rôle d'utilisateur du compte de facturation sur le compte + gestionnaire de facturation du projet ou propriétaire sur le projet).
- *Exportations de facturation :* activez l'exportation BigQuery (coût d'utilisation standard) sous **Billing > Billing export** ; aucun code Terraform de ce dépôt ne réalise cette action.
- *IAM de la facturation :* connaissez `roles/billing.admin`, `roles/billing.user` (qui permet de lier des projets) et `roles/billing.viewer`, et sachez qu'ils s'appliquent au compte de facturation, et non au projet.

**⚠️ Piège d'examen** — Les seuils de budget peuvent déclencher des alertes sur les dépenses *prévues* (forecasted) en plus des dépenses réelles ; de plus, un budget délimité à un compte de facturation n'est pas identique à un budget délimité à un projet — le budget du module utilise un filtre de projet, de sorte que les autres projets rattachés au même compte de facturation ne sont pas comptabilisés.
