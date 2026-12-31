---
title: "Préparation à la section 5 du PCA : Gestion du déploiement"
description: "Préparez-vous à la section 5 de l'examen Professional Cloud Architect (PCA) — gestion du déploiement — grâce aux labs pratiques RAD sur Google Cloud."
---

<!-- translated-from: docs/certification/PCA_Section_5_Exploration_Guide.md @ 2ea88681 sha256:9f2d1946b0e7 -->

# Guide de préparation à la certification PCA : Section 5 — Gestion du déploiement (~12,5 % de l'examen) {#pca-certification-preparation-guide-section-5--managing-implementation-125-of-the-exam}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-training/certification/pca_section5.png" alt="Guide de préparation à la certification PCA : Section 5 — Gestion du déploiement (~12,5 % de l'examen)" style={{maxWidth: "100%", borderRadius: "8px"}} />

> 📚 **Guide d'examen officiel :** [Certification Professional Cloud Architect](https://cloud.google.com/learn/certification/cloud-architect) — vérifiez toujours la pondération des sections par rapport au guide d'examen Google Cloud actuel.

Gérer le déploiement consiste à rendre les autres équipes performantes : fournir des parcours balisés (paved paths), des garde-fous et des modèles d'accès programmatiques. La plateforme RAD elle-même constitue le cas d'usage — une architecture Terraform/OpenTofu à quatre paliers que les équipes de développement consomment via un portail, avec des validations qui rejettent les mauvaises configurations au moment du plan et une hygiène de registre intégrée. Déployez n'importe quel profil à partir de la [carte des labs](PCA_Certification_Guide.md) ; le profil **Sécurité et livraison** (Security and delivery) met en valeur le plus d'artefacts. Modules utilisés : les quatre, avec un accent sur les scripts partagés de la plateforme et les validations au moment du plan.

---

## 5.1 Conseiller les équipes de développement et d'exploitation {#51-advising-development-and-operation-teams}

> ⏱ ~60 min · 💰 aucun coût supplémentaire · ⚙️ Prérequis : n'importe quel profil déployé

**Pourquoi l'examen s'y intéresse** — Les architectes sont des conseillers : ils codifient les standards pour que les équipes ne puissent pas facilement commettre d'erreurs, choisissent les approches de gestion d'API et de test, et définissent les politiques relatives aux artefacts et aux dépendances. Les scénarios d'examen demandent quel conseil ou quel garde-fou prévient un échec décrit.

**Comment RAD l'implémente** — Trois modèles de conseil sont observables dans le code :

