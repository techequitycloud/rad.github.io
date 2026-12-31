---
title: "Dify sur Google Cloud Run"
description: "Référence de configuration pour déployer Dify sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Dify_CloudRun.md @ 3ab7d334 sha256:120156926b68 -->

# Dify sur Google Cloud Run {#dify-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Dify_CloudRun.png" alt="Dify on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Dify est une plateforme de développement d'applications LLM open source permettant de créer des applications d'IA prêtes pour la production, dotée d'un générateur de workflows visuel, d'un pipeline RAG, d'un framework d'agents, d'une gestion multi-modèle et d'une observabilité intégrée. Ce module déploie Dify sur **Cloud Run v2** par-dessus le socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Dify et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité de service, trafic entrant et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide du module socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

> **Avec les paramètres par défaut, Dify n'exécute ses jobs d'arrière-plan que lorsqu'une personne utilise le site.** Cloud Run
> ne fournit du CPU au conteneur que lorsqu'il répond à une requête, et l'arrête lorsque personne ne visite le site. Le worker
> Celery de Dify (qui indexe les documents téléchargés) et le planificateur Celery beat (qui gère les tâches périodiques telles que les déclencheurs
> de workflows) s'exécutent à l'intérieur du conteneur de l'API et restent inactifs entre
> deux. Un document volumineux peut rester « en cours d'indexation » jusqu'à ce qu'une personne réutilise le site. Pour qu'ils continuent à tourner, configurez
> à la fois `min_instance_count = 1` et `cpu_always_allocated = true`. Une instance s'exécutera alors et sera facturée
> en permanence : environ 116 $ par mois pour 2 vCPU et 4 Go (prix public, calculé, et non tiré d'une facture). Cela
> découle du mode de facturation de Cloud Run et de l'emplacement d'exécution du worker dans ce module ; cette mesure a été relevée sur Zammad le
> 25 décembre 2026 (un job prévu toutes les 30 secondes n'avait pas été exécuté depuis 11 minutes). Sur Dify, le même jour, l'indexation
> d'un fichier texte de trois lignes a pris 99 secondes avec les paramètres par défaut ; le worker n'a avancé que pendant que la page d'état
> était interrogée.

> **Les étapes Code et Template dans les workflows ne fonctionnent pas.** Dify les exécute dans un service de sandbox séparé, que ce module
> n'installe pas. Un workflow comportant une telle étape échoue à cette étape avec le message « Failed to execute code, which
> is likely a network issue, please check if the sandbox service is running » (mesuré sur Dify 1.19.0 le 25
> décembre 2026). Tous les autres types d'étapes, bases de connaissances et applications de chat ne sont pas affectés.

---

## Ce que coûte Dify sur RAD et comment cela se compare {#what-dify-costs-on-rad-and-how-that-compares}

**Dify sur le module Cloud Run de RAD coûte environ 102 $ US par mois dans un projet Google Cloud qui vous appartient, plus des frais de module uniques de 175 crédits (17,50 $ US).** Dify est un générateur visuel pour applications LLM de production, comprenant un pipeline RAG, un framework d'agents et une observabilité intégrée. GKE Autopilot convient à Dify s'il doit rester actif, s'étendre sur plusieurs pods ou s'exécuter aux côtés d'autres charges de travail Kubernetes ; pour un coût minimal, ce module Cloud Run est généralement le meilleur choix — consultez le [guide GKE](Dify_GKE.md) si vous avez besoin de l'autre option.

Si Dify n'est nécessaire qu'occasionnellement — une démo, un essai, une charge de travail saisonnière ou d'étude —, un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, ce qui fait tomber ces 102 $ à quelques dollars par mois. Voir **Mettre en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud qui vous appartient | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 175 crédits (17,50 $ US au prix de la recharge) | 157,5 crédits (10 % de réduction) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, aucun frais en cas de suppression ou de build en échec, jusqu'à 10 builds en échec par jour (UTC). Les sessions de lab et les projets clients font exception : ils sont toujours facturés pour le temps de build à la minute | Identique |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **102 $ US par mois** pour la configuration par défaut (tableau ci-dessous) | Facturé à l'heure en crédits ; RAD publie **67 crédits par jour**, soit environ 2 010 par mois (environ 201 $ US au prix de la recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet avec des garde-fous, des quotas et des alertes budgétaire ; vous obtenez l'accès à la console, et un solde minimum acheté est maintenu en réserve |

10 crédits coûtent 1 $ US lors d'un achat ponctuel, moins sur une formule d'abonnement. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas de seconde base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix publics Google) :

| Ressource (par défaut du module) | Par mois |
|---|---|
| Cloud Run, 2x vCPU / 4 Go (scaleToZero) | 31,53 $ US |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, SSD 10 Go | 51 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (add-ons, sauvegardes) | 1 $ US |
| **Total** | **environ 102 $ US** |

### Comment cela se compare {#how-it-compares}

- L'offre gérée propre du projet, **Dify Cloud**, propose une formule Sandbox gratuite, puis 590 $ par espace de travail et par an (environ 49 $ par mois) pour la formule Professional et 1 590 $ par espace de travail et par an (environ 133 $ par mois) pour la formule Team.
- Si vous gérez vous-même un VPS exécutant les conteneurs API, worker et web de Dify ainsi que PostgreSQL, le coût en espèces est inférieur : dimensionné à environ 2 vCPU / 4 Go, un VPS comparable (Hetzner ou DigitalOcean) coûte entre 24 et 48 $ par mois, ou une machine virtuelle GCP de classe `e2-standard-2` environ 49 $ — auxquels s'ajoute votre propre temps pour les sauvegardes, les correctifs de sécurité et les mises à niveau, que Cloud SQL géré par RAD, Secret Manager et la surveillance prennent en charge pour vous.
- RAD ne prétend jamais être moins cher que l'infrastructure nue en termes financiers — ce n'est généralement pas le cas. La différence réside dans ce que RAD gère pour vous : les correctifs, les sauvegardes, les secrets et la surveillance, ainsi que la possibilité de mettre Dify en pause gratuitement plutôt que de payer pour de la capacité inactive (voir ci-dessous).
- La majeure partie du coût d'exécution ci-dessus provient de la base de données PostgreSQL gérée (et, le cas échéant, du serveur de fichiers partagé) — la partie qu'une comparaison avec un VPS nu nécessite d'exécuter et de sauvegarder manuellement.

### Mettre en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Dify s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une seconde option qui va bien au-delà de la mise à l'échelle à zéro : **supprimer l'ensemble du projet et le restaurer dans les 30 jours pour un coût quasi nul.** Cela convient beaucoup mieux à un Dify dont vous n'avez besoin qu'occasionnellement qu'une exécution continue.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, sera utilisable après sa restauration ; on ne peut donc pas compter sur la restauration comme moyen garanti de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir pris des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne supprime pas immédiatement le projet : il le conserve, récupérable, pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est prélevé pendant cette période d'attente. Contrairement à la suppression d'un seul module, cela ne détruit pas Cloud SQL, la machine virtuelle ou les ressources Cloud Run une par une — l'ensemble du projet et tout ce qu'il contient s'arrête simplement.
- **La restauration est une vérification, pas un rebuild.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous demande d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Étant donné que rien n'a été individuellement détruit, cette mise à jour (Update) retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification, pas d'un rebuild, et un Update ne facture jamais à nouveau les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ainsi, un mois d'utilisation occasionnelle peut coûter quelques dollars, et non les 201 $ US par mois nécessaires pour le maintenir actif.** Déployez Dify, utilisez-le, supprimez le projet. Restaurez-le la prochaine fois que vous en avez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module une seule fois et le nombre d'heures où il a réellement été en ligne.
- **Ce que cela nécessite.** Vous devez posséder le projet (et non un projet personnel où RAD ne gère que la facturation), et vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement. La restauration est admise comme la création d'un nouveau projet : votre solde de crédits achetés doit toujours respecter le plancher du palier (100 crédits pour le palier sandbox utilisé pour la plupart des études et des démos). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.
- **Une lacune réelle : le compartiment de sauvegarde ne survit pas.** Les sauvegardes nocturnes sont écrites dans un compartiment (bucket) situé à l'intérieur du projet, et ce compartiment ne conserve les objets supprimés que pendant 7 jours (suppression douce Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé Dify et souhaitez conserver ce travail, copiez une sauvegarde en dehors (vers Google Drive ou un compartiment externe au projet) avant de procéder à la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Cloud Run passe déjà à zéro entre deux requêtes. L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois la période de 30 jours écoulée, la méthode pour cesser de payer consiste à supprimer le déploiement et à le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 175 crédits (17,50 $) dans votre propre projet. La suppression ne fait faire des économies que si Dify devait par ailleurs rester inutilisé pendant environ 6 jours ou plus, que ce soit dans votre propre projet ou dans un projet géré par RAD.
- **La majeure partie du coût d'exécution provient généralement de la base de données et du serveur de fichiers ou de cache partagé.** Ils ne s'arrêtent que lorsque plus rien dans le projet ne les utilise, donc supprimer Dify alors qu'un autre élément partage le projet n'économise que la partie calcul propre à cette application.
- **Conservez vos données en premier.** Les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, alors copiez la dernière sauvegarde vers l'extérieur avant la suppression si vous souhaitez la conserver.
- **Notez vos paramètres.** RAD ne recrée pas un déploiement supprimé à votre place ; vous saisissez à nouveau les paramètres lors du déploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab (lab sessions), pour la formation.** Un formateur anime une session pour une classe. Chaque participant dispose de l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application ainsi que ses données. Soit le formateur finance chaque emplacement, soit chaque participant paie pour le sien. Tout est supprimé à la fin de la session et les crédits non utilisés sont restitués au formateur.
- **Environnements gérés (Managed Environments), pour les cabinets de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné (wallet) qu'il finance, et règle directement avec le client. Si le portefeuille s'épuise, la facturation s'interrompt et les données sont conservées, de sorte que personne ne reçoit de prélèvement imprévu. À la fin, le partenaire transfère le projet et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte, virement bancaire ou mobile money.

**Sources (8 octobre 2026) :** Prix de liste Google Cloud issus de l'API Cloud Billing Catalog ; frais propres de RAD et estimations des crédits journaliers sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de récupération de 30 jours et ce qu'elle indique concernant les objets Cloud Storage sans suppression différée (soft delete) ; [Dify Cloud](https://dify.ai/pricing). Les prix changent ; consultez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Dify s'exécute sous la forme d'un conteneur d'API Python/Flask (avec un worker Celery intégré et un planificateur Celery beat sous supervisord) plus
un service web frontend Next.js séparé. Le déploiement relie un ensemble ciblé de services
Google Cloud :

| Fonctionnalité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 (gen2) | Service API + worker (2 vCPU / 4 Go par défaut) + service web frontend, autoscaling basé sur les requêtes |
| Base de données | Cloud SQL for PostgreSQL 15 | Obligatoire — extension pgvector activée pour le stockage vectoriel |
| Stockage vectoriel | pgvector (dans la base de données) | Réutilise l'instance Cloud SQL ; aucune base de données vectorielle séparée nécessaire |
| Fichiers partagés | Filestore (NFS) | Fournit l'hôte Redis par défaut (la VM du serveur NFS héberge également Redis) |
| Stockage d'objets | Cloud Storage | Un bucket `storage` dédié (`gcs-dify<tenant-prefix>-storage`) pour les fichiers et assets importés |
| Cache et file d'attente de tâches | Redis | Requis pour le broker/backend Celery et le streaming LLM SSE/WebSocket |
| Secrets | Secret Manager | SECRET_KEY et mot de passe de base de données générés automatiquement |
| Ingress | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut, équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses utiles à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** MySQL et `NONE` ne sont pas pris en charge ; Dify nécessite PostgreSQL
  pour l'ensemble des métadonnées, de l'état des workflows et des comptes utilisateurs.
- **pgvector est toujours activé.** L'extension `vector` est installée automatiquement sur l'instance Cloud SQL,
  faisant de la même instance de base de données le stockage vectoriel — aucun service supplémentaire requis.
- **Redis est requis.** Celery (exécution de workflows, indexation de documents, appels LLM asynchrones) et le bus d'événements
  SSE/WebSocket dépendent tous deux de Redis. Sa désactivation perturbe tout le traitement en arrière-plan.
- **NFS est activé par défaut.** La VM du serveur NFS héberge le processus Redis lorsqu'aucun hôte Redis externe n'est défini.
  Nécessite l'environnement d'exécution gen2.
- **Un service web frontend est déployé automatiquement.** Un service Cloud Run `langgenius/dify-web`
  est relié à l'URL du service API — vous n'avez pas besoin de le configurer séparément. Accédez à Dify
  via la sortie `web_url`.
- **SECRET_KEY est générée automatiquement** et stockée dans Secret Manager ; elle signe les sessions Dify et ne doit
  jamais être modifiée après le premier déploiement.
- **Les migrations de base de données s'exécutent à chaque démarrage d'instance** (via `MIGRATION_ENABLED=true`), de sorte que les
  mises à niveau de version appliquent automatiquement les modifications de schéma.
- **L'environnement d'exécution gen2 est requis** pour les montages NFS et les volumes GCS Fuse.
- **L'administrateur est créé pour vous.** Sur un nouveau site, le job `dify-prepare` crée le compte à partir de `admin_email` avec un mot de passe
  généré avant que le site ne soit public. Lisez le mot de passe dans le secret nommé dans la sortie `admin_password_secret` :

  ```bash
  gcloud secrets versions access latest --project="$PROJECT" --secret="<admin_password_secret>"
  ```

  Modifiez-le ensuite dans Dify si vous le souhaitez ; le module ne le réinitialise jamais.
- **Mise à jour d'un site que vous utilisez déjà.** Rien ne change et il n'y a rien à préparer : le job laisse tranquille un site qui est configuré,
  et vos comptes et mots de passe sont conservés. Avant cette version, n'importe qui pouvait s'approprier un nouveau site ; vérifiez donc sous **Settings → Members** (Paramètres → Membres)
  la présence de comptes que vous ne connaissez pas.
- **La page de configuration est fermée.** Si la base de données est un jour vide, Dify demande le mot de passe généré avant quiconque ne puisse la configurer
  à nouveau. Restaurez plutôt la base de données à partir d'une sauvegarde.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définies. Les noms des services et des ressources sont
indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — les services Dify {#a-cloud-run--the-dify-services}

Dify s'exécute sous la forme de deux services Cloud Run v2 : le service API+worker (Flask/gunicorn + Celery via
supervisord) et le web frontend (Next.js). Chaque déploiement crée une révision immuable ;
le trafic peut être réparti entre les révisions pour des déploiements sécurisés.

- **Console :** Cloud Run → sélectionnez le service API ou le service web pour les révisions, le trafic,
  les logs et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour le scaling, la concurrence, l'environnement d'exécution
et la répartition du trafic.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Dify stocke toutes les données applicatives (workflows, bases de connaissances, comptes utilisateurs, clés d'API) dans une
instance gérée Cloud SQL for PostgreSQL 15. Le service se connecte de manière privée via le
**Cloud SQL Auth Proxy** sur un socket Unix — aucune IP publique n'est exposée. Lors du premier déploiement, un
job d'initialisation crée la base de données applicative et l'utilisateur. L'extension `pgvector` est
installée automatiquement afin que la même instance serve de stockage vectoriel.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs). Consultez
[App_CloudRun](App_CloudRun.md) pour le modèle de connexion, les sauvegardes et la rotation
des mots de passe.

### C. Filestore (NFS) et Cloud Storage {#c-filestore-nfs-and-cloud-storage}

Un partage **Filestore (NFS)** est monté dans le service. La machine virtuelle du serveur NFS exécute également le processus Redis utilisé comme broker Celery lorsqu'aucun hôte Redis externe n'est configuré. Un compartiment **Cloud Storage** dédié (`gcs-dify<tenant-prefix>-storage`) est provisionné pour les fichiers et ressources importés ; le pilote `google-storage` de Dify y accède via l'identité du service Cloud Run — aucun fichier de clé de compte de service n'est nécessaire.

- **Console :** Filestore → Instances ; Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<storage-bucket>/
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour le montage NFS, GCS Fuse et CMEK.

### D. Redis — Celery and event bus {#d-redis--celery-and-event-bus}

Redis est requis pour trois fonctions dans Dify :

| Rôle | Base de données Redis | Objectif |
|---|---|---|
| Broker & backend Celery | db 1 | Met en file d'attente et suit toutes les tâches en arrière-plan (inférence LLM, indexation de documents) |
| Bus d'événements | db 0 | Streaming SSE/WebSocket pour la sortie LLM en temps réel |
| Cache général | db 0 | Cache de l'application |

Lorsqu'aucun hôte Redis externe n'est configuré, l'adresse IP de la machine virtuelle du serveur NFS est utilisée comme point de terminaison Redis. Pour la production, pointez `redis_host` vers une instance Memorystore pour Redis dédiée.

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  ```

### E. Secret Manager {#e-secret-manager}

Le paramètre `SECRET_KEY` de Dify (utilisé pour la signature JWT et le chiffrement des sessions) et le mot de passe de la base de données sont stockés dans Secret Manager et injectés dans le service au moment de l'exécution. Le paramètre `SECRET_KEY` est généré une seule fois et ne doit pas être pivoté pendant que le déploiement est en cours d'exécution.

- **Console :** Security → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour plus de détails sur l'injection et la rotation.

### F. Réseau et ingress {#f-networking--ingress}

Le service API est accessible par défaut via son URL `run.app` ; ouvrez la sortie `web_url` dans un navigateur pour accéder à la console Dify. Un équilibreur de charge HTTPS externe doté d'un domaine personnalisé, de Cloud CDN et de Cloud Armor peut être superposé.

- **Console :** Cloud Run (URL du service) ; Network services → Load balancing.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les logs des conteneurs sont acheminés vers Cloud Logging ; les métriques Cloud Run et Cloud SQL sont acheminées vers Cloud Monitoring, avec des tests de disponibilité et des politiques d'alerte facultatifs.

- **Console :** Logging → Logs Explorer ; Monitoring → Dashboards / Alerting.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Dify {#3-dify-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job d'initialisation (`db-init`) se connecte à Cloud SQL via le proxy d'authentification (Auth Proxy) et crée de manière idempotente l'utilisateur de la base de données Dify ainsi que la base de données elle-même. Il s'exécute automatiquement lors du premier déploiement et peut être relancé en toute sécurité.
- **Migrations au démarrage.** Chaque instance exécute les migrations de base de données Flask-Migrate de Dify au démarrage (`MIGRATION_ENABLED=true`), de sorte que la mise à niveau de la version de l'application applique automatiquement les modifications de schéma. Aucun job de migration séparé n'est nécessaire.
- **API, worker et planificateur (scheduler) dans un seul conteneur.** Le conteneur personnalisé encapsule `langgenius/dify-api` avec supervisord. Le serveur API gunicorn (port 5001), le worker Celery et Celery beat s'exécutent à l'intérieur du même conteneur — ils partagent l'allocation de processeur et de mémoire. Dimensionnez en conséquence : 2 vCPU et 4 Gio constituent le minimum recommandé. Beat est le planificateur des tâches périodiques de Dify (déclenchements planifiés de workflows, nettoyage, maintenance des datasets). Chaque instance en exécute un, de sorte que `max_instance_count` a pour valeur par défaut 1 : avec un plus grand nombre d'instances, chaque tâche périodique s'exécute une fois par instance.
- **Frontend web.** Un service Cloud Run `langgenius/dify-web` est déployé automatiquement et relié à l'URL Cloud Run calculée (prévue) du service API via `CONSOLE_API_URL`/`APP_API_URL`. Accédez à Dify via la sortie `web_url`.
- **Clés d'API des fournisseurs de LLM.** Les clés des fournisseurs (OpenAI, Anthropic, etc.) sont configurées par espace de travail (workspace) via la console web de Dify et stockées dans la base de données de l'application. Utilisez `secret_environment_variables` uniquement pour la configuration au niveau de l'environnement qui ne peut pas être définie dans l'interface utilisateur.
- **CORS.** `WEB_API_CORS_ALLOW_ORIGINS` et `CONSOLE_CORS_ALLOW_ORIGINS` ont pour valeur par défaut `"*"`. Limitez l'accès à votre domaine via `environment_variables` en production.
- **Chemin de santé (health path).** Les sondes de démarrage et de vivacité ciblent `/health` avec un délai initial de 30 secondes. Les deux sondes HTTP fonctionnent correctement sur Cloud Run car l'API Dify dessert le port 5001 sans complications liées au TLS ou aux redirections (contrairement aux applications basées sur PHP). La sonde de démarrage autorise jusqu'à 30 × 10 = 300 secondes pour la configuration du premier démarrage.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Dify sont répertoriés ; tous les autres paramètres d'entrée sont hérités de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | Adresses électroniques bénéficiant d'un accès au projet et d'alertes de surveillance. |
| `resource_labels` | `{}` | Libellés appliqués à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `dify` | Nom de base pour les ressources. Ne le modifiez pas après le premier déploiement. |
| `display_name` | `Dify - LLM Application Platform` | Nom convivial affiché dans la console. |
| `description` | _(défini)_ | Description du service. |
| `application_version` | `0.15.0` | Tag de version de l'image Dify ; s'applique à la fois aux conteneurs API et web. Épinglez à une version spécifique en production. |
| `admin_email` | `admin@example.com` | Adresse e-mail de connexion du premier administrateur. Utilisé uniquement sur un nouveau site. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `2000m` | Processeur par instance ; minimum de 2 vCPU — gunicorn et Celery partagent cette allocation. |
| `memory_limit` | `4Gi` | Mémoire par instance ; 4 Gio recommandés pour la mise en cache des workflows LLM et le traitement des documents. |
| `min_instance_count` | `0` | Instances minimales (mise à l'échelle à zéro). Définissez ≥ 1 pour que le worker Celery maintienne sa connexion au broker Redis. |
| `max_instance_count` | `1` | Instances maximales. Sert de plafond de coût. Valeur par défaut 1 : chaque instance exécute le planificateur de tâches périodiques de Dify (beat), de sorte qu'avec plus d'une instance, chaque tâche périodique s'exécute une fois par instance. |
| `cpu_always_allocated` | `false` | Valeur par défaut du démarrage à froid privilégiant les coûts (facturation basée sur les requêtes, associée à `min_instance_count=0`) : le processeur n'est facturé que lors du traitement d'une requête. Compromis — les pipelines asynchrones Celery (intégration de datasets, jobs planifiés/parlots) s'arrêtent lors de la mise à l'échelle à zéro ; le chat interactif et les applications continuent de fonctionner à la demande. Définissez `true` avec `min_instance_count >= 1` pour rétablir un fonctionnement continu. |
| `container_port` | `5001` | Le serveur API Dify écoute sur le port 5001. |
| `execution_environment` | `gen2` | **Requis** — gen2 est nécessaire pour les montages NFS et GCS Fuse. |
| `timeout_seconds` | `300` | Durée maximale des requêtes. Augmentez jusqu'à `3600` pour les workflows LLM de longue durée. |
| `enable_cloudsql_volume` | `true` | Sidecar Cloud SQL Auth Proxy pour les connexions par socket Unix. Requis pour la connectivité à la base de données. |
| `traffic_split` | `[]` | Allocation du trafic Canary / blue-green entre les révisions. La somme de toutes les entrées doit être égale à 100. |

### Groupe 5 — Accès et contrôle des entrées {#group-5--access--ingress-control}

| Variable | Par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | `all` (public), `internal` ou `internal-and-cloud-load-balancing`. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Achemine uniquement le trafic RFC 1918 via le connecteur VPC. |
| `enable_iap` | `false` | Exige une connexion Google via Identity-Aware Proxy. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Utilisateurs autorisés à accéder via IAP. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres supplémentaires non secrets. À utiliser pour remplacer `WEB_API_CORS_ALLOW_ORIGINS`, `LOG_LEVEL`, etc. |
| `secret_environment_variables` | `{}` | Table de correspondance entre var d'env et nom de secret Secret Manager. À utiliser pour les clés d'API des fournisseurs LLM. |
| `secret_propagation_delay` / `secret_rotation_period` | _(set)_ | Délai d'attente de réplication / cadence de rotation. |

### Groupe 7 — Sauvegarde et restauration {#group-7--backup--restore}

| Variable | Par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Rétention ; à augmenter pour la production ou la conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | restore options | Restauration à partir d'une sauvegarde lors du déploiement. |
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site sur lequel vous restaurez : les clés du site ayant généré la sauvegarde. Voir ci-dessous. |

**Clés après une restauration.** Une partie de ce que cette application conserve dépend d'une clé que ce module génère et stocke dans un secret du site (la sortie `data_key_secrets` le nomme) — `SECRET_KEY` : dans les versions récentes de Dify, les clients OAuth configurés pour l'ensemble du système (la version installée par défaut n'y stocke rien). Elle ne figure pas dans une sauvegarde. Chaque sauvegarde la mentionne dans son journal. Une restauration ne s'interrompt pas pour elle : le reste est présent avec une autre clé, seule celle-ci manque. Conservez la valeur là où vous stockez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site de restauration lors de son premier déploiement : `restore_data_keys = { SECRET_KEY = "..." }`. Une clé n'est créée qu'au moment de la génération du secret du site ; sur un site existant, ce paramètre ne modifie rien. Détails : le guide App_CloudRun, « Keys after a restore ».

> **La sauvegarde et les plugins de Dify.** La sauvegarde contient également la base de données du démon de plugins (`<database>_plugin`), de sorte qu'un site restauré connaît les plugins installés. Les plugins eux-mêmes résident dans le bucket de stockage : veillez à copier également le dossier `files/` des anciens buckets de sauvegarde, et pas seulement l'archive, sous peine de voir les plugins répertoriés mais incapables de s'exécuter. Les sauvegardes réalisées avant cette modification ne contiennent aucune base de données de plugins : réinstallez ces plugins après une restauration.

### Groupe 8 — CI/CD et Binary Authorization {#group-8--cicd--binary-authorization}

Intégration standard Cloud Build / Cloud Deploy d'App_CloudRun — voir
[App_CloudRun](App_CloudRun.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Group 9 — NFS Instance & Custom SQL {#group-9--nfs-instance--custom-sql}

| Variable | Par défaut | Description |
|---|---|---|
| `nfs_instance_name` / `nfs_instance_base_name` | _(set)_ | Instance NFS existante / nom de base pour une instance intégrée (inline). Parmi celles-ci, `nfs_instance_base_name` n'a aucun effet et n'apparaît pas dans le formulaire. |
| `enable_custom_sql_scripts` / `custom_sql_scripts_bucket` / `custom_sql_scripts_path` / `custom_sql_scripts_use_root` | off | Exécute du SQL à partir d'un bucket GCS après le provisionnement. Voir [App_CloudRun](App_CloudRun.md). |

### Groupe 10 — Domaine, CDN, Cloud Armor et rétention d'images {#group-10--domain-cdn-cloud-armor--image-retention}

| Variable | Par défaut | Description |
|---|---|---|
| `application_domains` | `[]` | Noms d'hôtes personnalisés pour l'équilibreur de charge externe. |
| `enable_cdn` | `false` | Active Cloud CDN sur le backend de l'équilibreur de charge. Nécessite `enable_cloud_armor = true`. |
| `enable_cloud_armor` / `admin_ip_ranges` | off | Associe une règle WAF / restreint l'accès privilégié. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(set)_ | Politique de nettoyage Artifact Registry. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Volume Filestore partagé ; fournit également l'hôte Redis par défaut. Nécessite gen2. |
| `nfs_mount_path` | `/mnt/nfs` | Chemin de montage à l'intérieur du conteneur. |
| `create_cloud_storage` / `storage_buckets` / `gcs_volumes` | _(set)_ | Buckets supplémentaires / montages GCS Fuse. Le bucket `storage` (`gcs-dify<tenant-prefix>-storage`) est toujours provisionné. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Obligatoire — ne pas modifier. Dify prend uniquement en charge PostgreSQL. |
| `db_name` | `dify_db` | Nom de la base de données. Néant dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `dify_user` | Utilisateur de l'application. Néant dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16 à 64). |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | off | Rotation du mot de passe de la base de données. |
| `db_host_env_var_name` / `db_name_env_var_name` / `db_user_env_var_name` / `db_port_env_var_name` / `service_url_env_var_name` | _(set)_ | Noms sous lesquels les détails de connexion sont injectés (substitutions optionnelles). |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laissez vide pour utiliser le job `db-init` intégré. Les jobs que vous ajoutez s'exécutent en parallèle des jobs intégrés ; un job portant le même nom remplace le job intégré. |
| `cron_jobs` | `[]` | Jobs récurrents déclenchés par Cloud Scheduler. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Par défaut | Description |
|---|---|---|
| `startup_probe` / `startup_probe_config` | HTTP `/health`, délai de 30 s | Sonde de démarrage (startup) — le conteneur ne reçoit aucun trafic tant que `/health` ne renvoie pas 200. |
| `liveness_probe` / `health_check_config` | HTTP `/health` | Sonde de vivacité (liveness). |
| `uptime_check_config` | désactivé, chemin `/health` | Test de disponibilité Cloud Monitoring ; définissez `enabled = true` pour le provisionner. |
| `alert_policies` | `[]` | Politiques d'alerte sur métriques. |

### Groupe 21 — Cache Redis {#group-21--redis-cache}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | **Obligatoire.** Active Redis pour la file d'attente de tâches Celery et le streaming SSE/WebSocket. |
| `redis_host` | `""` | Laissez vide pour utiliser l'IP du serveur NFS ; définissez cette valeur pour une instance Memorystore externe. |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis optionnel (sensible). |

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Applique un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(set)_ | CIDR des niveaux d'accès / mode simulation (dry-run). |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Renvoyées en cas de déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `admin_password_secret` | Secret contenant le mot de passe généré du premier administrateur. |
| `service_name` | Nom du service Cloud Run (API Dify). |
| `web_url` | URL de l'interface Web de Dify — ouvrez-la dans un navigateur pour accéder à la console Dify. |
| `api_url` | URL du service API Dify (utilisé par l'interface Web et les intégrations externes). |
| `service_location` | Région d'exécution du service. |
| `stage_services` | URL de service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données de l'application / utilisateur. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison / port de la base de données. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | État de la surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs d'installation. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | État et détails de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État du VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | État des journaux d'audit et de CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `enable_redis` | `true` (requis) | Critique | Toutes les tâches Celery (exécution de workflows, indexation de documents, appels LLM asynchrones) échouent silencieusement sans Redis. |
| `enable_cloudsql_volume` | `true` (requis) | Critique | Le sidecar Auth Proxy est le seul chemin d'accès à PostgreSQL ; le désactiver rompt toute connectivité à la base de données. |
| `SECRET_KEY` (généré automatiquement) | immuable une fois défini | Critique | Toutes les instances doivent partager la même clé ; la faire pivoter déconnecte tous les utilisateurs et invalide les sessions actives. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | Activer sans un `backup_file` valide fait échouer le job d'importation. |
| `secret_environment_variables` pour les clés LLM | toujours utiliser des références de secrets | Critique | Les variables d'environnement en clair exposent les clés d'API dans les métadonnées de révision Cloud Run visibles dans la Console. |
| `enable_redis` + `enable_nfs` | les deux `true` si pas de Redis externe | Critique | Sans NFS, il n'y a pas d'hôte Redis lorsque `redis_host` est vide — Celery ne parvient pas à démarrer. |
| `redis_host` | hôte correct | Élevé | Un hôte incorrect produit une URL de broker Celery malformée ; toutes les tâches asynchrones sont mises en file d'attente indéfiniment. |
| `database_type` | `POSTGRES_15` | Élevé | Dify nécessite PostgreSQL ; tout autre moteur provoque l'échec du démarrage. |
| `memory_limit` | `4Gi` | Élevé | Trop peu de mémoire provoque des plantages OOM lors de l'ingestion de documents ou de la mise en cache de workflows LLM. |
| `min_instance_count` + `cpu_always_allocated` | fournir `0` / `false` (priorité aux coûts) ; définir `1`+ / `true` pour un Celery continu | Élevé | Les valeurs par défaut fournies sont un choix délibéré axé sur les coûts, et non un oubli : la mise à l'échelle à zéro (scale-to-zero) abandonne les tâches Celery en cours (intégration de jeux de données, jobs planifiés/par lots) lorsque le service est inactif. Le chat interactif et les applications continuent de fonctionner à la demande. Remplacez ces deux paramètres ensemble pour rétablir un traitement d'arrière-plan continu. |
| `timeout_seconds` | `300` (augmenter pour les workflows) | Élevé | Les workflows multi-étapes et l'indexation RAG peuvent dépasser 300 s ; augmentez à `3600` pour les déploiements complexes. |
| `execution_environment` | `gen2` | Élevé | gen1 ne prend pas en charge les montages NFS ni GCS Fuse. |
| `WEB_API_CORS_ALLOW_ORIGINS` | à restreindre en production | Élevé | Le paramètre par défaut `"*"` autorise les requêtes multi-origines (CORS) provenant de n'importe quel domaine. |
| `application_version` | épingler à une version spécifique | Moyen | Les versions non épinglées risquent d'entraîner des migrations de schémas imprévues qui corrompent l'application lors d'un nouveau déploiement. |
| `enable_iap` / `enable_cloud_armor` | activer pour la production | Moyen | La console Dify est accessible publiquement sans ces contrôles. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité de service, mise à l'échelle et concurrence, trafic et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_CloudRun](App_CloudRun.md)**. La configuration d'application spécifique à Dify partagée avec la variante GKE est décrite dans **[Dify_Common](Dify_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Dify sur Cloud Run](../labs/Dify_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Dify sur GKE Autopilot](Dify_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Dify Common — Configuration d'application partagée](Dify_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [LiteLLM sur Google Cloud Run](LiteLLM_CloudRun.md), [Qdrant sur Google Cloud Run](Qdrant_CloudRun.md), [Crawl4AI sur Google Cloud Run](Crawl4AI_CloudRun.md), [Langfuse sur Google Cloud Run](Langfuse_CloudRun.md) dans la solution **AI Application Builder**.
