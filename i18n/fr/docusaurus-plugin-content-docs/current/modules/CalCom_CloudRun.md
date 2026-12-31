---
title: "Cal.com sur Google Cloud Run"
description: "Référence de configuration pour déployer Cal.com sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/CalCom_CloudRun.md @ 3ab7d334 sha256:c17dc00d858b -->

# Cal.com sur Google Cloud Run {#calcom-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/CalCom_CloudRun.png" alt="Cal.com sur Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Cal.com est une plateforme de prise de rendez-vous open-source sous licence AGPL — l'alternative auto-hébergée à Calendly — conçue avec **Next.js** et **Prisma** sur PostgreSQL. Ce module déploie Cal.com sur **Cloud Run v2** par-dessus le socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Cal.com et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité de service, trafic entrant et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide du socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte Cal.com sur RAD, et comparaison {#what-calcom-costs-on-rad-and-how-that-compares}

**Le module Cloud Run de Cal.com sur RAD coûte environ 84 US$ par mois dans votre
propre projet Google Cloud, sans frais de licence supplémentaires** — Cal.com
est open source. Dans un projet géré par RAD pour vous, le même déploiement est
facturé à **67 crédits par jour** (environ 2 010 par mois, soit environ 201 US$
au prix de la recharge). Ou consultez le [guide GKE](CalCom_GKE.md) pour une
capacité toujours active sur les pods. Si vous n'avez besoin de Cal.com
qu'occasionnellement — pour des études, une démo, un projet de courte durée —
un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans
frais supplémentaires, de sorte que ce chiffre mensuel ne représente que
quelques dollars. Voir **Mettez-le en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

