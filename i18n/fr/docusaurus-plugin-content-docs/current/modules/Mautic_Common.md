---
title: "Mautic Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Mautic — paramètres de la couche application consommés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Mautic_Common.md @ 2ea88681 sha256:9a7b2a6178d8 -->

# Mautic Common — Configuration d'application partagée {#mautic-common--shared-application-configuration}

`Mautic_Common` est la **couche d'application partagée** pour Mautic. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à Mautic sur laquelle s'appuient à la fois [Mautic_GKE](Mautic_GKE.md) et [Mautic_CloudRun](Mautic_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais directement cette couche — elle n'a pas ses propres entrées d'interface de déploiement —, mais comprendre ce qu'elle fournit explique les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Mautic, consultez les guides de plateforme ([Mautic_GKE](Mautic_GKE.md), [Mautic_CloudRun](Mautic_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Mautic_Common | Où cela apparaît |
|---|---|---|
| Identifiant administrateur | Génère le mot de passe administrateur de Mautic et le stocke dans **Secret Manager** | Récupération via Secret Manager (voir ci-dessous) |
| Clé secrète | Génère la valeur `secret_key` de Mautic, qui chiffre les identifiants des plugins et signe les liens | Secret Secret Manager se terminant par `-secret-key` ; ne le modifiez pas |
| Paramètres enregistrés | Conserve le fichier de configuration des pages d'administration sur le volume partagé ; les valeurs de la plateforme l'emportent toujours | Comportement de l'application dans les guides de plateforme |
| Image de conteneur | Éingle l'image officielle Mautic (PHP/Apache) et le build qui l'étend | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for MySQL 8.4** comme le seul moteur pris en charge | §Base de données dans les guides de plateforme |
| Bootstrap de base de données | Définit le job de premier déploiement qui crée la base de données, l'utilisateur et les privilèges | Sortie `initialization_jobs` |
| Stockage objets | Déclare le bucket de médias **Cloud Storage** (provisionné mais inutilisé ; les envois résident sur NFS) | Sortie `storage_buckets` |
| Paramètres de base | Définit l'environnement Mautic de référence (identité administrateur, identité du mailer, migrations au démarrage, proxys de confiance) | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit le comportement par défaut des sondes de démarrage et de vivacité, incluant l'ajustement de la sonde TCP Cloud Run | §Observabilité dans les guides de plateforme |

---

## 2. Identifiant administrateur dans Secret Manager {#2-admin-credential-in-secret-manager}

Le mot de passe administrateur de Mautic est généré automatiquement et stocké en tant que secret Secret Manager — il n'est jamais défini en texte clair. Récupérez-le après le déploiement :

```bash
# The secret name follows the deployment's resource prefix; list and read it:
gcloud secrets list --project "$PROJECT" --filter="name~admin"
gcloud secrets versions access latest --secret=<admin-password-secret> --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; le nom de son secret est indiqué dans les sorties de déploiement de la plateforme (`database_password_secret`). Consultez [App_Common](App_Common.md) pour le secret partagé et le modèle Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Mautic nécessite **MySQL 8.4** ; le moteur est figé et PostgreSQL n'est pas pris en charge. Lors du premier déploiement, un job unique se connecte à Cloud SQL via l'Auth Proxy et effectue de manière idempotente les actions suivantes :

1. crée la base de données Mautic (si elle est absente),
2. crée l'utilisateur de l'application avec le mot de passe généré,
3. accorde à l'utilisateur tous les privilèges sur cette base de données.

Le job peut être relancé en toute sécurité. Inspectez la base de données directement avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Les noms de l'instance, de la base de données et de l'utilisateur se trouvent dans les sorties de déploiement de la plateforme.

---

## 4. Paramètres de base de l'application {#4-core-application-settings}

`Mautic_Common` établit l'environnement Mautic de base afin que l'application démarre correctement lors du premier lancement :

- **Identité administrateur** — le login et l'e-mail administrateur initiaux (configurables dans le groupe 23 du module de plateforme).
- **Identité du mailer** — le nom et l'adresse de l'expéditeur sortant (groupe 23). Utilisez un domaine doté d'enregistrements SPF/DKIM valides, faute de quoi les e-mails de campagne seront rejetés ou marqués comme spam.
- **Migrations au démarrage** — Mautic exécute ses migrations de base de données à chaque démarrage d'instance, de sorte que les mises à niveau de version appliquent automatiquement les modifications de schéma.
- **Proxys de confiance** — Mautic est informé qu'il se trouve derrière un proxy afin que les adresses IP des clients et le schéma HTTPS soient pris en compte.

Ajustements spécifiques à la plateforme gérés ici :

- **Cloud Run** épingle en outre l'URL du service public et définit `HTTPS=on` afin que Mautic génère des liens absolus corrects et évite les boucles de redirection HTTP→HTTPS derrière le frontal Cloud Run.

---

## 5. Comportement des sondes de santé {#5-health-probe-behaviour}

La configuration de sonde de base de `Mautic_Common` cible la page de connexion de Mautic, mais **les deux** modules de variantes `Mautic_CloudRun` et `Mautic_GKE` la remplacent pour s'écarter de ce chemin — et ce pour deux raisons différentes :

- **Cloud Run** remplace la sonde de démarrage par du **TCP** et la sonde de vivacité par HTTP `/healthz`, car le trafic de santé Cloud Run arrive en HTTP simple et Apache répond par une redirection 301 vers HTTPS une fois que `HTTPS=on`/`MAUTIC_SITE_URL` sont définis ; par conséquent, une sonde HTTP vers `/index.php/s/login` n'observerait jamais de 200. Une sonde TCP vérifie uniquement que le port est ouvert et n'est pas affectée par la redirection ; `/healthz` est un fichier statique servi sans redirection.
- **GKE** remplace également les sondes de démarrage et de vivacité par HTTP `/healthz`, pour une autre raison : le trafic kube-probe au sein du cluster atteint directement le conteneur (pas de redirection), mais `/index.php/s/login` renvoie lui-même **HTTP 500** (la redirection de l'installateur) tant que la base de données n'est pas configurée. Une sonde sur la page de connexion échoue donc lors de la configuration de la base de données au premier démarrage, indépendamment des redirections. `/healthz` renvoie 200 quel que soit l'état de l'application.

---

## 6. Stockage objets {#6-object-storage}

Un bucket **Cloud Storage** `media` est déclaré ici et provisionné par le socle, mais aucun élément du module ne le monte ou n'y écrit : les envois résident sur le volume Filestore (NFS) partagé à l'emplacement `/var/www/html/docroot/media/files`. Le bucket est conservé uniquement parce que sa suppression d'un déploiement existant déclenche un cycle de dépendance Terraform. Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

Pour la configuration spécifique à Mautic et orientée utilisateur (variables par groupe, sorties et méthode d'exploration de chaque service depuis la Console et la CLI), consultez les guides de plateforme : **[Mautic_GKE](Mautic_GKE.md)** et **[Mautic_CloudRun](Mautic_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Mautic sur Google Cloud Run](Mautic_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Mautic sur GKE Autopilot](Mautic_GKE.md) — cette configuration déployée sur GKE.
