---
title: "Préparation à la section 4 de PSE : gestion des opérations"
description: "Préparez la section 4 de l'examen Professional Cloud Security Engineer (PSE) — gestion des opérations — avec les labs pratiques RAD sur Google Cloud."
---

<!-- translated-from: docs/certification/PSE_Section_4_Exploration_Guide.md @ 2ea88681 sha256:f4797f4f507c -->

# Guide de préparation à la certification PSE : Section 4 — Gestion des opérations (~19 % de l'examen) {#pse-certification-preparation-guide-section-4--managing-operations-19-of-the-exam}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-training/certification/pse_section4.png" alt="PSE Certification Preparation Guide: Section 4 — Managing operations (~19% of the exam)" style={{maxWidth: "100%", borderRadius: "8px"}} />

> 📚 **Guide d'examen officiel :** [Certification Professional Cloud Security Engineer](https://cloud.google.com/learn/certification/cloud-security-engineer) — vérifiez toujours la pondération des sections par rapport au guide d'examen Google Cloud actuel.

Ce guide couvre la section 4 de l'examen Professional Cloud Security Engineer. Les modules socles pertinents : `Services_GCP` (Binary Authorization, Artifact Registry, journalisation d'audit, SCC, surveillance), `App_CloudRun`/`App_GKE` (CI/CD avec attestation, journalisation d'audit, surveillance) et `App_Common` (signature d'image). Déployez le profil **secure-platform** avec `binauthz_evaluation_mode = "REQUIRE_ATTESTATION"` ainsi qu'un module applicatif avant de commencer.

---

## 4.1 Automatisation de la sécurité des infrastructures et des applications {#41-automating-infrastructure-and-application-security}

> ⏱ ~2,5 h · 💰 faible — minutes Cloud Build + scans Container Analysis · ⚙️ Nécessite : secure-platform (`enable_binary_authorization`, `enable_vulnerability_scanning`) ; module applicatif avec `enable_cicd_trigger` pour le pipeline complet

**Pourquoi l'examen aborde ce sujet** — La sécurité de la chaîne d'approvisionnement logicielle est fortement testée : détection des vulnérabilités par scan au push (scan-on-push), blocage des déploiements selon les résultats des scans, attestations cryptographiques (qui signe, avec quelle clé, vérifié par qui), modes d'évaluation et d'application de Binary Authorization pour GKE et Cloud Run, durcissement et correction automatisés des machines virtuelles et des images de conteneurs, ainsi qu'à grande échelle la détection des politiques et des dérives.

**Comment RAD l'implémente** — La chaîne complète lorsque `enable_binary_authorization = true` (par défaut `false`) avec `binauthz_evaluation_mode` (par défaut `ALWAYS_ALLOW` ; également `REQUIRE_ATTESTATION`, `ALWAYS_DENY`) :

1. **Clé de signature** — une clé de signature asymétrique KMS (RSA 2048, SHA-256). `Services_GCP` crée `binauthz-{prefix}-signer` dans le trousseau `binauthz-{prefix}-keyring` ; la couche applicative utilise le trousseau `{project}-binauthz-keyring` avec la clé `binauthz-signer`. Les deux chemins de création sont idempotents et restaurent/activent la version 1 si elle était programmée pour destruction.
2. **Attestateur** — une note Container Analysis (`binauthz-{prefix}-note`) enveloppée par l'attestateur `binauthz-{prefix}-pipeline-attestor` portant la clé publique KMS.
3. **Politique** — importée via `gcloud container binauthz policy import` de manière *additive* : la politique actuelle est exportée, l'attestateur est ajouté à `requireAttestationsBy` uniquement s'il est absent (de sorte que plusieurs tenants coexistent), mode d'évaluation `REQUIRE_ATTESTATION`, mode d'application bloquer et journaliser (block-and-audit-log), et motifs de liste blanche pour les images système Google (`gke.gcr.io/*`, `gcr.io/cloudrun/*`, `gcr.io/cloud-sql-connectors/*`, ...). La politique survit par conception à une destruction (destroy).
4. **Application cluster/service** — les clusters GKE appliquent la politique Binary Authorization singleton du projet lorsqu'elle est activée ; Cloud Run respecte la politique du projet.
5. **Signature du pipeline** — le déclencheur Cloud Build (`enable_cicd_trigger` + `cicd_trigger_config`, motif de branche par défaut `^main$`) effectue le build avec Kaniko, puis exécute `gcloud beta container binauthz attestations sign-and-create` par rapport à la clé KMS ; les images du premier déploiement sont signées par la couche applicative afin que le premier apply ne se bloque pas en interblocage (deadlock). L'IAM du compte de service Cloud Build est ajusté en conséquence : `roles/binaryauthorization.attestorsViewer`, `roles/cloudkms.signerVerifier`, `roles/containeranalysis.notes.attacher`.
6. **Scan de vulnérabilités** — `enable_vulnerability_scanning` (par défaut `false`) active les API Container Analysis + On-Demand Scanning et active le scan au push pour le dépôt Artifact Registry (activation héritée, sinon désactivée) ; le compte de service de build obtient `roles/containeranalysis.occurrences.viewer` pour lire les résultats.

