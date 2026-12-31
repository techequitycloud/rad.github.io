---
title: "Préparation à l'examen PSE - Section 5 : Exigences de conformité"
description: "Préparez la section 5 de l'examen Professional Cloud Security Engineer (PSE) — prendre en charge les exigences de conformité — grâce à des labs pratiques RAD sur Google Cloud."
---

<!-- translated-from: docs/certification/PSE_Section_5_Exploration_Guide.md @ 2ea88681 sha256:b3de2b65f853 -->

# Guide de préparation à la certification PSE : Section 5 — Prendre en charge les exigences de conformité (~11 % de l'examen) {#pse-certification-preparation-guide-section-5--supporting-compliance-requirements-11-of-the-exam}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-training/certification/pse_section5.png" alt="Guide de préparation à la certification PSE : Section 5 — Prendre en charge les exigences de conformité (~11 % de l'examen)" style={{maxWidth: "100%", borderRadius: "8px"}} />

> 📚 **Guide d'examen officiel :** [Certification Professional Cloud Security Engineer](https://cloud.google.com/learn/certification/cloud-security-engineer) — vérifiez toujours la pondération des sections par rapport au guide d'examen Google Cloud actuel.

Ce guide couvre la section 5 de l'examen Professional Cloud Security Engineer. Aucun module unique ne gère à lui seul la conformité ; au lieu de cela, les quatre modules socles fournissent ensemble les contrôles techniques demandés par les auditeurs : CMEK, configuration d'audit immuable par défaut, IAM à moindre privilège, périmètres et réduction de la responsabilité de la plateforme gérée (GKE Autopilot, Cloud Run). Déployez le profil **secure-platform** (idéalement avec **perimeter-lab**) avant de commencer, car la plupart des exercices de collecte de preuves ci-dessous dépendent de ses flags.

---

## 5.1 Respect des exigences réglementaires et des normes industrielles pour le cloud {#51-adhering-to-regulatory-and-industry-standards-requirements-for-the-cloud}

> ⏱ ~2 h · 💰 aucun coût supplémentaire au-delà des profils sous-jacents · ⚙️ Nécessite : secure-platform ; SCC activé pour les findings de posture

**Pourquoi l'examen s'y intéresse** — L'examen teste quatre compétences : (1) raisonner avec le modèle de responsabilité partagée / destin partagé à travers les différents niveaux de service (IaaS → GKE Standard → Autopilot → Cloud Run), (2) associer une exigence réglementaire (PCI-DSS, HIPAA, RGPD) au contrôle Google Cloud spécifique qui y répond, (3) délimiter le périmètre (scoping) — savoir que la conformité s'applique aux projets et services qui touchent des données réglementées, et non à toute l'organisation — et (4) déterminer les besoins techniques qu'un régime impose au calcul, aux données, au réseau et au stockage, puis configurer les contrôles qui y répondent (Assured Workloads, règles d'organisation [organization policies], Access Transparency, Access Approval, régionalisation des données et des services, segmentation du réseau et des accès, couverture des journaux d'audit).

**Comment RAD l'implémente** — Les modules constituent une *bibliothèque de contrôles* de conformité vers laquelle vous pouvez orienter un auditeur :

