---
title: "Firefly III sur GKE Autopilot"
description: "Référence de configuration pour le déploiement de Firefly III sur GKE Autopilot avec le module RAD — variables, architecture, réseau et exploitation."
---

<!-- translated-from: docs/modules/FireflyIII_GKE.md @ 2ea88681 sha256:2b7bd71a1801 -->

# Firefly III sur GKE Autopilot {#firefly-iii-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/FireflyIII_GKE.png" alt="Firefly III sur GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Firefly III est un gestionnaire de finances personnelles auto-hébergé, gratuit, open-source et sous licence AGPL. Il permet de suivre les comptes, les transactions, les budgets, les factures, les catégories et les transactions récurrentes, et expose une API REST complète. Ce module déploie Firefly III sur **GKE Autopilot** au-dessus de la fondation [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Firefly III et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Identity and Access Management (IAM), identité de charge de travail (Workload Identity), ingress, mise à l'échelle automatique, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide de la fondation App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Firefly III sur RAD et comment cela se compare {#what-firefly-iii-costs-on-rad-and-how-that-compares}

**Dans un projet Google Cloud qui vous appartient, Firefly III sur le module GKE Autopilot de RAD coûte environ 110 $ par mois, plus 11 $ par déploiement et sans licence par utilisateur.** Pour un coût minimal, le [module Cloud Run](FireflyIII_CloudRun.md) exécute le même Firefly III pour environ 84 $ par mois. Firefly III est un gestionnaire de finances personnelles gratuit et open-source doté d'une comptabilité en partie double, de budgets et d'une classification des transactions basée sur des règles. Les chiffres sont valables au 8 octobre 2026 ; les sources sont listées à la fin de cette section.

Si cette application s'exécute dans un projet géré par RAD pour vous, elle peut être supprimée et restaurée dans un délai de 30 jours sans frais supplémentaires au lieu de tourner en permanence — un déploiement à usage occasionnel coûte donc quelques dollars par mois, et non les 387 $ par mois nécessaires pour le maintenir actif en continu. Voir **Mettre en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud qui vous appartient | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 110 crédits (11 $ au prix de la recharge) | 99 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites, puis 2 crédits chacune, rien en cas de suppression ou de build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients constituent l'exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **110 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Comptabilisé en crédits à l'heure ; RAD publie **129 crédits par jour**, soit environ 3 870 par mois (environ 387 $ au prix de la recharge ; estimé à partir des prix publics de Google, incluant les frais de cluster) |
| Propriété | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, doté de garde-fous, de quotas et d'alertes budgétaires ; vous obtenez l'accès à la console, et un solde minimum acheté est maintenu en réserve |

**Pourquoi les deux colonnes diffèrent.** Le chiffre géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ par mois) et la fondation partagée du projet. Dans votre propre projet, le niveau gratuit (free tier) de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que suppose le chiffre de votre propre projet. Il est estimé à partir des prix publics de Google, car il n'y a pas encore assez d'historique GKE géré par RAD pour le mesurer, de sorte que la confirmation de déploiement ne l'indique pas. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exempt de frais de module, quels qu'ils soient : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins sur un plan mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix publics de Google) :