Cal.com est open source, il n'y a donc pas de frais de licence. Vous payez pour
trois choses :

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 75 crédits (7,50 US$ au prix de la recharge) | 67,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites, puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés au temps de build à la minute | Identique |
| Coût d'exécution Google Cloud | Facturé par Google à votre propre compte de facturation, environ **84 US$ par mois** pour la configuration par défaut (tableau ci-dessous) | Mesuré à l'heure en crédits ; RAD publie **67 crédits par jour**, environ 2 010 par mois (environ 201 US$ au prix de la recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde acheté minimum est conservé en réserve |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel
que soit le montant des frais : une fois par compte, pour un module que vous
déployez et payez vous-même (dans une solution, les frais d'une application : la
première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 US$ pour une recharge unique, et moins sur un plan
mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers
et le réseau sont partagés par toutes les applications du projet, de sorte
qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix
catalogue Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Cloud Run, 1x vCPU / 2 Gio (scaleToZero) | 13,16 US$ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 US$ |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 US$ |
| Cloud NAT et réseau | 5 US$ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 US$ |
| **Total** | **environ 84 US$** |

Les prix de Cloud SQL et des pods Cloud Run/GKE sont les mêmes en africa-south1
(Johannesburg) ; la petite VM coûte environ 10 % de plus là-bas.

- **La mise à l'échelle à zéro est la valeur par défaut sur Cloud Run.** Le
  chiffre ci-dessus suppose une utilisation quotidienne modeste ; définissez
  `min_instance_count ≥ 1` pour le maintenir toujours actif (et éviter les démarrages à froid), ce
  qui augmente la ligne Cloud Run mais pas le reste du tableau.

### Comparaison pour une équipe de dix personnes {#how-it-compares-for-a-team-of-ten}

Cal.com, le projet que ce module déploie, vend ses propres plans hébergés par
utilisateur :

| Option | Par mois (10 utilisateurs) | Notes |
|---|---|---|
| Cal.com Teams | 120 US$ (12 US$/utilisateur) | Hébergé par Cal.com |
| Cal.com Organizations | 280 US$ (28 US$/utilisateur) | Hébergé par Cal.com, ajoute l'administration à l'échelle de l'organisation |
| **RAD, Cloud Run, votre propre projet** | **Environ 84 US$**, plus 7,50 US$ une fois par déploiement | L'automatisation de RAD, dans votre projet |
| **RAD, Cloud Run, un projet géré par RAD** | **Environ 960 crédits (96 US$)** | RAD |

- **Le prix hébergé de Cal.com augmente avec chaque siège ; le coût de RAD est
  l'infrastructure**, qu'une équipe croissante n'atteint la limite que lorsqu'elle
  a besoin de plus de capacité. Avec dix utilisateurs, le coût d'exécution du
  projet propre à RAD est déjà inférieur à un seul mois du plan Teams.
- **Un serveur bon marché est bon marché jusqu'à ce que quelque chose tombe en
  panne.** Sur RAD, la base de données est Cloud SQL avec des sauvegardes
  automatisées, et les secrets vivent dans Secret Manager. Sur votre propre
  serveur, c'est un travail que quelqu'un doit faire.

### Pause it for free : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Cal.com s'exécute dans **un projet que RAD gère pour vous**, la suppression de l'ensemble du projet (plutôt que de supprimer uniquement ce module) dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet. Google le conserve, de manière récupérable, pendant 30 jours et, comme la facture est déjà dissociée, aucun frais n'est facturé pendant cette attente. Contrairement à la suppression d'un module unique, cela ne détruit pas Cloud SQL, une machine virtuelle ou la ressource de calcul une par une : l'ensemble du projet s'arrête tout simplement.

> **Une restauration n'est pas garantie — conservez vos propres backups.** Les conditions d'utilisation de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, sera utilisable après sa restauration. Par conséquent, la restauration ne peut pas être considérée comme une méthode fiable pour récupérer un projet supprimé. Avant de procéder à la suppression, assurez-vous d'avoir effectué des backups appropriés des données et de la configuration de l'application et de les avoir stockés en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces backups.

- **La restauration est une vérification, pas une reconstruction.** Dans un délai de 30 jours, le propriétaire du projet peut demander à Google d'annuler la suppression du projet et de rattacher son compte de facturation, puis d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Étant donné qu'aucun élément n'a été détruit individuellement, cette mise à jour (Update) retrouve les mêmes ressources déjà présentes, et un Update ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), le restaurer vous-même dans les 30 jours (après quoi Google le supprime définitivement) et franchir à nouveau le seuil d'admission du palier (100 crédits pour le palier sandbox utilisé pour la plupart des études/démos conviennent). Google indique que la plupart des services refonctionnent pleinement dans les 36 heures suivant une restauration.
- **Une lacune réelle : les backups nocturnes ne survivent pas.** Les backups sont écrits dans un bucket situé à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression progressive Cloud Storage, telle que le module la configure). Ne comptez donc pas dessus une fois le projet supprimé, même si le projet lui-même peut être récupéré pendant 30 jours. Copiez un backup à l'extérieur (sur Google Drive ou dans un bucket hors du projet) avant de le supprimer s'il contient des éléments qui valent la peine d'être conservés. Pour une installation par défaut sans rien d'irremplaçable, cela n'a pas d'importance.

Source : [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects).

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois que la fenêtre de restauration de 30 jours
mentionnée ci-dessus est passée, la façon d'arrêter de payer est de supprimer le
déploiement et de le redéployer lorsque vous en avez besoin.

- **Ce que coûte un redéploiement.** Les frais de module à nouveau (les builds
  sont inclus) : 75 crédits (7,50 US$) au prix de la recharge. La suppression
  permet d'économiser de l'argent seulement si Cal.com devait rester inutilisé
  pendant environ **3 jours ou plus** — dans votre propre projet, cela
  représente environ 2,79 US$ par jour, et dans un projet géré par RAD, c'est
  67 crédits par jour.
- La majeure partie du coût d'exécution ici est généralement la base de données
  et/ou la VM ou le cluster de fichiers/cache partagé. Ils ne s'arrêtent que
  lorsque rien d'autre dans le projet ne les utilise, donc la suppression de
  Cal.com alors qu'une autre application partage le projet n'économise que la
  partie de calcul propre à Cal.com.
- **Conservez d'abord les données.** Les sauvegardes nocturnes vont dans un
  bucket à l'intérieur du déploiement et sont supprimées avec lui, alors copiez
  la dernière sauvegarde avant de la supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour
  une classe. Chaque participant dispose de l'application dans son propre projet
  Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation
  définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit
  chaque participant paie la sienne. Tout est supprimé à la fin de la session
  et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les cabinets de conseil.** Un partenaire exécute
  l'application pour un client à partir d'un portefeuille cloisonné qu'il
  finance, et règle directement avec le client. Si le portefeuille est faible,
  la facturation est suspendue et les données sont conservées, de sorte que
  personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le
  projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF,
NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud
Billing Catalog ; frais RAD et estimation des crédits quotidiens de
[radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et
restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects)
pour la fenêtre de pause/restauration et la mise en garde sur le bucket de
sauvegarde ; [Tarification Cal.com](https://cal.com/pricing) ; les prix
changent, vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Cal.com s'exécute sous forme de conteneur Next.js sur Cloud Run v2. Le déploiement associe un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Service Next.js, 1 vCPU / 2 Go par défaut, mise à l'échelle automatique serverless ; scale-to-zero pris en charge |
| Base de données | Cloud SQL pour PostgreSQL 15 | Obligatoire — Cal.com (Prisma/`pg`) cible exclusivement PostgreSQL |
| Stockage d'objets | Cloud Storage (aucun par défaut) | Cal.com stocke tout son état dans PostgreSQL ; aucun bucket de téléversement n'est créé |
| Cache | Redis (facultatif) | Désactivé par défaut ; utilisé pour le cache et la limitation du taux de requêtes (rate limiting) |
| Secrets | Secret Manager | `NEXTAUTH_SECRET` et `CALENDSO_ENCRYPTION_KEY` générés automatiquement ; mot de passe de base de données |
| Trafic entrant | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut ; équilibreur de charge HTTPS externe et domaine personnalisé facultatifs |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** Le moteur de base de données est figé par la couche applicative partagée ; le schéma Prisma de Cal.com cible exclusivement PostgreSQL.
- **`NEXTAUTH_SECRET` et `CALENDSO_ENCRYPTION_KEY` sont générés automatiquement** et stockés dans Secret Manager. Ne les pivotez jamais après le premier démarrage sans fenêtre de maintenance — pivoter `CALENDSO_ENCRYPTION_KEY` rend indéchiffrables tous les identifiants de calendrier/OAuth stockés, et pivoter `NEXTAUTH_SECRET` invalide toutes les sessions.
- **L'URL publique est validée au démarrage.** `NEXT_PUBLIC_WEBAPP_URL` / `NEXTAUTH_URL` prennent par défaut l'URL déterministe `run.app` de ce service ; laisser ces valeurs sur celles par défaut de l'image `localhost:3000` amène le serveur à refuser de démarrer. Définissez `webapp_url` avec un domaine personnalisé avant de partager des liens de réservation.
- **Le schéma est créé au démarrage, pas par un job de migration.** Le job `db-init` provisionne uniquement la base de données vide et le rôle ; Cal.com exécute `prisma migrate deploy` à chaque démarrage. Prévoyez plusieurs minutes lors du premier démarrage.
- **Le seuil minimal de mémoire est de 2 Go.** Cal.com (Next.js 16) plante au démarrage par épuisement mémoire (OOM) en deçà de 2 Go.
- **Le scale-to-zero est activé par défaut** (`min_instance_count = 0`, `max = 1`, facturation au regard des requêtes). Les démarrages à froid (cold starts) ajoutent de la latence à la première requête après une période d'inactivité ; définissez `min_instance_count = 1` pour les éviter.
- **Le socket Cloud SQL Auth Proxy est utilisé par défaut** (`enable_cloudsql_volume = true`). Une connexion TCP directe en IP privée échoue lors de la vérification par Prisma du certificat serveur par rapport à l'AC non approuvée de Cloud SQL — le socket évite cela (le proxy gère le mTLS).
- **Redis est désactivé par défaut.** Ne l'activez que pour servir de support au cache ou au rate-limiting.
- **L'administrateur est créé pour vous.** Sur un nouveau site, le job `cal-prepare` crée le compte à partir de `admin_email` avec un mot de passe généré avant que le site ne soit public. Lisez le mot de passe dans le secret nommé dans la sortie `admin_password_secret` :

  ```bash
  gcloud secrets versions access latest --project="$PROJECT" --secret="<admin_password_secret>"
  ```

  Modifiez-le ensuite dans Cal.com si vous le souhaitez ; le module ne le réinitialise jamais. Cal.com n'ouvre ses pages d'administration qu'après l'activation de l'authentification à deux facteurs (**Settings → Security**) et une nouvelle connexion.
- **Les visiteurs ne peuvent pas s'inscrire.** Un nouveau site refuse les inscriptions ; c'est l'administrateur qui invite les utilisateurs. Sans cela, n'importe qui trouvant l'adresse pourrait créer un compte et publier des pages de réservation sur votre site. Pour ouvrir les inscriptions, ajoutez `NEXT_PUBLIC_DISABLE_SIGNUP = "false"` à `environment_variables`. Un site que vous utilisez déjà est fermé de la même manière lors de sa prochaine mise à jour ; les comptes existants demeurent.
- **Rappels et e-mails de workflow.** Deux jobs planifiés exécutent les traitements temporels de Cal.com : l'un toutes les 5 minutes (rappels, e-mails de workflow, webhooks planifiés, file d'attente des tâches) et l'autre une fois par jour (nettoyage). Un rappel part donc avec un retard pouvant aller jusqu'à 5 minutes. Ils nécessitent des paramètres de messagerie fonctionnels : `EMAIL_SERVER_HOST`, `EMAIL_SERVER_PORT`, `EMAIL_SERVER_USER`, `EMAIL_SERVER_PASSWORD` et `EMAIL_FROM` dans `environment_variables`. Les anciens noms `EMAIL_SMTP_*` et `EMAIL_EMAIL_FROM` restent acceptés.
- **Mise à jour d'un site que vous utilisez déjà.** Rien ne change et il n'y a rien à préparer : le job laisse intact un site déjà configuré, et vos comptes et mots de passe sont conservés. Avant cette version, n'importe qui pouvait s'approprier un nouveau site ; vérifiez donc sous **Settings → Admin → Users** s'il y a des comptes que vous ne connaissez pas.
- **La page de configuration ne s'ouvre jamais au public.** Cal.com ne démarre pas tant que le site ne comporte aucun utilisateur. La raison figure dans les journaux. Restaurez la base de données à partir d'une sauvegarde, puis effectuez un nouveau déploiement.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de
services et de ressources sont indiqués dans les [Sorties](#5-outputs) du
déploiement.

### A. Cloud Run — le service Cal.com {#a-cloud-run--the-calcom-service}

Cal.com s'exécute comme un service Cloud Run v2 qui s'adapte automatiquement à
la charge de requêtes entre les nombres minimum et maximum d'instances. Chaque
déploiement crée une révision immuable ; le trafic peut être réparti entre les
révisions pour des déploiements sûrs.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le
  trafic, les journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence,
l'environnement d'exécution et la répartition du trafic.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Cal.com stocke toutes les données de l'application (utilisateurs, types d'événements, réservations, identifiants de calendrier connectés) dans une instance Cloud SQL pour PostgreSQL 15 gérée. Le service se connecte en privé via le **Cloud SQL Auth Proxy** sur un socket Unix ; aucune IP publique n'est exposée. Lors du premier déploiement, un job d'initialisation crée la base de données et le rôle de l'application, et Cal.com applique son schéma via Prisma au démarrage.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs, les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs). Consultez [App_CloudRun](App_CloudRun.md) pour en savoir plus sur le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Cloud Storage {#c-cloud-storage}

Cal.com conserve tout l'état dans PostgreSQL, donc **aucun bucket de données
n'est créé par défaut** (`storage_buckets` est vide). Des buckets supplémentaires peuvent
toujours être déclarés via `storage_buckets` si nécessaire pour des intégrations
personnalisées.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les options GCS Fuse et CMEK.

### D. Redis (cache facultatif) {#d-redis-optional-cache}

Redis est **désactivé par défaut** (`enable_redis = false`). Lorsqu'il est activé, Cal.com l'utilise
comme cache / backend de limitation de débit. Lorsque `redis_host` est laissé vide et que `enable_nfs`
est défini sur true, l'adresse IP de la VM du serveur NFS est utilisée comme point de terminaison Redis.

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  # Confirm env injected into the running revision:
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

### E. Secret Manager {#e-secret-manager}

Deux secrets cryptographiques sont générés automatiquement et stockés dans
Secret Manager : `NEXTAUTH_SECRET` (signe les jetons de session NextAuth.js) et `CALENDSO_ENCRYPTION_KEY`
(chiffre les informations d'identification de calendrier/OAuth stockées). Le mot
de passe de la base de données est géré séparément par la fondation.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de
rotation.

### F. Réseau et entrée {#f-networking--ingress}

Le service est accessible par son URL `run.app` par défaut (`ingress_settings = "all"`). Un équilibreur
de charge HTTPS externe avec un domaine personnalisé, Cloud CDN et Cloud Armor
peut être superposé ; les paramètres d'entrée et le contrôle de la sortie VPC
contrôlent la connectivité. Étant donné que Cal.com intègre son URL publique
dans les liens de réservation et OAuth générés, définissez `webapp_url` sur le
domaine final avant de passer en production.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de
  charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les journaux de conteneur sont envoyés à Cloud Logging ; les métriques Cloud Run
et Cloud SQL sont envoyées à Cloud Monitoring, avec des tests de disponibilité
et des politiques d'alerte optionnels.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de
  bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Cal.com {#3-calcom-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job d'initialisation s'exécute en utilisant `db-init.sh` via `postgres:15-alpine`. Il se connecte via le Cloud SQL Auth Proxy, crée de manière idempotente le rôle et la base de données de l'application et accorde les privilèges sur le schéma `public`. Il ne crée **pas** le schéma de l'application — c'est le rôle de Cal.com.
- **Migrations de schémas au démarrage.** Le script de démarrage de l'image exécute `prisma migrate deploy` à chaque démarrage, ce qui crée le schéma au premier démarrage et applique les nouvelles migrations lors des montées de version — aucune étape de migration séparée n'est requise. Prévoyez plusieurs minutes pour le premier démarrage avant que le service ne devienne Ready.
- **`NEXTAUTH_SECRET` et `CALENDSO_ENCRYPTION_KEY` sont immuables après le premier démarrage.** Modifier `CALENDSO_ENCRYPTION_KEY` rend toutes les informations d'identification de calendrier/OAuth stockées indéchiffrables (chaque intégration doit être réautorisée) ; modifier `NEXTAUTH_SECRET` déconnecte tous les utilisateurs. N'effectuez une rotation que lors d'une fenêtre de maintenance planifiée.
- **L'URL publique est validée au démarrage.** `NEXT_PUBLIC_WEBAPP_URL` / `NEXTAUTH_URL` prennent par défaut la valeur de l'URL déterministe `run.app` et sont corrigés au moment de l'exécution à partir de `CLOUDRUN_SERVICE_URL`. Vérifiez la valeur déployée :
  ```bash
  gcloud run services describe <service-name> \
    --region "$REGION" --project "$PROJECT" --format='value(status.url)'
  ```
- **Configuration au premier lancement.** Ouvrez l'URL du service, connectez-vous en tant qu'administrateur (voir la section 1), terminez l'onboarding et configurez au moins un calendrier connecté. Les visiteurs ne peuvent pas s'inscrire ; c'est l'administrateur qui invite les personnes (voir la section 1).
- **La sonde de démarrage (startup probe) est TCP, et non HTTP.** L'endpoint `/` ne renvoie un code 2xx que lorsque Cal.com signale une disponibilité TOTALE (BDD + Redis + dépendances), ce qui n'a jamais validé une sonde de démarrage HTTP alors même que Next.js écoutait déjà sur le port. La sonde par défaut est donc une vérification TCP avec un délai de 30 s (période de 20 s, 30 essais d'échec ≈ 10 minutes) qui réussit dès que l'application se lie au port. **La sonde de vivacité (liveness probe) est désactivée par défaut** pour la même raison : la vivacité de Cloud Run ne peut pas utiliser un socket TCP, et l'endpoint HTTP `/` provoquerait une boucle de redémarrage sur un conteneur par ailleurs sain pendant qu'il atteint sa pleine disponibilité.
- **Inspecter l'exécution du job :**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la
plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour
Cal.com sont listés ; toutes les autres entrées sont héritées de
[App_CloudRun](App_CloudRun.md) avec son comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(obligatoire)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `calcom` | Nom de base des ressources. Ne le modifiez pas après un premier déploiement. |
| `display_name` | `Cal.com` | Nom lisible affiché dans la console. |
| `application_version` | `latest` | Version de Cal.com à exécuter, sous forme de tag exact de son image. `latest` désigne la version testée `v6.2.0`, afin qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et lancez un apply. |
| `admin_email` | `admin@example.com` | Adresse e-mail de connexion du premier administrateur. Utilisé uniquement sur un nouveau site. |
| `webapp_url` | `""` | URL publique pour `NEXT_PUBLIC_WEBAPP_URL`/`NEXTAUTH_URL`. Vide → l'URL déterministe `run.app` ; définissez un domaine personnalisé une fois connu. |

Tous les autres inputs suivent le comportement standard de App_CloudRun.

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définir `false` pour provisionner uniquement l'infrastructure. |
| `container_port` | `3000` | Port sur lequel Cal.com écoute. |
| `cpu_limit` | `1000m` | CPU par instance ; Cal.com nécessite ≥ 1 vCPU. |
| `memory_limit` | `2Gi` | **Minimum 2 Gio** — Next.js 16 plante avec une erreur de mémoire insuffisante (OOM) en dessous. |
| `min_instance_count` | `0` | `0` active la mise à l'échelle à zéro ; définissez `1` pour éviter les démarrages à froid. |
| `max_instance_count` | `1` | Plafond de coût ; augmenter pour une concurrence plus élevée. |
| `cpu_always_allocated` | `false` | Facturation basée sur les requêtes. Définir `true` uniquement si vous exécutez des workers de rappel/notification en arrière-plan. |
| `execution_environment` | `gen2` | Gen2 requis pour les montages NFS/GCS Fuse. |
| `enable_cloudsql_volume` | `true` | Socket du proxy d'authentification. **Conserver `true`** — le TCP direct par IP échoue à la vérification du certificat Prisma. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image Cal.com dans Artifact Registry. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 5 — Accès et contrôle d'entrée {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Accès public. Définir `internal`/`internal-and-cloud-load-balancing` pour restreindre. |
| `enable_iap` | `false` | Exiger la connexion Google devant Cal.com. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder via IAP. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres supplémentaires non secrets. Ne pas définir `NEXTAUTH_SECRET`, `CALENDSO_ENCRYPTION_KEY` ou `DATABASE_URL` ici — ils sont gérés automatiquement. |
| `secret_environment_variables` | `{}` | Mappage de variable d'environnement → nom de secret Secret Manager (par exemple, informations d'identification SMTP ou d'application OAuth). |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Créer les buckets GCS définis dans `storage_buckets` (aucun par défaut). |
| `storage_buckets` | `[]` | Buckets GCS supplémentaires. |
| `enable_nfs` | `true` | Volume partagé optionnel ; héberge également Redis co-localisé lorsqu'il est activé. |
| `nfs_mount_path` | `/mnt/nfs` | Chemin de montage à l'intérieur du conteneur. |
| `gcs_volumes` | `[]` | Montages de volume GCS Fuse (nécessite gen2). |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `db_name` | `calcom` | Nom de la base de données PostgreSQL. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `calcom` | Utilisateur de la base de données de l'application. Mot de passe généré automatiquement dans Secret Manager. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_type` | `POSTGRES_15` | Fixé à PostgreSQL 15 ; les autres moteurs ne sont pas pris en charge. |
| `database_password_length` | `32` | Longueur du mot de passe généré. |

Tous les autres inputs suivent le comportement standard de App_CloudRun.

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | **TCP** sur le port du conteneur, délai de 30s, période de 20s, 30 tentatives (~10 min) | TCP, pas HTTP — le point de terminaison `/` ne renvoie 2xx qu'une fois que Cal.com est entièrement prêt (DB + Redis + dépendances), ce qui n'a jamais passé comme une porte HTTP même si l'application écoutait déjà. |
| `liveness_probe` | HTTP `/`, **désactivé par défaut** | Désactivé — le point de terminaison HTTP `/` redémarrerait en boucle un conteneur sain qui atteint encore sa pleine disponibilité, et la vivacité de Cloud Run ne peut pas utiliser TCP. |
| `uptime_check_config` | `{ enabled=false, path="/" }` | Test de disponibilité Cloud Monitoring. |
| `alert_policies` | `[]` | Politiques d'alerte métriques. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 21 — Cache Redis {#group-21--redis-cache}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Activer Redis comme backend de cache / de limitation de débit (rate-limit). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application n'utilise pas Redis. |
| `redis_host` | `""` | Point de terminaison Redis. Laissez vide pour utiliser l'IP du serveur NFS (nécessite `enable_nfs = true`). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application n'utilise pas Redis. |
| `redis_port` | `6379` | Port Redis. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application n'utilise pas Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis facultatif (sensible). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application n'utilise pas Redis. |

Tous les autres inputs suivent le comportement standard d'App_CloudRun.

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `enable_audit_logging` | `false` | Cloud Audit Logs détaillés. |

Tous les autres inputs suivent le comportement standard d'App_CloudRun.

**Clés après un restauration.** Une partie des données conservées par cette application est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` indique son nom) — `CALENDSO_ENCRYPTION_KEY` : les identifiants des calendriers et applications connectés ainsi que les secrets d'authentification à deux facteurs des utilisateurs. Elle ne figure pas dans une sauvegarde. Chaque sauvegarde en consigne une empreinte, et une restauration dans un site doté d'une autre clé s'interrompt avant d'apporter la moindre modification et indique la marche à suivre. Conservez la valeur là où vous stockez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site dans lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { CALENDSO_ENCRYPTION_KEY = "..." }`. Une clé n'est créée que lors de la génération du secret du site ; sur un site existant, le paramètre ne modifie rien. Détails : le guide App_CloudRun, section « Keys after a restore ».

---

## 5. Sorties {#5-outputs}

Retournées en cas de déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `admin_password_secret` | Secret contenant le mot de passe généré du premier administrateur. |
| `service_location` | Région d'exécution du service. |
| `stage_services` | URLs de service spécifiques à chaque étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom / utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison / port de la base de données. |
| `storage_buckets` | Buckets Cloud Storage créés (vides par défaut). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité (uptime checks). |
| `initialization_jobs` | Noms des jobs d'installation. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | Statut et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build (build trigger). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Statut des journaux d'audit et de CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et les combinaisons* au moment du plan (plan time) — IAP sans identités autorisées, runtime `gen1` avec montages NFS/GCS, `database_type` ne correspondant pas à une extension activée, `redis_port`/`backup_retention_days` hors limites. Une configuration non valide provoque l'échec du **plan** avec une erreur claire et explicite avant la création de la moindre ressource ; la plupart des erreurs ci-dessous sont ainsi détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `CALENDSO_ENCRYPTION_KEY` (généré automatiquement) | Ne jamais faire pivoter après le premier démarrage | Critique | Sa rotation rend indéchiffrables tous les identifiants de calendrier/OAuth stockés — chaque intégration doit être réautorisée. |
| `NEXTAUTH_SECRET` (généré automatiquement) | Ne faire pivoter que pendant une fenêtre de maintenance | Critique | Sa rotation invalide toutes les sessions utilisateur actives et force une reconnexion immédiate. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur prennent le nom du déploiement. |
| `database_type` | `POSTGRES_15` | Critique | Le schéma Prisma de Cal.com cible exclusivement PostgreSQL ; tout autre moteur provoque un échec au démarrage. |
| `webapp_url` | URL publique finale | Critique | Une URL erronée ou non définie est intégrée de force dans chaque lien de réservation/OAuth, et la valeur par défaut de l'image (`localhost:3000`) amène le serveur à refuser de démarrer. |
| `enable_cloudsql_volume` | `true` | Élevé | Le trafic TCP direct sur IP privée échoue lors de la vérification du certificat de Prisma par rapport à l'autorité de certification de Cloud SQL — chaque requête renvoie une erreur 500. Conservez le socket Auth Proxy. |
| `memory_limit` | `2Gi` | Élevé | En deçà de 2 GiB, Next.js 16 plante par manque de mémoire (OOM) au démarrage et la révision n'atteint jamais l'état Ready. |
| `enable_iap` | Uniquement pour les instances privées | Élevé | L'IAP bloque toutes les requêtes non authentifiées — y compris les intégrations (embeds) et les pages de réservation publiques. |
| `NEXT_PUBLIC_DISABLE_SIGNUP` | `"true"` (par défaut) | Élevé | Avec `"false"`, n'importe quel utilisateur disposant de l'URL peut créer un compte. |
| `min_instance_count` | `1` pour les cas d'usage sensibles à la latence | Moyen | La mise à l'échelle à zéro (scale-to-zero, `0`) ajoute un délai de démarrage à froid sur la première requête après une période d'inactivité. |
| Type `startup_probe` | Conserver `TCP` | Moyen | Le passage à HTTP face à `/` échoue tant que Cal.com n'indique pas une disponibilité complète (BDD + Redis + dépendances), ce qui bloque le déploiement alors même que l'application écoute déjà. |
| `backup_retention_days` | `7` (à augmenter pour la production) | Moyen | Trop court pour la conservation exigée par la conformité. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité de service, mise à l'échelle et concurrence, trafic entrant et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_CloudRun](App_CloudRun.md)**. La configuration de l'application spécifique à Cal.com partagée avec la variante GKE est décrite dans **[CalCom_Common](CalCom_Common.md)**.

<!-- related-guides -->

## Guides connexes {#related-guides}

- [Lab pratique : Cal.com sur Cloud Run](../labs/CalCom_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Cal.com sur GKE Autopilot](CalCom_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [CalCom Common — Configuration d'application partagée](CalCom_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [OpenProject sur Google Cloud Run](OpenProject_CloudRun.md), [Kimai sur Google Cloud Run](Kimai_CloudRun.md), [Documenso sur Google Cloud Run](Documenso_CloudRun.md), [Invoice Ninja sur Google Cloud Run](InvoiceNinja_CloudRun.md) dans la solution **Professional Services Automation**.