| Exigence de conformité (typique) | Contrôle déployé | Où |
|---|---|---|
| Chiffrement au repos avec des clés gérées par le client | `enable_cmek` — clés par service, rotation à 90 jours (`cmek_key_rotation_period` par défaut `7776000s`) | Le trousseau CMEK et les clés par service |
| Chiffrement en transit | TLS sur l'équilibreur de charge mondial (certificats gérés), redirection HTTP→HTTPS, mode SSL strict (encrypted-only) sur Cloud SQL | La périphérie de l'équilibreur de charge et l'instance Cloud SQL |
| Preuve d'accès / piste d'audit | `enable_audit_logging` — ADMIN_READ/DATA_READ/DATA_WRITE pour tous les services + surcharges Secret Manager/KMS | La configuration d'audit IAM du projet |
| Moindre privilège | IAM par secret/par bucket, comptes de service dédiés, Workload Identity | La couche IAM au niveau des ressources et les comptes de service |
| Rotation des identifiants | `enable_auto_password_rotation` + `secret_rotation_period` (par défaut `2592000s`) | Le pipeline de rotation de Secret Manager |
| Prévention de l'exfiltration de données | Périmètre `enable_vpc_sc` avec niveaux d'accès, déploiement en mode simulation (dry-run) | Le périmètre VPC Service Controls |
| Chaîne d'approvisionnement logicielle de confiance | `enable_binary_authorization` (`REQUIRE_ATTESTATION`) + `enable_vulnerability_scanning` | La politique Binary Authorization et le dépôt Artifact Registry |
| Détection continue des configurations erronées | `enable_security_command_center` + findings vers Pub/Sub | L'inscription à SCC et le topic des findings |
| Prévention de l'exposition publique | Public access prevention appliqué + accès uniforme au niveau du bucket sur le bucket de sauvegarde | Le bucket de sauvegarde |
| Sauvegarde / rétention | Cloud SQL PITR (journaux de transactions sur 7 jours, 7 sauvegardes quotidiennes), cycle de vie du bucket `backup_retention_days` | L'instance Cloud SQL et le bucket de sauvegarde |
| Résidence des données (ancrage régional) | Toutes les ressources placées dans la région `availability_regions` sélectionnée ; dans un projet géré par RAD, la règle d'organisation `gcp.resourceLocations` du dossier du palier limite également les régions sélectionnables | Le VPC et les paramètres de région par ressource |

La responsabilité partagée est observable, pas seulement théorique : les clusters GKE Autopilot (`gke_cluster_mode` par défaut `AUTOPILOT`) confient à Google le durcissement du système d'exploitation des nœuds, les correctifs (réparation automatique et mise à niveau automatique sur le canal de publication `REGULAR`) et la configuration des nœuds, tandis que le mode STANDARD déplace la ligne vers vous — le module doit alors gérer lui-même le pool de nœuds, avec des paramètres de nœud sécurisé (Shielded-node, Secure Boot et surveillance de l'intégrité) explicitement activés sur les nœuds. Cloud Run réduit encore votre périmètre : aucun nœud à gérer, uniquement du code, des IAM et une posture réseau.

