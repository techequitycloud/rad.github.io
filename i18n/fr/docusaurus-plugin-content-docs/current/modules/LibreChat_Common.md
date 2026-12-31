---
title: "LibreChat Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module LibreChat — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/LibreChat_Common.md @ 2ea88681 sha256:eb449baebff3 -->

# LibreChat Common — Configuration partagée de l'application {#librechat-common--shared-application-configuration}

`LibreChat_Common` est la **couche d'application partagée** pour LibreChat. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à LibreChat sur laquelle s'appuient [LibreChat_GKE](LibreChat_GKE.md) et [LibreChat_CloudRun](LibreChat_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais cette couche directement — elle ne possède aucune entrée d'UI de déploiement propre — mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement LibreChat, consultez les guides de plateforme ([LibreChat_GKE](LibreChat_GKE.md), [LibreChat_CloudRun](LibreChat_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par LibreChat_Common | Où cela apparaît |
|---|---|---|
| Secrets cryptographiques | Génère `CREDS_KEY`, `CREDS_IV`, `JWT_SECRET`, `JWT_REFRESH_SECRET` et `MONGO_URI` et les stocke dans **Secret Manager** | Récupération via Secret Manager (voir ci-dessous) |
| Image de conteneur | Éingle l'image officielle de LibreChat (`ghcr.io/danny-avila/librechat`) et la met en miroir dans Artifact Registry | Sortie `container_image` du déploiement de la plateforme |
| Connectivité de base de données | Gère l'URI MongoDB — trois modes : URI explicite (utilisé par défaut, via le propre sidecar/helper `mongo:7` de chaque appelant), configuration Firestore manuelle ou auto-provisionnement Firestore ENTERPRISE (opt-in) | Secret `MONGO_URI` ; §Base de données ci-dessous |
| Stockage objets | Déclare un bucket **Cloud Storage** (suffixe `uploads`) ; LibreChat ne l'utilise pas, les fichiers importés se trouvent sur le disque partagé | Sortie `storage_buckets` |
| Liaison de port | Définit `container_port = 3080` — le port du serveur Express de LibreChat | Configuration du service / de la révision |
| Paramètres principaux | Définit l'environnement de base de LibreChat (`HOST`, `NODE_ENV`, `APP_TITLE`, `TRUST_PROXY`, `ALLOW_REGISTRATION`, `DOMAIN_CLIENT`, `DOMAIN_SERVER`) | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit la configuration par défaut de la sonde de démarrage et de la sonde de vivacité, ciblant le chemin racine de LibreChat (`/`) avec un délai de démarrage généreux | Observabilité dans les guides de plateforme |

---

## 2. Secrets générés automatiquement dans Secret Manager {#2-auto-generated-secrets-in-secret-manager}

Cinq secrets principaux de LibreChat sont générés automatiquement lors du premier apply et stockés dans Secret Manager. Deux autres (`scram-password`, `firestore-host`) sont ajoutés uniquement lorsque le chemin d'auto-provisionnement compatible MongoDB de Firestore est actif (§3) — ce qui, considéré purement comme le comportement en variable brute de `LibreChat_Common`, se déclenche chaque fois que `mongodb_uri` et `firestore_mongodb_host` sont tous deux laissés vides. Ce n'est **cependant pas ce que fait un déploiement de plateforme par défaut** : aucun des appelants réels (`LibreChat_CloudRun`, `LibreChat_GKE`) n'invoque jamais ce module en laissant les deux vides avec ses propres valeurs par défaut — Cloud Run transmet toujours son URI de sidecar `mongo:7` intra-pod, et GKE calcule toujours un URI de service helper `mongo:7` intra-espace de noms lorsque son propre `mongodb_uri` est vide (voir §3, mode 1). L'auto-provisionnement Firestore ne s'exécute que lorsqu'un opérateur efface explicitement le paramètre effectif `mongodb_uri` pour l'activer. Tous les secrets sont injectés dans la charge de travail à l'exécution ; aucun texte en clair n'est écrit dans les fichiers d'état ou les journaux.

| Suffixe du secret | Variable d'environnement | Contenu |
|---|---|---|
| `creds-key` | `CREDS_KEY` | Chaîne hexadécimale aléatoire de 32 octets — clé de chiffrement AES-GCM pour les identifiants de fournisseur d'IA enregistrés |
| `creds-iv` | `CREDS_IV` | Chaîne hexadécimale aléatoire de 16 octets — vecteur d'initialisation AES-GCM associé à `CREDS_KEY` |
| `jwt-secret` | `JWT_SECRET` | Chaîne aléatoire de 64 caractères — signe les jetons d'accès utilisateur |
| `jwt-refresh-secret` | `JWT_REFRESH_SECRET` | Chaîne aléatoire de 64 caractères — signe les jetons de rafraîchissement longue durée |
| `mongo-uri` | `MONGO_URI` | Chaîne de connexion MongoDB (explicite ou construite par Firestore) |
| `scram-password` | `SCRAM_PASSWORD` | Mot de passe SCRAM-SHA-256 généré automatiquement pour le principal Firestore UserCreds (mode Firestore uniquement) |
| `firestore-host` | `FIRESTORE_HOST` | Hôte de connexion Firestore compatible MongoDB, stocké en tant que secret car il est inconnu au moment du plan lors de la première création (mode Firestore uniquement) |

Récupérer un secret après le déploiement :

```bash
gcloud secrets list --project "$PROJECT" --filter="name~librechat"
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

> **Traitez `CREDS_KEY` et `CREDS_IV` comme immuables une fois que les utilisateurs commencent à enregistrer des identifiants de fournisseur d'IA.** La rotation de l'une ou l'autre clé rend tous les identifiants stockés indéchiffrables — chaque utilisateur doit ressaisir ses clés d'API.

> **La rotation de `JWT_SECRET` invalide immédiatement toutes les sessions actives.** Planifiez les rotations pendant une fenêtre de maintenance.

---

## 3. Modes de connectivité MongoDB {#3-mongodb-connectivity-modes}

LibreChat nécessite MongoDB. `LibreChat_Common` prend en charge trois chemins de connexion exclusifs :

1. **URI explicite (valeur par défaut de la plateforme, via le câblage par défaut de l'appelant).** Fournissez `mongodb_uri` avec une chaîne de connexion MongoDB complète (`mongodb+srv://...` pour Atlas, `mongodb://...` pour une installation auto-hébergée). L'URI est stocké directement comme secret `MONGO_URI` et le chemin de provisionnement Firestore est entièrement ignoré. C'est également le mode que les deux appelants de la plateforme utilisent par défaut : `LibreChat_CloudRun` transmet toujours son URI de sidecar `mongo:7` intra-pod (`mongodb://127.0.0.1:27017/LibreChat`), et `LibreChat_GKE` via son `main.tf` calcule un URI de service helper `mongo:7` intra-espace de noms (`mongodb://<service>-mongo.<namespace>.svc.cluster.local:27017/LibreChat`) chaque fois que sa propre entrée `mongodb_uri` est vide — aucun d'eux ne transmet jamais de chaîne véritablement vide dans ce module sous les paramètres par défaut.

2. **Configuration Firestore manuelle.** Définissez `firestore_mongodb_host` sur l'point de terminaison compatible MongoDB de Firestore et fournissez `firestore_mongodb_username` et `firestore_mongodb_password`. Le module construit automatiquement l'URI authentifié SCRAM et le stocke dans Secret Manager.

3. **Auto-provisionnement Firestore ENTERPRISE (opt-in — valeur par défaut brute de `LibreChat_Common`, et non celle de la plateforme).** Laissez les trois variables vides lors de l'appel *effectif* vers ce module — ce qui nécessite qu'un opérateur surcharge explicitement `mongodb_uri` sur `LibreChat_CloudRun`/`LibreChat_GKE` à `""`, étant donné qu'aucun des paramètres par défaut de ces modules n'atteint ce module avec un URI vide (voir le mode 1). Lorsque ce chemin s'exécute, le module :
   - Découvre toute base de données Firestore ENTERPRISE gérée en externe (étiquetée Services_GCP).
   - Crée une nouvelle base de données Firestore ENTERPRISE si aucune n'est trouvée (idempotent — sûr en cas de nouvelle tentative).
   - Active l'accès aux données compatible MongoDB via l'API Firestore Admin.
   - Provisionne un utilisateur SCRAM via l'API Firestore UserCreds et stocke l'URI SCRAM dans le secret `mongo-uri`.

   > **La base de données Firestore n'est jamais supprimée lors d'un destroy.** Elle est conservée pour éviter toute perte de données. Supprimez-la manuellement via la Console ou `gcloud firestore databases delete` si vous n'en avez plus besoin.

Inspecter la base de données Firestore et la connexion :

```bash
gcloud firestore databases list --project "$PROJECT"
gcloud firestore databases describe librechat --project "$PROJECT"
```

---

## 4. Image de conteneur {#4-container-image}

`LibreChat_Common` épingle `ghcr.io/danny-avila/librechat` comme image de base et active la mise en miroir des images vers Artifact Registry par défaut. La mise en miroir évite les limites de taux de GitHub Container Registry et améliore la fiabilité des récupérations (*pull*) dans les environnements de production.

Définissez `application_version` sur un tag de version spécifique (par ex. `v0.7.7`) en production pour éviter les mises à niveau non planifiées qui pourraient inclure des modifications de schéma MongoDB cassantes.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`LibreChat_Common` injecte les variables d'environnement suivantes afin que LibreChat démarre correctement lors du premier lancement :

| Variable | Valeur | Objectif |
|---|---|---|
| `HOST` | `0.0.0.0` | Écoute sur toutes les interfaces à l'intérieur du conteneur |
| `NODE_ENV` | `production` | Active les optimisations de production dans Express.js |
| `TRUST_PROXY` | `1` | Nombre d'adresses que Google ajoute à `X-Forwarded-For`. `LibreChat_CloudRun` définit `2` derrière l'équilibreur de charge, sinon `1` ; `LibreChat_GKE` définit `2` avec une passerelle (Gateway), sinon `0`. LibreChat compte les mots de passe erronés par adresse de visiteur |
| `APP_TITLE` | `var.app_title` | Titre dans l'en-tête de l'UI LibreChat et l'onglet du navigateur |
| `DOMAIN_CLIENT` / `DOMAIN_SERVER` | service URL | Requis pour les URI de redirection OAuth et les liens de vérification par e-mail |
| `ALLOW_REGISTRATION` | `var.allow_registration` | Le script de démarrage le définit à partir de `registration` ; `false` se ferme toujours |
| `ALLOW_SOCIAL_LOGIN` | `var.allow_social_login` | Contrôle la connexion sociale OAuth |
| `ALLOW_SOCIAL_REGISTRATION` | dérivé | Vaut par défaut `allow_social_login` lorsqu'il n'est pas défini explicitement |

Les `environment_variables` supplémentaires du module appelant sont fusionnés.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les deux sondes ciblent le chemin racine de LibreChat (`/`), qui renvoie un code HTTP 200 une fois que l'application est entièrement initialisée et connectée à MongoDB.

| Sonde | Type | Chemin | Délai initial | Période | Seuil d'échec |
|---|---|---|---|---|---|
| Démarrage (GKE) | HTTP | `/` | 30 s | 15 s | 12 |
| Vivacité (GKE) | HTTP | `/` | 60 s | 30 s | 3 |
| Démarrage (Cloud Run) | HTTP | `/` | 30 s | 15 s | 10 |
| Vivacité (Cloud Run) | HTTP | `/` | 60 s | 30 s | 3 |

Les seuils d'échec de démarrage généreux laissent le temps à l'établissement de la connexion MongoDB et au chargement des ressources lors du premier démarrage. Contrairement à certaines applications PHP, LibreChat n'émet pas de redirections HTTP sur le chemin racine, de sorte qu'une sonde HTTP standard fonctionne pour les deux plateformes.

---

## 7. Stockage objets {#7-object-storage}

Un bucket **Cloud Storage** (suffixe `uploads`) est déclaré ici et créé par le socle. LibreChat ne l'utilise pas : les fichiers importés se trouvent sur le disque partagé, dans le dossier `librechat-files`. Lister le bucket avec :

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~uploads"
```

---

Pour la configuration spécifique à LibreChat et orientée utilisateur (variables par groupe, sorties et comment explorer chaque service depuis la Console et la CLI), consultez les guides de plateforme :
**[LibreChat_GKE](LibreChat_GKE.md)** et **[LibreChat_CloudRun](LibreChat_CloudRun.md)**.

## Guides associés {#related-guides}

- [LibreChat sur Google Cloud Run](LibreChat_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [LibreChat sur GKE Autopilot](LibreChat_GKE.md) — cette configuration déployée sur GKE.