L'IaC en tant qu'automatisation de la sécurité apparaît également sous forme de correction des dérives : un nouveau déploiement annule les modifications IAM hors bande, et les sondes au moment du plan (récupération de clé KMS, vérifications des permissions) auto-réparent la base de référence de sécurité. Les clusters GKE activent en outre le tableau de bord de posture de sécurité (posture de base + scan de vulnérabilités de base) et s'exécutent sur le canal de publication `REGULAR` avec des nœuds blindés (Shielded nodes) (Secure Boot + surveillance de l'intégrité) sur des pools de nœuds STANDARD.

**Essayer**
1. Dans **Console > Security > Binary Authorization**, examinez la politique : règle par défaut `REQUIRE_ATTESTATION`, votre attestateur répertorié, application définie sur « Bloquer et journaliser l'audit » (Block and audit log).
```bash
gcloud container binauthz policy export
gcloud container binauthz attestors list
gcloud artifacts docker images list \
  us-central1-docker.pkg.dev/$GOOGLE_PROJECT_ID/shared-repo-<prefix> \
  --show-occurrences --occurrence-filter='kind="VULNERABILITY"' --limit=5
```
2. Test négatif — déployez une image publique non signée et observez l'échec de l'admission :
```bash
gcloud run deploy binauthz-test --image=docker.io/library/nginx:latest \
  --region=us-central1 --no-allow-unauthenticated
# Expect: "Container image ... must be attested by attestor projects/.../attestors/..."
```
3. Dans **Artifact Registry > repository > image > Vulnerabilities**, examinez les résultats CVE par condensé (digest) après un push.
4. Vous savez que cela a fonctionné lorsque le déploiement non signé est rejeté avec une violation de Binary Authorization tandis que l'image construite par le pipeline et attestée se déploie proprement.

**Vérifier vos connaissances**
<details>
<summary>Q1 : Scénario — un développeur contourne la CI et exécute `gcloud run deploy` avec une image construite sur son ordinateur portable. Avec le profil secure-platform, que se passe-t-il et pourquoi ?</summary>

A : Le déploiement est rejeté. La politique Binary Authorization exige une attestation de l'attestateur du pipeline ; seul Cloud Build (détenant `roles/cloudkms.signerVerifier` sur la clé de signature) crée des attestations, et ce uniquement après la construction de l'image. Une image provenant d'un ordinateur portable n'a pas d'attestation, donc `ENFORCED_BLOCK_AND_AUDIT_LOG` la bloque et écrit une entrée de journal d'audit.
</details>

<details>
<summary>Q2 : Quelle est la différence entre `ALWAYS_ALLOW`, `REQUIRE_ATTESTATION` et `ALWAYS_DENY`, et quand utiliseriez-vous chacun d'eux ?</summary>

A : `ALWAYS_ALLOW` admet tout (phase de déploiement/amorçage — la valeur par défaut du module pour que les premiers déploiements réussissent) ; `REQUIRE_ATTESTATION` n'admet que les images ayant une signature valide provenant des attestateurs requis (production en régime permanent) ; `ALWAYS_DENY` bloque tous les nouveaux déploiements (gel d'urgence lors d'un incident). L'application (enforcement) par rapport au mode simulation (dry-run) est un axe distinct : le mode simulation consigne les violations potentielles sans les bloquer.
</details>

<details>
<summary>Q3 : Pourquoi le module importe-t-il la politique Binary Authorization de manière additive au lieu de la déclarer comme une ressource Terraform classique ?</summary>

A : La politique est un **singleton** de projet. Une ressource classique détenue par l'état d'un tenant écraserait les exigences d'attestateur de tous les autres tenants à chaque apply. L'opération d'exportation-fusion-importation ajoute l'attestateur de ce déploiement uniquement s'il est absent, ce qui rend plusieurs déploiements indépendants sûrs — et la politique survit intentionnellement à la destruction pour que les autres tenants conservent leur protection.
</details>