**Essayez**
1. Générez un pack de preuves pour un audit fictif — chaque commande ci-dessous produit un artefact que vous pourriez remettre à un auditeur :
```bash
# Encryption: which CMEK key protects the database?
gcloud sql instances describe <instance> \
  --format="value(diskEncryptionConfiguration.kmsKeyName)"
# Audit posture: which log types are enabled project-wide?
gcloud projects get-iam-policy $GOOGLE_PROJECT_ID --format="yaml(auditConfigs)"
# Least privilege: who can read the DB password?
gcloud secrets get-iam-policy secret-<instance>-<service>
# Supply chain: what does the admission policy require?
gcloud container binauthz policy export
# Residency: where does everything actually live?
gcloud sql instances describe <instance> --format="value(region)"
gcloud storage buckets list --format="table(name, location)"
```
2. Dans **Console > Security > Security Command Center > Findings** (nécessite SCC, que la plateforme n'active que dans un projet que vous apportez), filtrez par votre projet et traitez chaque finding ACTIVE comme une exception d'audit : identifiez le contrôle violé et la variable du portail qui y remédie.
3. Dans **Kubernetes Engine > Clusters**, ouvrez le panneau de posture **Security** d'un cluster Autopilot et listez les contrôles gérés par Google — cette liste *constitue* la preuve de la réduction de votre responsabilité.
4. Vous saurez que cela a fonctionné lorsque vous pourrez présenter, pour une exigence de référentiel de votre choix, la variable, la ressource et la preuve vérifiable par CLI en une seule ligne chacune.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Scénario — un auditeur HIPAA demande qui est responsable de l'application des correctifs du système d'exploitation des nœuds Kubernetes exécutant des charges de travail PHI. Votre réponse diffère selon une variable du portail — laquelle et comment ?</summary>

A : `gke_cluster_mode`. Sur `AUTOPILOT` (valeur par défaut), Google gère le provisionnement des nœuds, le durcissement du système d'exploitation et l'application des correctifs — cela relève du côté Google de la ligne de responsabilité partagée (couvert par le BAA). Sur `STANDARD`, la gestion des nœuds est configurée par vos soins (le module définit les paramètres de mise à niveau/réparation automatique et les paramètres Shielded, mais la responsabilité — et le périmètre d'audit — vous incombe).
</details>

<details>
<summary>Q2 : Associez l'article 17 du RGPD (droit à l'effacement) pour les sauvegardes à un contrôle déployé.</summary>

A : Destruction cryptographique CMEK (crypto-shredding) : les données Cloud SQL *et leurs sauvegardes* sont chiffrées sous la clé `cloudsql-{prefix}-key`. La destruction des versions de cette clé rend l'ensemble — y compris les sauvegardes que vous ne pouvez pas modifier individuellement — définitivement illisible. Associez cette action au cycle de vie de suppression `backup_retention_days` du bucket de sauvegarde pour la minimisation des données.
</details>

<details>
<summary>Q3 : Scénario — seul le service de paiement traite les données de titularisation de carte, mais le CISO souhaite que les contrôles PCI (application de VPC-SC, CMEK, journalisation Data Access) soient appliqués à l'ensemble des 40 projets de l'organisation. Que conseillez-vous ?</summary>

A : Réduisez le périmètre (scope down). Le PCI-DSS s'applique à l'environnement de données des porteurs de cartes (CDE) ; appliquer des contrôles maximaux partout multiplie les coûts (volume des journaux Data Access) et les frictions opérationnelles (ruptures liées à VPC-SC) sans réduire le risque du CDE. Isolez les charges de travail concernées dans des projets ou dossiers dédiés, appliquez le profil strict à cet endroit (le modèle de périmètre par projet de cette plateforme s'y prête naturellement) et documentez la segmentation comme limite de périmètre.
</details>

**Au-delà des modules** — Non implémenté, à étudier séparément :
- **Assured Workloads** — dossiers de régime de conformité (FedRAMP, contrôles souverains européens) qui pré-appliquent des contraintes de localisation et de personnel : `gcloud assured workloads list --organization=ORG_ID --location=us-central1` (**Console > Compliance > Assured Workloads**).
- **Access Transparency & Access Approval** — journaux des actions du *personnel de Google* sur vos contenus, et mécanisme d'approbation préalable à un tel accès ; filtrez l'explorateur de journaux (Logs Explorer) sur `cloudaudit.googleapis.com%2Faccess_transparency`. Transparency = enregistrement passif, Approval = contrôle actif ; Access Approval nécessite Access Transparency, et tous deux dépendent d'un abonnement de support ou d'organisation éligible (vérifiez l'éligibilité actuelle).
- **Rapports de posture de conformité SCC** — association des findings aux référentiels CIS GCP Foundations, PCI-DSS, NIST 800-53, ISO 27001 dans SCC Premium (**SCC > Compliance**).
- **Règles d'organisation pour la conformité** — par exemple `constraints/gcp.resourceLocations` pour la régionalisation et `constraints/gcp.restrictServiceUsage` pour empêcher l'utilisation de services hors périmètre dans un dossier réglementé ; configurées sur le dossier qui contient les projets concernés afin que chaque projet en hérite.
- **Documentation de conformité** — portail des rapports de conformité de Google (SOC 2, certificats ISO), processus BAA HIPAA et liste des services éligibles, conditions de résidence des données et de traitement des données. L'examen s'attend à ce que vous sachiez que vous héritez des certifications de infrastructure de Google tout en devant certifier vous-même votre configuration et vos processus.

**⚠️ Piège d'examen** — « Google Cloud est conforme PCI-DSS / HIPAA, mon application l'est donc par conséquent » est toujours faux. La conformité n'est héritée que pour les couches gérées par Google ; vos configurations d'IAM, de réseau, de chiffrement et de journalisation — exactement les variables que cette plateforme expose — restent de votre responsabilité, et un bucket mal configuré échouera à l'audit quels que soient les certificats détenus par Google.