| Ressource (par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 1 vCPU / 2 Go, exécution continue | 40 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51 $ |
| Serveur de fichiers NFS/cache : une petite VM | 13 $ |
| Passerelle Cloud NAT et adresse IP | 5 $ |
| Cloud Storage pour les sauvegardes | 1 $ |
| **Total** | **environ 110 $** |

Le niveau gratuit de GKE couvre les frais de gestion d'un cluster Autopilot ou zonal par compte de facturation. Le total ci-dessus suppose donc qu'il s'agit de ce cluster ; sinon, ajoutez environ 73 $ par mois.

### Comment cela se compare {#how-it-compares}

Nous n'avons pas trouvé de plan managé/SaaS commercial spécifique pour Firefly III au 8 octobre 2026. La comparaison honnête consiste donc à l'exécuter vous-même :

| Option | Par mois | Qui l'exécute |
|---|---|---|
| Hetzner CPX22 (2 vCPU/4 Go) | ~24 $ | Vous : OS, mises à jour, sauvegardes, correctifs de sécurité |
| DigitalOcean Droplet 2 vCPU/4 Go | 24 $ | Vous : OS, mises à jour, sauvegardes, correctifs de sécurité |
| GCP Compute Engine e2-standard-2 (2 vCPU/8 Go) | ~49 $ | Vous : OS, mises à jour, sauvegardes, correctifs de sécurité |
| **RAD, GKE Autopilot, votre propre projet** | **110 $**, plus 11 $ une fois | L'automatisation de RAD, dans votre projet |
| RAD, Cloud Run | environ 84 $ ; voir le [guide Cloud Run](FireflyIII_CloudRun.md) | RAD |

L'empreinte propre de Firefly III ici (1 vCPU / 2 Go) est plus légère que cette machine de référence. Un palier plus petit et moins cher provenant des mêmes fournisseurs l'exécuterait donc également sans problème.

- **RAD n'est généralement pas moins cher en espèces qu'un VPS nu — la différence réside dans ce qui est géré pour vous.** Le prix d'un VPS n'inclut pas le temps passé par l'administrateur pour les sauvegardes, les correctifs de sécurité et les mises à niveau du système d'exploitation ; le Cloud SQL managé de RAD (où cette application utilise une base de données), Secret Manager et la surveillance prennent le relais.
- **Firefly III est un gestionnaire de finances personnelles gratuit et open-source doté d'une comptabilité en partie double, de budgets et d'une classification des transactions basée sur des règles.** Cela détermine quelle colonne compte : un fonctionnement prévisible et sans intervention humaine vaut plus pour la plupart des équipes exécutant ce type d'outil que de gratter quelques dollars sur la facture mensuelle.

### Mettre en pause gratuitement : supprimer un projet géré par RAD, le restaurer quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Firefly III s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une option allant au-delà de la réduction d'échelle : **supprimer l'entièreté du projet et le restaurer dans les 30 jours pour quasi rien.** Cette option convient bien mieux à un déploiement dont vous n'avez besoin qu'occasionnellement — révision pour une certification, démo, besoin saisonnier — que de le faire tourner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration. Par conséquent, la restauration ne peut pas être considérée comme une méthode fiable pour récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. En cas d'échec de la restauration ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne le supprime pas immédiatement : il le conserve, récupérable, pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est généré pendant cette attente. Contrairement à la suppression d'un seul module, cela ne démonte pas Cloud SQL, la machine virtuelle ou GKE Autopilot un par un — tout le projet et tout ce qu'il contient s'arrêtent simplement.
- **La restauration est une vérification, pas un rebuild.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous invite à exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Rien n'ayant été individuellement détruit, cet Update retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification et non d'un rebuild, et un Update ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Un mois d'utilisation occasionnelle peut donc coûter quelques dollars, et non les 387 $ par mois nécessaires pour le maintenir en fonctionnement.** Déployez Firefly III, utilisez-le pour une session, supprimez le projet. Restaurez-le la prochaine fois que vous en avez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module uniques et les heures pendant lesquelles il a réellement été en ligne.
- **Ce dont cela a besoin.** Vous devez être propriétaire du projet (et non d'un projet apporté par vos soins pour lequel RAD gère uniquement la facturation), et vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement. La restauration est admise comme la création d'un nouveau projet : votre solde de crédits achetés doit toujours atteindre le seuil plancher du palier (100 crédits pour le palier bac à sable utilisé par la plupart des sessions d'étude/démo conviennent). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.
- **Une lacune réelle : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un seau (bucket) à l'intérieur du projet, et ce seau ne conserve les objets supprimés que pendant 7 jours (suppression logicielle Cloud Storage, telle que configurée par le module). Ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même est récupérable pendant 30 jours. Si vous avez personnalisé ce déploiement et que vous souhaitez conserver ce travail, copiez une sauvegarde à l'extérieur (sur Google Drive ou dans un seau hors du projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.

### Payer uniquement pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

GKE conserve au moins un pod en cours d'exécution, de sorte que Firefly III ne redescend jamais à zéro de lui-même. L'option ci-dessus ne s'applique qu'aux projets gérés par RAD ; **dans votre propre projet, ou une fois le délai de 30 jours écoulé, la méthode pour stopper les frais consiste à supprimer le déploiement et à le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 110 crédits (11,00 $). La suppression permet d'économiser de l'argent si Firefly III devait autrement rester inutilisé pendant environ 4 jours ou plus dans votre propre projet (environ 3,67 $ par jour), ou environ 1 jour ou plus dans un projet géré par RAD (129 crédits par jour).
- **Supprimer tout ce que Firefly III utilise.** La majeure partie du coût de fonctionnement provient généralement de la base de données et de toute machine virtuelle de fichiers/cache partagée. Celles-ci ne s'arrêtent que lorsque plus rien d'autre dans le projet ne les utilise. Par conséquent, supprimer cette application alors qu'une autre partage le projet ne permet d'économiser que la partie de calcul propre à cette application.
- **Conserver les données d'abord.** Les sauvegardes nocturnes vont dans un seau à l'intérieur du déploiement et sont supprimées avec lui. Copiez donc la dernière sauvegarde avant la suppression si vous souhaitez la conserver.
- **Noter vos paramètres.** RAD ne recrée pas un déploiement supprimé pour vous ; vous saisissez à nouveau les paramètres lors du déploiement.

### Sessions de lab et environnements managés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant obtient Firefly III dans son propre projet Google Cloud pendant une durée de 15 minutes à 24 heures, dans le cadre d'un quota fixé par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour son propre compte. Tout est supprimé à la fin de la session et les crédits non utilisés sont restitués au formateur.
- **Environnements managés, pour les cabinets de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille s'épuise, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de frais imprévus. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte, virement bancaire ou mobile money.

**Sources (8 octobre 2026) :** Prix publics de Google Cloud provenant de l'API Cloud Billing Catalog ; frais propres de RAD et estimation des crédits quotidiens provenant de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour le mécanisme de pause/restauration. Les prix changent ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Firefly III s'exécute en tant que charge de travail web Laravel/PHP (Apache). Le déploiement relie un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Pods PHP/Apache, 1 vCPU / 2 Go par défaut |
| Base de données | Cloud SQL pour PostgreSQL 15 | Moteur fixe — `DB_CONNECTION = pgsql` ; MySQL n'est pas utilisé |
| Stockage objet | Cloud Storage | Un seau `fireflyiii-uploads` dédié provisionné automatiquement |
| Fichiers persistants | Filestore (NFS, optionnel) | Pièces jointes et données d'exécution montées sur `/var/lib/fireflyiii` |
| Secrets | Secret Manager | Clés Laravel `APP_KEY` et `STATIC_CRON_TOKEN` générées automatiquement ; mot de passe de base de données |
| Ingress | Cloud Load Balancing | LoadBalancer externe, domaine personnalisé optionnel + certificat managé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** Le moteur est fixé par la couche applicative partagée.
  Sur GKE, le pod accède à Cloud SQL par l'intermédiaire du conteneur secondaire (sidecar) **Cloud SQL Auth Proxy** sur
  `127.0.0.1:5432` (`DB_HOST = 127.0.0.1`), qui termine le trafic TLS vers Cloud SQL — de sorte que
  le saut de bouclage (loopback) s'effectue en texte clair et `PGSQL_SSL_MODE = prefer` (ne forcez pas `require`).
- **`APP_KEY` est généré automatiquement** et stocké dans Secret Manager, puis matérialisé
  dans l'espace de noms via le pilote CSI Secret Store. Cette clé Laravel chiffre les
  champs sensibles et **ne doit jamais être pivotée après le premier démarrage**.
- **`STATIC_CRON_TOKEN` est généré automatiquement.** Firefly n'effectue aucun
  planification d'arrière-plan par lui-même ; un composant doit appeler `GET /api/v1/cron/<STATIC_CRON_TOKEN>` pour exécuter
  les transactions récurrentes, les factures et les budgets automatiques. Le module intègre
  un CronJob Kubernetes `firefly-cron` qui s'en charge quotidiennement à 03:00 UTC.
- **Exposé via un LoadBalancer externe** avec `session_affinity = ClientIP` afin que
  la session d'un utilisateur reste sur un seul pod.
- **Définissez `APP_URL` sur l'hôte externe.** L'URL n'est pas connue au moment du plan (plan) ; définissez
  `application_domains` (ou `APP_URL` via `environment_variables`) une fois que
  l'adresse IP du LoadBalancer est attribuée afin que Firefly construise des liens absolus corrects.
- **L'inscription est fermée.** Le déploiement crée le propriétaire sur un nouveau site (voir `admin_email`).
- **NFS est activé par défaut** pour persister les pièces jointes et les données d'exécution à
  l'emplacement `/var/lib/fireflyiii`.
- **Un minimum de 1 réplica est maintenu** (GKE ne prend pas en charge la réduction à zéro).
- **Le propriétaire est créé pour vous.** Sur un nouveau site, le job `firefly-prepare` crée le compte à partir de `admin_email` avec un mot de passe généré avant que le site ne soit public. Lisez le mot de passe dans le secret nommé dans la sortie `admin_password_secret` :

  ```bash
  gcloud secrets versions access latest --project="$PROJECT" --secret="<admin_password_secret>"
  ```

  Modifiez-le ensuite dans Firefly III si vous le souhaitez ; le module ne le réinitialise jamais.
- **Mise à jour d'un site que vous utilisez déjà.** Rien ne change et il n'y a rien à préparer : le job laisse intact un site déjà configuré, et vos comptes et mots de passe sont conservés. Avant cette version, n'importe qui pouvait s'approprier un nouveau site. Par conséquent, vérifiez sous **Administration → Users** les comptes que vous ne connaissez pas.
- **La page d'inscription ne s'ouvre jamais au public.** Firefly III ne démarre pas tant que le site ne compte aucun utilisateur. La raison se trouve dans
  les journaux. Restaurez la base de données à partir d'une sauvegarde, puis redéployez.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres
identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Firefly III {#a-gke-autopilot--the-firefly-iii-workload}

Les pods Firefly III sont planifiés sur Autopilot, qui facture le processeur et la mémoire que les pods
demandent réellement.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Firefly III pour afficher
  les pods et les événements. Kubernetes Engine → Services & Ingress affiche l'adresse IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type de charge de travail
(Deployment ou StatefulSet) sont gérés.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Firefly III stocke toutes les données applicatives dans une instance managée Cloud SQL pour PostgreSQL 15.
Les pods y accèdent de manière privée via le conteneur secondaire **Cloud SQL Auth Proxy** sur
`127.0.0.1:5432` ; aucune adresse IP publique n'est exposée. Lors du premier déploiement, un job d'initialisation
crée le rôle applicatif et la base de données, puis accorde les privilèges.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret Secret Manager contenant le mot de passe
sont affichés dans les [Sorties](#5-outputs). Pour le modèle de connexion, les sauvegardes et la rotation des mots de passe,
consultez [App_GKE](App_GKE.md).

### C. Cloud Storage et NFS {#c-cloud-storage--nfs}

Un seau de téléversement **Cloud Storage** dédié est provisionné automatiquement. Lorsque NFS est
activé (par défaut), les pièces jointes et le répertoire d'exécution de Firefly III sont montés à partir
d'un volume Filestore/NFS sur `/var/lib/fireflyiii`.

- **Console :** Cloud Storage → Buckets ; Filestore → Instances.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  kubectl get pvc -n "$NAMESPACE"
  ```

Consultez [App_GKE](App_GKE.md) pour connaître les options CMEK et les montages GCS Fuse.

### D. Secret Manager {#d-secret-manager}

Deux secrets cryptographiques sont générés automatiquement : la clé Laravel `APP_KEY` et le
`STATIC_CRON_TOKEN`. Ils sont matérialisés dans l'espace de noms via le pilote CSI Secret Store.
Le mot de passe de la base de données est géré séparément par la fondation.

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~app-key OR name~cron-token"
  POD=$(kubectl get pods -n "$NAMESPACE" -o jsonpath='{.items[0].metadata.name}')
  kubectl exec -n "$NAMESPACE" "$POD" -- env | grep -E 'APP_KEY|STATIC_CRON_TOKEN'
  ```

Consultez [App_GKE](App_GKE.md) pour l'intégration et la rotation du pilote CSI Secret Store.

### E. Cron (transactions récurrentes) {#e-cron-recurring-transactions}

Firefly III exécute les transactions récurrentes, les rappels de factures et les budgets automatiques uniquement lorsqu'un appelant
atteint son point de terminaison cron. Il n'y a pas de planificateur intégré au processus.

- Un **`firefly-cron`** CronJob Kubernetes intégré (`curlimages/curl`, `0 3 * * *`) appelle
  le point de terminaison cron quotidiennement. Toutes les entrées `cron_jobs` que vous définissez lui sont ajoutées plutôt
  que de le remplacer.

### F. Réseau et ingress {#f-networking--ingress}

Par défaut, la charge de travail est exposée via une adresse IP externe Cloud Load Balancing. Un
domaine personnalisé avec un certificat géré par Google peut être activé, et une adresse IP statique peut être
réservée pour que l'adresse survive aux redéploiements.

- **Console :** Network services (Services réseau) → Load balancing ; VPC network (Réseau VPC) → IP addresses.
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails des adresses IP statiques.

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les flux stdout/stderr des pods sont acheminés vers Cloud Logging ; les métriques de GKE et Cloud SQL sont acheminées vers Cloud
Monitoring. Des tests de disponibilité et des politiques d'alerte optionnels sont disponibles.

- **Console :** Logging → Logs Explorer ; Monitoring → Dashboards / Alerting.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Firefly III {#3-firefly-iii-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job d'initialisation exécute `db-init.sh` en utilisant
  `postgres:15-alpine`. Il crée de manière idempotente le rôle applicatif et la base de données, et
  accorde les privilèges sur la base de données et le schéma `public`. Le job peut être relancé en toute sécurité.
- **Schéma créé au démarrage du conteneur.** Il n'y a **pas de job de migration séparé**. L'image
  `fireflyiii/core` exécute `php artisan migrate --force` et
  `firefly-iii:upgrade-database` à chaque démarrage, de sorte que la mise à niveau de `application_version`
  applique automatiquement les modifications de schéma une fois que `db-init` a provisionné la base de données.
- **`APP_KEY` est immuable après le premier démarrage.** Sa rotation rend illisibles tous les champs
  précédemment chiffrés.
- **Définissez `APP_URL` sur l'hôte externe** après l'attribution de l'adresse IP du LoadBalancer :
  ```bash
  kubectl patch deploy <service-name> -n "$NAMESPACE" \
    -p '{"spec":{"template":{"spec":{"containers":[{"name":"fireflyiii","env":[
      {"name":"APP_URL","value":"https://firefly.example.com"}
    ]}]}}}}'
  ```
  Ou définissez `application_domains` / `environment_variables` avant le déploiement.
- **L'inscription est fermée.** Le déploiement crée le propriétaire sur un nouveau site (voir `admin_email`).
- **Le point de terminaison cron pilote les éléments récurrente.** Le CronJob `firefly-cron` intégré appelle
  `GET <host>/api/v1/cron/<STATIC_CRON_TOKEN>` quotidiennement ; vérifiez-le avec
  `kubectl get cronjobs -n "$NAMESPACE"`.
- **Chemin de santé (health path).** La sonde de vivacité (liveness probe) utilise TCP sur le port 8080. La sonde de vivacité est de type HTTP
  sur le point de terminaison JSON non authentifié `/status` de Firefly III (HTTP 200, sans connexion).

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres
spécifiques ou notables pour Firefly III sont listés ; toutes les autres entrées sont héritées de
[App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | Adresses électroniques disposant d'un accès au projet et recevant les alertes de surveillance. |
| `resource_labels` | `{}` | Libellés (labels) appliqués à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `fireflyiii` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Version (release) de Firefly III à exécuter, sous forme de tag exact de son image. `latest` signifie la version testée `version-6.7.24`, afin qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et appliquez. |
| `admin_email` | `admin@example.com` | Adresse e-mail de connexion du premier propriétaire. Utilisé uniquement sur un nouveau site. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `prebuilt` | Déploie directement l'image officielle `fireflyiii/core`. |
| `min_instance_count` | `1` | Nombre minimal de réplicas (GKE exige ≥ 1). |
| `max_instance_count` | `1` | Nombre maximal de réplicas. |
| `container_port` | `8080` | Firefly III (Apache) écoute sur le port 8080. |
| `enable_cloudsql_volume` | `true` | Conteneur secondaire Auth Proxy ; requis pour la connectivité de bouclage vers Cloud SQL. |
| `enable_image_mirroring` | `true` | Met l'image en miroir dans Artifact Registry avant le déploiement. |
| `timeout_seconds` | `300` | Durée maximale des requêtes. |

> **Sites installés avant le 28 décembre 2026 : vérifiez cette limite avant de mettre à jour.** Jusqu'à cette date,
> `upload_max_filesize` et `post_max_size` n'avaient aucun effet, et Firefly III acceptait les fichiers jusqu'à 100 Mo. L'ancienne
> valeur par défaut `64M` peut être enregistrée dans votre déploiement, et elle devient effective avec la mise à jour. Si vous utilisez des fichiers plus volumineux, définissez les deux sur `100M` au préalable.

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres non secrets supplémentaires. Les valeurs principales (`DB_CONNECTION`, `PGSQL_SSL_MODE`, `TRUSTED_PROXIES`, `APP_ENV`, `DB_HOST=127.0.0.1`) sont définies automatiquement ; ajoutez `APP_URL`. |
| `secret_environment_variables` | `{}` | Correspondance entre variable d'environnement et nom de secret Secret Manager. `APP_KEY` et `STATIC_CRON_TOKEN` sont injectés automatiquement. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence de notification de rotation de Secret Manager. |

### Groupe 6 — Back-end GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Mode d'exposition du service Kubernetes. |
| `workload_type` | `null` | Résout vers `Deployment` lorsqu'il n'est pas défini ; définissez `StatefulSet` explicitement si nécessaire. |
| `session_affinity` | `ClientIP` | Le routage fixe (sticky) maintient la session d'un utilisateur sur un seul pod. |
| `network_tags` | `["nfsserver"]` | `nfsserver` est requis lorsque `enable_nfs = true`. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster décide des tags de ses machines. |
| `termination_grace_period_seconds` | `30` | Secondes à attendre après SIGTERM avant SIGKILL. |

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` | Non requis — Firefly III stocke tout son état dans PostgreSQL. |
| `stateful_pvc_size` / `stateful_pvc_mount_path` / `stateful_pvc_storage_class` | `10Gi` / `/data` / `standard-rwo` | Paramètres PVC par pod. |

### Groupe 9 — Politiques de fiabilité {#group-9--reliability-policies}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `false` | Désactivé par défaut car `max_instance_count = 1` (un PDB égal au nombre de réplicas bloque le drainage des nœuds). |
| `pdb_min_available` | `1` | Nombre minimal de pods disponibles lors des perturbations volontaires. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | Port TCP 8080 | Sonde de démarrage (startup probe). |
| `liveness_probe` | HTTP `/status`, délai de 300 s | Point de terminaison de santé JSON non authentifié de Firefly III. |
| `health_check_config` / `startup_probe_config` | Sondes au niveau App_GKE | Sondes d'infrastructure. |
| `uptime_check_config` | désactivé | Test de disponibilité (uptime check) Cloud Monitoring optionnel. |
| `alert_policies` | `[]` | Politiques d'alerte sur métriques optionnelles. |

### Groupe 11 — Jobs et tâches planifiées {#group-11--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laissez vide pour utiliser le job `db-init` intégré. |
| `cron_jobs` | `[]` | CronJobs supplémentaires. L'appel quotidien `firefly-cron` vers `/api/v1/cron/<STATIC_CRON_TOKEN>` est intégré et toujours ajouté en plus de ceux-ci. |
| `additional_services` | `[]` | Services secondaires (sidecars) ou auxiliaires déployés aux côtés de Firefly III. |

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Persister les pièces jointes et les données d'exécution à l'emplacement `/var/lib/fireflyiii`. |
| `nfs_mount_path` | `/var/www/html/storage/upload` | Chemin de montage à l'intérieur du conteneur. |

### Groupe 14 — Cloud Storage et Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Créer des seaux GCS supplémentaires au-delà du seau de téléversement. |
| `storage_buckets` | `[{ name_suffix = "data" }]` | Seaux supplémentaires à provisionner. |
| `gcs_volumes` | `[]` | Montages de volumes GCS Fuse via le pilote CSI. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | `7` / `true` / `30` | Politique de nettoyage Artifact Registry. |

### Groupe 15 — Cache Redis {#group-15--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Back-end de cache/session optionnel ; Firefly III utilise la base de données par défaut. |
| `redis_host` / `redis_port` / `redis_auth` | `""` / `6379` / `""` | Point de terminaison Redis et authentification. |

### Groupe 16 — Back-end de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `"POSTGRES_15"` | Défini explicitement, en correspondance avec le moteur `FireflyIII_Common` fixé pour cette application. |
| `application_database_name` | `fireflyiii` | Nom de la base de données, injecté sous `DB_DATABASE`. Immuable après le premier déploiement. |
| `application_database_user` | `fireflyiii` | Utilisateur applicatif, injecté sous `DB_USERNAME`. Immuable après le premier déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16 à 64 caractères). |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | désactivé | Rotation du mot de passe de la base de données. |

### Groupe 17 — Sauvegarde et maintenance {#group-17--backup--maintenance}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Rétention ; augmentez à 30–90 pour la production ou la conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | options de restauration | Restaurer à partir d'une sauvegarde lors du déploiement. |
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site dans lequel vous restaurez : clés du site ayant généré la sauvegarde. Voir ci-dessous. |

**Clés après une restauration.** Une partie de ce que conserve cette application est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` le nomme) — `APP_KEY` : les secrets à double facteur des utilisateurs et d'autres valeurs que Firefly III stocke de manière chiffrée. Cela ne figure pas dans une sauvegarde. Chaque sauvegarde consigne une empreinte de cette clé, et une restauration dans un site possédant une autre clé s'arrête avant de modifier quoi que ce soit et indique la marche à suivre. Conservez la valeur là où vous conservez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site dans lequel vous effectuez la restauration lors de son premier déploiement : `restore_data_keys = { APP_KEY = "..." }`. Une clé n'est créée que lors de la génération du secret du site ; sur un site existant, le paramètre ne modifie rien. Détails : le guide App_GKE, section « Clés après une restauration ».

### Groupe 19 — Domaine personnalisé, IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionner un Ingress pour les noms d'hôtes personnalisés + certificat managé. |
| `application_domains` | `[]` | Noms d'hôtes à desservir ; définit également `APP_URL`. |
| `reserve_static_ip` | `true` | Adresse IP externe stable d'un redéploiement à l'autre. |

### Groupe 20 — Identity-Aware Proxy (IAP) {#group-20--identity-aware-proxy-iap}

> **Recommandé pour les données de finances personnelles.** Firefly III détient des données financières sensibles
> — l'utilisation d'IAP en amont restreint l'accès aux identités Google authentifiées et autorisées.

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Exiger une connexion Google en amont de Firefly III. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Personnes autorisées à accéder. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Requis lorsque l'IAP est activé (sensible). |

> Une personne autorisée à accéder à une application protégée par IAP valide également la connexion Google des autres applications protégées par IAP dans le même projet :
> n'en utilisez qu'une par projet, ou les mêmes personnes pour toutes. Plus de détails dans [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Groupe 21 — Cloud Armor {#group-21--cloud-armor}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Attacher une politique Cloud Armor (WAF) au back-end de l'Ingress. |
| `admin_ip_ranges` | `[]` | Plages CIDR disposant d'un accès privilégié. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le back-end de l'Ingress GKE. |

### Groupe 8 / 22 — Quota de ressources, VPC-SC et journalisation d'audit {#group-8--22--resource-quota-vpc-sc--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_resource_quota` | `false` | ResourceQuota de l'espace de noms. Les valeurs de mémoire nécessitent des suffixes binaires (`4Gi`). |
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | Plages CIDR du niveau d'accès / mode simulation (dry-run). |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés (Cloud Audit Logs). |

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du Service Kubernetes. |
| `namespace` | Espace de noms dans lequel la charge de travail s'exécute. |
| `service_cluster_ip` | ClusterIP intra-cluster. |
| `service_external_ip` | IP LoadBalancer externe (quand une IP statique est réservée). |
| `service_url` | URL pour accéder à Firefly III. |
| `admin_password_secret` | Secret contenant le mot de passe généré du premier propriétaire. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données de l'application / utilisateur. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (`127.0.0.1` via le proxy d'authentification) / port. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut de surveillance et canaux. |
| `initialization_jobs` / `db_import_job` | Noms des jobs de configuration et d'import (optionnel). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `cicd_configuration` | Statut et détails CI/CD. |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et statut CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* au moment du plan — un réplica de lecture sans son primaire, IAP sans identités autorisées, un runtime `gen1` avec des montages NFS/GCS, un `redis_port`/`backup_retention_days` hors limites. Une configuration non valide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `APP_KEY` (généré automatiquement) | Ne jamais faire pivoter après le premier démarrage | Critique | Le faire pivoter rend illisibles tous les champs chiffrés précédemment — les données sont effectivement perdues. |
| `application_database_name` / `application_database_user` | Définir une fois | Critique | Immuable après le premier déploiement ; le renommage recrée la base de données / l'utilisateur et détruit toutes les données. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | L'activer sans `backup_file` valide fait échouer le job d'import. |
| `PGSQL_SSL_MODE` (`prefer` auto) | Laisser tel quel | Élevé | Forcer `require` par rapport à la boucle locale (loopback) en texte clair du proxy d'authentification échoue (« SSL n'est pas activé sur le serveur »). |
| `enable_cloudsql_volume` | `true` | Élevé | Le sidecar du proxy d'authentification est requis pour la connectivité de bouclage vers Cloud SQL. |
| `APP_URL` | LoadBalancer externe / URL de domaine | Élevé | Une URL non définie ou erronée rompt les liens absolus, les redirections et les callbacks OAuth. |
| `STATIC_CRON_TOKEN` / job cron | Laisser le job intégré `firefly-cron` en place | Élevé | Sans appel cron planifié, les transactions récurrentes, les factures et les budgets automatiques ne s'exécutent jamais. |
| `enable_nfs` | `true` | Élevé | Le désactiver place les pièces jointes sur le stockage éphémère du pod — les fichiers disparaissent lors du redémarrage du pod. |
| `session_affinity` | `ClientIP` | Élevé | Sans affinité de session (stickiness), l'état de session peut être routé vers différents pods et perturber l'interface utilisateur. |
| `enable_iap` | Activer pour les données privées | Élevé | Firefly III contient des données financières ; le laisser accessible publiquement l'expose. |
| Inscription (dans Firefly III) | Laisser fermée (par défaut) | Élevé | Avec l'inscription ouverte, toute personne disposant de l'URL peut créer un compte. |
| `quota_memory_requests` / `_limits` | Unités binaires (`4Gi`, `8192Mi`) | Critique | Les entiers bruts sont des octets et bloquent toute planification de pod dans l'espace de noms. |
| `backup_retention_days` | `7` (augmenter pour la prod) | Moyen | Trop court pour la conservation de la conformité. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_GKE](App_GKE.md)**. La configuration d'application spécifique à Firefly III partagée avec la variante Cloud Run est décrite dans **[FireflyIII_Common](FireflyIII_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Firefly III sur GKE Autopilot](../labs/FireflyIII_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Firefly III sur Google Cloud Run](FireflyIII_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Firefly III Common — Shared Application Configuration](FireflyIII_Common.md) — la configuration partagée par les deux cibles de déploiement.