*Parcours balisé avec garde-fous.* Les modules du socle exposent une surface de variables rigoureusement sélectionnée et rejettent les mauvaises configurations au moment du plan — App_GKE intègre 32 préconditions (instances min ≤ max, exhaustivité de l'IAP, exigences de PVC, prérequis CDN/Armor, limites de longueur de nom ≤ 55 caractères, `gateway_backend_stage` doit exister). Les équipes disposent d'un grand pouvoir d'expression ; l'équipe de plateforme s'assure du respect des invariants. Il s'agit de « conseiller par l'outillage », et c'est ainsi que l'examen attend que les standards passent à l'échelle au-delà de la documentation.

*Politique d'artefacts.* Artifact Registry est auto-découvert ou créé (`shared-repo-{prefix}`), avec des règles de nettoyage — `max_images_to_retain` (par défaut `7`), `delete_untagged_images` (par défaut `true`), `image_retention_days` (par défaut `30`) —, ainsi qu'un chiffrement CMEK (`enable_artifact_registry_cmek`) et une analyse des vulnérabilités facultatifs. Les tiers dépendants ne sont pas téléchargés depuis Internet au moment de l'exécution : les images requises (par exemple, Cloud SQL Auth Proxy) sont copiées dans AR à l'aide de Crane avec **comparaison de empreintes (digest comparison)** — un tag existant est écrasé lorsque son empreinte ne correspond plus à la source, de sorte qu'un miroir obsolète ou altéré n'est jamais utilisé silencieusement.

*Valeurs par défaut opérationnelles.* Les outils clients de base de données sont fournis sous la forme d'une image dédiée, les jobs d'initialisation sont des citoyens de première classe (`initialization_jobs` avec un ordre `depends_on_jobs`) et la purge des révisions/images maintient les environnements propres sans effort pour l'équipe.

**Essayez par vous-même**

1. Examinez cinq des préconditions au moment du plan d'App_GKE ; pour chacune, écrivez l'incident de production qu'elle évite.
2. Violez délibérément l'une d'elles dans le portail (par exemple, `min_instance_count = 5`, `max_instance_count = 2`) et observez l'erreur au moment du plan — le message indique les variables concernées et la correction à apporter.
3. Inspectez la politique d'artefacts en vigueur :

```bash
gcloud artifacts repositories describe <repo-name> \
  --location=<region> \
  --format="yaml(cleanupPolicies,vulnerabilityScanningConfig)"
```

4. Vous savez que cela a fonctionné lorsque la mauvaise configuration n'a jamais atteint un apply, et que le dépôt affiche des règles de nettoyage qu'aucun développeur n'a eu à écrire.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Des équipes de développement déploient continuellement des conteneurs qui récupèrent un sidecar tiers depuis Docker Hub au moment de l'exécution, provoquant des pannes lors de la limitation des taux (rate-limiting) du registre. Que conseillez-vous, et quelle subtilité rend un miroir naïf dangereux ?</summary>

A : Mettez en miroir les images tierces requises dans votre propre Artifact Registry et déployez exclusivement à partir de là — comme le fait cette plateforme pour Cloud SQL Auth Proxy. La subtilité : un tag peut dériver silencieusement en amont, le miroir doit donc comparer les empreintes (comme le fait cette plateforme avec Crane) plutôt que de supposer que « le tag existe = à jour » ; sinon, vous restez épinglé indéfiniment sur une image obsolète ou incorrecte.
</details>

<details>
<summary>Q2 : Les standards écrits d'une équipe de plateforme sont ignorés. Que démontre ce dépôt comme alternative scalable ?</summary>

A : Encodez les standards sous forme de validations au moment du plan et de variables de module sélectionnées — il devient impossible de violer le standard plutôt que de simplement le documenter. Les mauvaises configurations échouent avec des messages d'erreur exploitables avant qu'une quelconque ressource ne soit créée, ce qui coûte moins cher qu'un échec en production et est plus rapide qu'une validation par revue humaine.
</details>

**Au-delà des modules** — Étudiez ce que le conseil couvre au-delà des garde-fous IaC : la sélection de la gestion d'API (Apigee pour la monétisation/l'analytique/la médiation héritée par rapport à API Gateway pour l'exposition serverless légère), les frameworks de test (unitaires/intégration/charge et où chacun s'exécute dans la CI), Database Migration Service pour conseiller sur les migrations de données, et **Gemini Cloud Assist** en tant qu'assistant IA que les équipes peuvent utiliser pour concevoir, déployer, dépanner et optimiser les charges de travail (il apparaît à la fois dans les sections 1.2 et 5.1 du guide actuel). Essayez de créer une API Gateway dans un projet bac à sable pour ressentir la différence avec le périmètre d'Apigee.

**⚠️ Piège d'examen** — « Stocker les images dans Container Registry » est une réponse obsolète : Container Registry est déprécié au profit d'Artifact Registry, qui ajoute l'IAM par dépôt, les règles de nettoyage, les CMEK et l'analyse — fonctionnalités dont dépend cette plateforme.

---

## 5.2 Interagir avec Google Cloud par programmation {#52-interacting-with-google-cloud-programmatically}

> ⏱ ~60 min · 💰 aucun coût supplémentaire · ⚙️ Prérequis : n'importe quel profil déployé + Cloud Shell ou un poste de travail avec `gcloud`

**Pourquoi l'examen s'y intéresse** — L'examen teste la maîtrise de la surface programmatique : IaC déclaratif par rapport à la CLI impérative, quand utiliser l'une ou l'autre, et comment fonctionne l'authentification sans fichiers de clés. Attendez-vous à des questions du type « quelle commande / quelle approche ».