**Au-delà des modules** — Non implémenteés : faire échouer le build sur la criticité des CVE (les résultats du scan existent ; une étape de filtrage interrogeant Container Analysis et abandonnant en cas de résultats CRITICAL vous est laissée — essayez `gcloud artifacts docker images scan IMAGE --format="value(response.scan)"` puis `gcloud artifacts docker images list-vulnerabilities SCAN_ID`), validation continue (revalidation post-déploiement des pods en cours d'exécution), création et durcissement automatisés d'images de VM (images dorées, familles d'images) et gestion des correctifs OS pour les parcs de VM (`gcloud compute os-config patch-jobs execute`), alertes de surveillance de l'intégrité des VM blindées (Shielded VM), politique en tant que code avec Policy Controller/OPA (la fonctionnalité de flotte `configure_policy_controller` existe dans `Services_GCP`, proposée uniquement dans un projet que vous apportez, mais la création de contraintes est hors scope), ainsi qu'à grande échelle la détection des postures et des dérives — posture de sécurité de Security Command Center (gestion de la posture de sécurité dans le cloud), contraintes de politique d'organisation personnalisées et modules personnalisés pour Security Health Analytics.

**⚠️ Piège d'examen** — Le scan de vulnérabilités *informe*, Binary Authorization *applique* — le scan seul ne bloque jamais un déploiement. Inversement, Binary Authorization vérifie les signatures, pas les CVE : une image attestée mais vulnérable se déploie à moins que votre pipeline refuse de l'attester. L'examen s'attend à ce que vous connectiez le scan → l'attestation conditionnelle → l'application.

---

## 4.2 Configuration de la journalisation, de la surveillance et de la détection {#42-configuring-logging-monitoring-and-detection}

> ⏱ ~2 h · 💰 modéré si la journalisation DATA_READ est laissée active (volume de logs) · ⚙️ Nécessite : secure-platform (`enable_audit_logging`, `enable_security_command_center`, `enable_scc_notifications`)

**Pourquoi l'examen aborde ce sujet** — Vous devez connaître les quatre types de journaux d'audit Cloud (Admin Activity toujours actif et gratuit ; Data Access sur option, sauf BigQuery ; System Event ; Policy Denied), la manière d'activer les journaux d'accès aux données (Data Access) par service, la façon dont les constatations (findings) SCC sont produites et acheminées, ainsi que la manière de concevoir l'accès aux journaux, leur conservation (rétention) et leur exportation.

**Comment RAD l'implémente** —
- **Configuration des journaux d'audit** — `enable_audit_logging` (par défaut `false`, disponible de manière identique dans `Services_GCP`, `App_CloudRun` et `App_GKE`) : une configuration d'audit IAM pour tous les services activant `ADMIN_READ`, `DATA_READ` et `DATA_WRITE` (ADMIN_WRITE est toujours actif), plus des configurations explicites par service pour `secretmanager.googleapis.com` et `cloudkms.googleapis.com` (DATA_READ + DATA_WRITE) afin que les lectures de secrets et l'utilisation de clés soient toujours attestées.
- **Enregistrement SCC** — `enable_security_command_center` (par défaut `false`) active l'API `securitycenter.googleapis.com` et crée le topic Pub/Sub `scc-{prefix}-findings`. `enable_scc_notifications` (par défaut `false`) provisionne l'identité du service de notification SCC, lui accorde `roles/pubsub.publisher` sur le topic, puis — uniquement si une sonde de permission au niveau de l'organisation (`gcloud scc notifications list --organization=...`) réussit — crée une configuration de notification SCC filtrée sur les constatations `state="ACTIVE"` pour ce projet. En l'absence de `roles/securitycenter.notificationConfigEditor` au niveau de l'organisation, la configuration est ignorée avec un avertissement au lieu de faire échouer l'apply. Les deux paramètres SCC ne sont proposés que lorsque vous déployez dans un projet qui vous appartient ; un projet géré par RAD les supprime du formulaire, car la configuration de notification est une ressource au niveau de l'organisation.
- **Surveillance et alertes** — `Services_GCP` crée des politiques d'alerte d'infrastructure pilotées par `alert_cpu_threshold` / `alert_memory_threshold` / `alert_disk_threshold` (toutes par défaut `80`) avec des canaux de messagerie provenant de `configure_email_notification` + `notification_alert_emails` ; les modules applicatifs créent des canaux à partir de `support_users`, un `alert_policies` personnalisé (type de métrique, comparaison, seuil, durée) ciblant le service, un tableau de bord et — pour les points de terminaison accessibles publiquement — un test de disponibilité synthétique (synthetic uptime check) plus une alerte d'échec provenant de `uptime_check_config`. Les clusters GKE intègrent la journalisation des clusters pour les composants système et les charges de travail ainsi que Managed Prometheus.
- **Journalisation des requêtes et du trafic Edge** — le service backend protégé par Cloud Armor consigne chaque requête au taux d'échantillonnage maximal, vous fournissant des journaux de verdict WAF pour les travaux de détection.

**Essayer**
1. Activez les indicateurs d'audit/SCC et redéployez. Dans **Console > IAM & Admin > Audit Logs**, confirmez que "All services" affiche Admin Read / Data Read / Data Write activés, avec Secret Manager et KMS configurés individuellement.
2. Générez et trouvez un événement d'accès aux données :
```bash
gcloud secrets versions access latest --secret=secret-<instance>-<service> >/dev/null
gcloud logging read \
  'logName:"cloudaudit.googleapis.com%2Fdata_access" AND protoPayload.serviceName="secretmanager.googleapis.com"' \
  --limit=5 --format="table(timestamp, protoPayload.authenticationInfo.principalEmail, protoPayload.methodName)"
```
3. Connectez les constatations à un consommateur et observez leur flux :
```bash
gcloud pubsub subscriptions create scc-tap --topic=scc-<prefix>-findings
gcloud pubsub subscriptions pull scc-tap --auto-ack --limit=5
```
   Dans **Security > Security Command Center > Findings**, filtrez sur votre projet et comparez avec ce qui arrive sur la souscription (seules les constatations ACTIVE passent le filtre).
4. Vous savez que cela a fonctionné lorsque votre propre appel `AccessSecretVersion` apparaît dans les journaux d'accès aux données (Data Access) et qu'une constatation SCC (par exemple, de Security Health Analytics) atterrit dans la subscription (pull) Pub/Sub.

**Vérifier vos connaissances**
<details>
<summary>Q1 : Scénario — le SOC demande la preuve de chaque lecture de secret au cours des 30 derniers jours. Projet par défaut, rien n'est activé. Pouvez-vous la fournir et que modifie la plateforme ?</summary>

A : Non — `AccessSecretVersion` est un événement DATA_READ, et les journaux d'audit d'accès aux données sont désactivés par défaut (sauf BigQuery). Les preuves n'existent qu'à partir du moment où ils sont activés. Le paramètre `enable_audit_logging` de la plateforme les active à l'échelle du projet ainsi que des configurations explicites pour Secret Manager/KMS ; la leçon de l'examen est d'activer les journaux d'accès aux données pour les services sensibles *avant* l'incident.
</details>

<details>
<summary>Q2 : Pourquoi le module achemine-t-il les constatations SCC vers Pub/Sub plutôt que de s'appuyer sur le tableau de bord SCC ?</summary>

A : Pub/Sub rend les constatations exploitables par des machines en quasi temps réel — ingestion SIEM, création de tickets, remédiation automatisée — et découple les producteurs des consommateurs. Un tableau de bord nécessite qu'un humain le consulte. Notez l'exigence au niveau de l'organisation : les configurations de notification sont des ressources d'organisation, d'où la sonde de permission et l'ignorance gracieuse (graceful skip).
</details>

<details>
<summary>Q3 : Un apply réussit mais aucune configuration de notification SCC n'existe et le journal affiche un avertissement concernant les permissions au niveau de l'organisation. Est-ce un bug ?</summary>

A : Non — c'est le mode dégradé documenté. La création d'une configuration de notification SCC nécessite `roles/securitycenter.notificationConfigEditor` au niveau de l'organisation ; le module sonde d'abord et ignore avec un avertissement afin qu'un compte de service étendu au projet puisse tout de même tout déployer. Attribuez le rôle d'organisation et redéployez pour obtenir la configuration.
</details>

**Au-delà des modules** — Non implémentés : journaux réseau — flux VPC (VPC Flow Logs) (`gcloud compute networks subnets update SUBNET --enable-flow-logs --logging-flow-sampling=1.0`), journalisation des règles de pare-feu Cloud NGFW, récepteurs de journaux (log sinks)/récepteurs agrégés vers BigQuery/GCS/Pub-Sub (`gcloud logging sinks create`), verrouillage de bucket (Bucket Lock)/rétention verrouillée pour la conformité WORM, Log Analytics, Cloud IDS, Packet Mirroring, spécificités de la détection des menaces sur les événements/conteneurs (Event Threat Detection / Container Threat Detection) (SCC Premium), Security Command Center Enterprise et Google SecOps (SIEM/SOAR) pour l'exportation des journaux vers des systèmes de sécurité externes et pour la réponse et la remédiation aux incidents avec des dossiers (cases) et des playbooks. Étude de conception : vues de journaux + `roles/logging.viewAccessor` pour l'accès analyste selon le moindre privilège ; conservation de 400 jours via les récepteurs pour les journaux d'activité d'administration (Admin Activity).

**⚠️ Piège d'examen** — Les journaux d'audit Admin Activity sont toujours actifs, gratuits et ne peuvent pas être désactivés ; les journaux Data Access sont sur option, facturés selon le volume de journaux, et peuvent s'avérer coûteux à grande échelle (en particulier `storage.googleapis.com` DATA_READ). « Tout activer partout » est un piège de coût ; « compter sur les valeurs par défaut pour la criminalistique » est un piège de preuve. Ciblez délibérément la journalisation des accès aux données — comme l'illustrent les surcharges explicites Secret Manager/KMS du module.