**Comment RAD l'implémente** — Le portail compile vos choix de variables et exécute le cycle de vie OpenTofu (`tofu init → plan → apply`) pour vous — chaque déploiement que vous avez effectué dans ces guides était une interaction programmatique. Les modules démontrent également la *limite* de l'IaC déclaratif : là où le provider présente des lacunes, ils font appel délibérément à `gcloud` — par exemple, les add-ons GKE sont activés via `gcloud container clusters update --enable-secret-manager`, les jobs Cloud Run sont exécutés avec `gcloud run jobs execute --wait`, et la découverte exécute `gcloud compute networks subnets list --filter=...` au sein de scripts de données externes. L'emprunt d'identité de compte de service (`--impersonate-service-account` et la variable `impersonation_service_account`) est utilisé partout au lieu de fichiers de clés.

**Essayez par vous-même**

1. Déclenchez un déploiement depuis le portail — en arrière-plan, il exécute la moitié en lecture seule du cycle de vie (init → validate → plan) avant tout apply, rejetant les configurations invalides au moment du plan.
2. Croisez l'état déclaré avec l'état réel de manière impérative :

```bash
gcloud run services list --region=us-central1
gcloud sql instances list
gcloud container clusters list
```

3. Notez où la plateforme sort délibérément du cadre de l'IaC déclaratif : la découverte est alimentée par des appels `gcloud ... --format=json` (par exemple, la découverte de sous-réseau), et les add-ons sont activés/désactivés avec des commandes impératives `gcloud` là où le provider présente des lacunes.
4. Vous savez que cela a fonctionné lorsque le plan ne montre aucune différence inattendue (vérité déclarative) et que les listes `gcloud` y correspondent (observation impérative).

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Un opérateur a « rapidement corrigé » la limite de mémoire d'un service avec `gcloud run services update`. Que se passe-t-il lors du prochain déploiement de la plateforme, et comment l'examen appelle-t-il cela ?</summary>

A : Une dérive de configuration (drift) — le prochain `tofu apply` rétablit la modification manuelle à la valeur déclarée (ou l'affiche comme une différence au moment du plan). L'examen attend que la dérive soit résolue en modifiant la déclaration (la variable du portail), jamais par des correctifs impératifs répétés ; l'IaC est la source de vérité.
</details>

<details>
<summary>Q2 : Un système de CI doit appeler les API GCP en tant que compte de service privilégié sans stocker de clé JSON. Quels modèles cette plateforme utilise-t-elle ?</summary>

A : L'emprunt d'identité de compte de service (service-account impersonation) — les appelants disposant de droits `roles/iam.serviceAccountUser` / token-creator agissent en tant que compte de service cible via `--impersonate-service-account`, recevant des jetons à courte durée de vie (les modules transmettent `impersonation_service_account` à l'authentification du provider et aux appels gcloud). Sur GKE, Workload Identity associe les comptes de service Kubernetes aux comptes de service GCP de la même manière, sans clés. Les clés JSON à longue durée de vie constituent la fausse réponse.
</details>

**Au-delà des modules** — La surface programmatique de l'examen est plus vaste : Cloud Shell Editor, Cloud Shell Terminal et Cloud Code, `gsutil` et son remplacement moderne `gcloud storage`, `bq` pour BigQuery, les bibliothèques clientes (Python/Java/Node) avec l'ordre de résolution des Application Default Credentials, les émulateurs locaux (Pub/Sub, Firestore, Spanner, Bigtable) et le comportement des quotas/nouvelles tentatives d'API (backoff exponentiel sur `429`/`5xx`). L'examen de renouvellement mentionne également **Gemini Code Assist**, l'assistant de codage IA dans Cloud Shell Editor, Cloud Code et les EDI. Entraînez-vous dans Cloud Shell : `gcloud config list`, `gcloud auth application-default login` et un démarrage rapide (quickstart) de bibliothèque cliente de bout en bout.

**⚠️ Piège d'examen** — `gcloud auth login` (votre utilisateur) et Application Default Credentials (`gcloud auth application-default login`, ce que voient les bibliothèques clientes) sont des magasins d'identifiants distincts. Un script qui fonctionne dans votre terminal mais échoue avec l'erreur « could not find default credentials » dans le code en est le symptôme classique — et un distracteur récurrent de l'examen.
