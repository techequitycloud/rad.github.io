---
title: "Grocy sur GKE Autopilot"
description: "Référence de configuration pour le déploiement de Grocy sur GKE Autopilot avec le module RAD : variables, architecture, mise en réseau et opérations."
---

<!-- translated-from: docs/modules/Grocy_GKE.md @ 3ab7d334 sha256:464d2989fbcd -->

# Grocy sur GKE Autopilot {#grocy-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Grocy_GKE.png" alt="Grocy sur GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

[Grocy](https://grocy.info/) est un ERP domestique et d'épicerie auto-hébergé :
suivi des stocks avec lecture de codes-barres, gestion des tâches et corvées, listes
de courses et planification des repas. Il se distingue du module `Mealie` de ce catalogue,
qui couvre uniquement la planification de repas et de recettes — Grocy est l'outil
d'ERP domestique plus complet. Ce module déploie Grocy sur **GKE Autopilot** au-dessus
du socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google
Cloud et Kubernetes ; `Grocy_GKE` est une fine surcouche qui fournit la configuration
propre à Grocy (image, port, sondes, raccordement du stockage) et transmet tout le
reste directement.

Ce guide se concentre sur les services cloud utilisés par Grocy et sur la manière de
les explorer et de les exploiter depuis la console Google Cloud et la ligne de
commande. Pour les mécanismes communs à toute application GKE — Workload Identity,
ingress et équilibrage de charge, mise à l'échelle automatique, CI/CD, Cloud Armor,
IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du
déploiement —, reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les
répéter ici.

---

## Ce que coûte Grocy sur RAD, et comment cela se compare {#what-grocy-costs-on-rad-and-how-that-compares}

**L'exécution de Grocy sur un pod GKE Autopilot dans votre propre projet Google Cloud coûte environ 42,08 $/mois en frais Google Cloud**, en plus d'un frais de module RAD unique de 75 crédits facturé une fois au moment du déploiement. Grocy est un ERP domestique léger avec sa propre base de données SQLite intégrée, de sorte que le coût d'exécution de ce déploiement est presque entièrement dû au petit serveur de fichiers NFS derrière lui, et non à une base de données gérée. Dans un projet géré par RAD, les frais de module tombent à 67,5 crédits (10 % de moins) et le coût d'exécution est mesuré à l'heure en crédits au lieu d'être facturé directement par Google — voir [Mettez-le en pause gratuitement](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous pour le seul avantage géré par RAD qu'un VPS auto-hébergé ne peut égaler — ou voir le [guide Cloud Run](Grocy_CloudRun.md) pour l'option à moindre coût.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module (une seule fois) | 75 crédits | 67,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût d'exécution Google Cloud | 42,08 $/mois, facturé par Google au prix catalogue | ~75 crédits/jour, mesuré au prix catalogue plus la marge de RAD |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | US$/mois (prix catalogue Google, us-central1) |
|---|---|
| Pod GKE Autopilot, 1x vCPU / 1 GiB | 36,08 $ |
| Cloud NAT et réseau | 5,00 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ |
| Frais de gestion de cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ si c'est votre seul cluster, sinon ~73 $ |
| **Total** | **42,08 $** |

*Les frais de gestion de cluster GKE sont exclus du total ci-dessus car ils sont partagés entre toutes les applications GKE du projet — 0 $ si c'est la seule, sinon environ 73 $/mois répartis entre le nombre d'applications que vous exécutez.*

### Comment cela se compare {#how-it-compares}

- Une comparaison auto-gérée : l'empreinte de 1 vCPU/1 GiB de Grocy est suffisamment légère pour une classe de VPS moins chère et plus petite que les boîtiers de milieu de gamme généralement cités ici — mais pour un point de référence direct, Hetzner CPX22/DigitalOcean 2 vCPU/4 Go coûtent environ 24 $/mois et un GCP e2-standard-2 environ 49 $/mois.
- Grocy n'a pas d'offre SaaS hébergée officielle — il n'est livré qu'en tant que logiciel auto-hébergé, il s'agit donc d'une comparaison VPS vs. pile gérée par RAD, et non RAD vs. un abonnement.
- Ce qu'un VPS nu ne vous offre pas : sauvegardes automatiques du fichier de données SQLite, rotation des secrets ou surveillance — la pile gérée de RAD couvre ces aspects même si la base de données sous-jacente ici n'est qu'un fichier.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

C'est l'avantage majeur d'un projet géré par RAD : il ne coûte rien lorsqu'il est mis en pause.
La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet (via la suppression douce récupérable de 30 jours propre à Google). Contrairement à la suppression d'un seul module, cela ne supprime **pas** Cloud SQL, les machines virtuelles ou les ressources de calcul une par une : tout le projet s'arrête simplement et aucun frais n'est facturé pendant cette période, puisque la facturation est déjà dissociée.

> **Une restauration n'est pas garantie — conservez vos propres backups.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration. Par conséquent, la restauration ne peut pas être considérée comme une méthode fiable pour récupérer un projet supprimé. Avant de procéder à une suppression, assurez-vous d'avoir effectué des backups appropriés des données et de la configuration de l'application, et de les avoir stockés en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces backups.

La restauration, réalisable dans un délai de 30 jours et uniquement par le propriétaire du projet, consiste à demander à Google de réactiver le projet et de rattacher son compte de facturation, puis à vous inviter à lancer un Update sur chaque déploiement pour confirmer que tout est revenu. Étant donné qu'aucun élément n'a été détruit individuellement, cet Update retrouve les mêmes ressources déjà en place : il s'agit d'une vérification et non d'une reconstruction, et un Update ne refacture jamais les frais de module. Les updates sont inclus dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.

Ce que cela implique : vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), vous devez effectuer la restauration vous-même dans un délai de 30 jours (passé ce délai, Google supprime définitivement le projet) et la restauration est admise comme la création d'un nouveau projet. Par conséquent, le solde de vos crédits achetés doit toujours atteindre le minimum requis par le palier (100 crédits pour le palier sandbox utilisé pour la plupart des études et démonstrations). Google indique que la plupart des services refonctionnent pleinement dans les 36 heures suivant une restauration.

Une lacune importante à noter : les backups nocturnes sont écrits dans un bucket situé à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (conformément à la suppression douce de Cloud Storage configurée par le module). Ne comptez donc pas dessus une fois le projet supprimé, même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé Grocy et que vous souhaitez conserver ce travail, extrayez un backup (vers Google Drive ou vers un bucket extérieur au projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois que 30 jours se sont écoulés sur un projet géré par RAD, il n'y a pas de pause gratuite —
la suppression supprime les ressources définitivement, et ramener Grocy signifie redéployer à partir de
zéro. Cela coûte 75 crédits (les frais de module ; les builds sont inclus).

La suppression ne permet d'économiser de l'argent que si Grocy reste inutilisé assez longtemps pour que le coût de redéploiement soit inférieur à son propre coût d'exécution — pour Grocy, cela représente environ 6 jours ou
plus. La majeure partie de ce coût d'exécution est généralement la base de données (et, lorsque ce module en utilise une, la VM de serveur de fichiers partagé ou le cluster GKE) — ceux-ci ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise, donc la suppression de cette application alors que quelque chose d'autre partage le projet n'économise que sa propre part de calcul.

Conservez d'abord les données : les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui,
donc copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

Sessions de lab, pour la formation : un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.

Environnements gérés, pour les sociétés de conseil : un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue de l'API Google Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les propres frais de RAD et les estimations de crédits quotidiens ; [documentation de Google sur la suppression/restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les affirmations de pause/restauration.

## 1. Vue d'ensemble {#1-overview}

Grocy s'exécute en tant que conteneur nginx + php-fpm (l'image amont LinuxServer.io `grocy`, non modifiée) sur GKE Autopilot sous forme de **StatefulSet**. Le déploiement associe un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot (StatefulSet) | 1 vCPU / 1 GiB par défaut, `min=max=1` (pas d'autoscaling — SQLite à écriture unique) |
| Base de données | Aucun | Grocy utilise une base de données SQLite embarquée — aucune instance Cloud SQL n'est créée |
| État persistant | **PVC de stockage par blocs** (`standard-rwo`, 20Gi) | `/config` (base de données SQLite, configuration, imports, sauvegardes) est monté sur un véritable périphérique de bloc, par pod via `volumeClaimTemplates` — voir §4 |
| Stockage d'objets | Cloud Storage | Un bucket `storage` est provisionné mais inutilisé lorsque le PVC est activé (comportement par défaut) |
| Cache | Aucun | `enable_redis` est codé en dur `false` dans `main.tf` — Grocy n'a aucune dépendance de cache |
| Secrets | Secret Manager | Le mot de passe du premier administrateur |
| Ingress | Service Kubernetes | `LoadBalancer` par défaut pour le module ; ce déploiement utilise `ClusterIP` (voir §5) |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **SQLite est la seule base de données prise en charge par Grocy.** Confirmé par la lecture du code source amont de Grocy (`services/DatabaseService.php`) — il n'y a aucune bifurcation de pilote vers MySQL/Postgres. `database_type` est figé à `NONE`.
- **Un véritable PVC de type bloc, et non NFS ou GCS FUSE — un choix de conception, et non la correction d'un bug.** `stateful_pvc_enabled = true` est la valeur par défaut du module, résolvant automatiquement `workload_type` en `"StatefulSet"`. `Grocy_Common` définit `enable_gcs_storage_volume = !stateful_pvc_enabled`, de sorte que le volume GCS-FUSE est entièrement ignoré dès lors que le PVC est utilisé (état par défaut). Voir la section §4 pour comprendre pourquoi c'est important et comment cela se compare à la variante Cloud Run.
- **Instance unique uniquement.** `min_instance_count = 1`, `max_instance_count = 1`. La base de données SQLite de Grocy fonctionne avec un seul écrivain sans prise en charge du clustering — et comme le StatefulSet utilise `volumeClaimTemplates`, augmenter le nombre de réplicas donnerait à chaque pod son propre PVC non synchronisé au lieu de partager `/config`.
- **Mot de passe administrateur généré.** L'image amont crée l'utilisateur `admin` avec un mot de passe publiquement connu et ne propose aucune variable d'environnement pour en définir un autre. Une étape de démarrage le remplace par un mot de passe généré avant le lancement du serveur web. Il se trouve dans le secret Secret Manager désigné par la sortie `admin_password_secret`.
- **Les sondes de santé ciblent `/` et non `/health`.** Grocy ne dispose pas de point de terminaison de santé dédié ; la page de connexion (`200`, non authentifiée) est utilisée à la fois pour les sondes de démarrage et de vivacité.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. Les noms de services et de ressources
sont rapportés dans les [Sorties](#6-outputs) du déploiement.

### A. GKE Autopilot — le StatefulSet Grocy {#a-gke-autopilot--the-grocy-statefulset}

Grocy s'exécute en tant que **StatefulSet** à réplica unique (pas un déploiement) afin que son
`volumeClaimTemplates` puisse lier un PVC de bloc stable par pod.

- **Console :** Kubernetes Engine → Charges de travail → sélectionnez le StatefulSet.
- **CLI :**
  ```bash
  kubectl get statefulset -n "$NAMESPACE"
  kubectl get pods -n "$NAMESPACE" -o wide
  kubectl describe statefulset <name> -n "$NAMESPACE"
  ```

Voir [App_GKE](App_GKE.md) pour les mécanismes StatefulSet vs. Deployment, la stratégie de déploiement et les requêtes/limites de ressources Autopilot.

### B. Le PVC de stockage par blocs `/config` {#b-the-config-block-storage-pvc}

Tout l'état de Grocy — la base de données SQLite intégrée (`grocy.db`), `config.php`,
les images/pièces jointes téléchargées et les sauvegardes — se trouve sous `/config`, monté sur un
véritable volume de blocs `standard-rwo` (PD équilibré) via le
`volumeClaimTemplates` du StatefulSet. C'est la décision de stockage la plus importante pour ce module
(voir §4) ; perdre ou mal configurer ce PVC entraîne la perte de toutes les données Grocy.

- **Console :** Kubernetes Engine → Stockage → Revendications de volume persistant.
- **CLI :**
  ```bash
  kubectl get pvc -n "$NAMESPACE"
  kubectl describe pvc <pvc-name> -n "$NAMESPACE"
  ```

### C. Cloud Storage {#c-cloud-storage}

Un bucket **Cloud Storage** `storage` dédié est provisionné automatiquement, mais
par défaut, il n'est **pas** utilisé pour sauvegarder `/config` — ce montage passe par le
PVC de bloc à la place (voir §4). Il reste disponible pour tout `gcs_volumes` personnalisé qu'un
opérateur ajoute.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~grocy"
  ```

### D. Réseau et ingress {#d-networking--ingress}

La valeur par défaut du module est un service `LoadBalancer` avec un domaine personnalisé facultatif via l'API Gateway. Le `config/deploy.tfvars` de ce déploiement remplace cela par `service_type = "ClusterIP"` avec `reserve_static_ip = false` (une contrainte de quota d'IP statique par projet) — accédez-y via `kubectl port-forward` ou depuis l'intérieur du cluster.

- **Console :** Kubernetes Engine → Passerelles, Services et Ingress.
- **CLI :**
  ```bash
  kubectl get svc -n "$NAMESPACE" -o wide
  kubectl port-forward -n "$NAMESPACE" svc/<service-name> 8080:80
  ```

Voir [App_GKE](App_GKE.md) pour l'API Gateway, les IP statiques et les domaines personnalisés.

### E. Cloud Logging et Monitoring {#e-cloud-logging--monitoring}

Les journaux des conteneurs sont acheminés vers Cloud Logging ; les métriques Kubernetes sont acheminées vers Cloud Monitoring,
avec des vérifications de disponibilité et des stratégies d'alerte facultatives.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  kubectl logs -n "$NAMESPACE" <pod-name> --tail=100
  ```

---

## 3. Comportement de l'application Grocy {#3-grocy-application-behaviour}

- **Aucune configuration de base de données au premier déploiement.** Grocy n'a pas de base de données externe ni de job `db-init` — il crée et migre son propre schéma SQLite intégré sous `/config` lors du premier démarrage.
- **La durabilité de `/config` dépend du PVC, pas d'une base de données gérée.** Étant donné que l'état complet de Grocy (base de données, configuration, imports, sauvegardes) réside dans des fichiers sur `/config`, la fiabilité du PVC de blocs *garantit* la fiabilité du déploiement. Confirmez que le PVC est lié et inscriptible avant de faire confiance à toute donnée qui y est écrite.
- **Mot de passe du premier administrateur.** Connectez-vous en tant que `admin` avec le mot de passe lu par `gcloud secrets versions access latest --secret=<admin_password_secret> --project "$PROJECT"`. Le contrôle s'exécute à chaque démarrage du conteneur. Seul le mot de passe connu publiquement est remplacé ; un mot de passe que vous choisissez n'est jamais modifié. Si le contrôle est ambigu, le démarrage s'arrête avec une erreur. Grocy lui-même n'a pas de variable d'environnement pour le mot de passe ; le secret `ADMIN_PASSWORD` est lu par cette étape.
- **Chemin de santé.** Les sondes de démarrage et de vivacité émettent toutes deux des requêtes HTTP `GET /`, ce qui renvoie la page de connexion de Grocy (`200`) sans authentification requise. Il ne s'agit pas d'un point de terminaison de santé dédié — Grocy n'en a aucun — mais cela indique de manière fiable que la pile nginx + php-fpm est opérationnelle.
- **La contrainte d'écriture unique est architecturale, pas un paramètre de mise à l'échelle.** Étant donné que la base de données SQLite de Grocy n'a pas d'équivalent MySQL/Postgres et ne prend pas en charge le clustering, `max_instance_count` doit rester à `1`. Aucune configuration ne permet d'activer en toute sécurité la mise à l'échelle horizontale pour ce module.
- **Testé en direct.** Le pod `grocygkee6a1e84d-0` a signalé `1/1 Running`, **0 redémarrages**. Les journaux de démarrage montrent un démarrage propre s6-overlay/LinuxServer — les migrations ont réussi, les clés TLS auto-signées ont été générées sous `/config/keys` sans erreur de permission, `[ls.io-init] done.`. `kubectl exec ... curl` vers `GET /` a renvoyé `302` → `Location: /stockoverview` → suivi vers `GET /login` → `200`, le corps contenant `<title>Login | Grocy</title>` (10 102 octets) — ce qui correspond exactement à la page de connexion vérifiée sur Cloud Run.

## 4. Pourquoi ce module utilise un PVC de bloc — une conception vierge, pas un correctif de bug {#4-why-this-module-uses-a-block-pvc--a-clean-slate-design-not-a-bug-fix}

Le câblage du stockage persistant de ce module mérite d'être compris par contraste avec
son homologue, `Grocy_CloudRun`.

Sur Cloud Run, Grocy montait à l'origine `/config` sur un bucket adossé à GCS-FUSE —
le modèle habituel de ce catalogue pour la configuration d'applications persistantes — et il bouclait en cas de crash en
production. Grocy écrit sur `data/grocy.db-journal` à chaque transaction de base de données
(environ toutes les 1 à 2 secondes en utilisation légère), et la couche de traduction de stockage d'objets de GCS FUSE,
construite autour de la sémantique d'objet entier à cohérence éventuelle,
ne pouvait pas supporter cette fréquence d'écriture. La solution Cloud Run a été de passer `/config`
à un montage Cloud Filestore (NFS) à la place — voir le
[guide Grocy_CloudRun, §4](Grocy_CloudRun.md#4-why-config-uses-nfs-instead-of-gcs-fuse--the-real-story)
pour l'histoire complète.

`Grocy_GKE` n'a jamais eu ce problème à résoudre, car il a été conçu avec un
primitif de stockage différent dès le départ : `stateful_pvc_enabled = true` est la
valeur par défaut du module, qui exécute Grocy en tant que StatefulSet avec un véritable **périphérique de bloc**
(`standard-rwo`, un disque persistant équilibré) monté par pod à
`/config`. Un PVC de bloc n'est pas un système de fichiers réseau et pas une couche de traduction de stockage d'objets —
du point de vue du conteneur, il se comporte exactement comme un disque local,
avec une véritable sémantique POSIX (renommer, fsync, verrous de plage d'octets) et aucune
couche FUSE ne se trouve entre le moteur SQLite et les octets sur le disque. Il n'y a
rien ici qu'un fichier journal à haute fréquence d'écriture puisse submerger.

`Grocy_Common` encode cette relation directement :
`enable_gcs_storage_volume = !stateful_pvc_enabled` — donc chaque fois que le PVC est
activé (par défaut), le volume GCS-FUSE qui a causé le bug de Cloud Run n'est même jamais
câblé. Cela signifie également que le bug de permission de montage UID/GID gcsfuse **séparé** spécifique à GKE
rencontré ailleurs dans ce catalogue (confirmé sur des modules comme
PeerTube_GKE, où un conteneur non root ne peut pas écrire sur un montage gcsfuse sans
options de montage explicites `uid`/`gid`) ne s'applique tout simplement pas ici non plus — il n'y a pas
de montage gcsfuse à mal configurer.

`stateful_fs_group = 1000` correspond aux PUID/PGID réels de l'image LinuxServer.io
(1000/1000), de sorte que le PVC de bloc est monté avec des droits d'écriture pour le groupe du processus réel du conteneur —
confirmé en direct : le journal de démarrage du pod montre des clés TLS auto-signées générées
sous `/config/keys` sans aucune erreur de permission.

**Le résultat : ce module a été déployé et vérifié sans aucun bug trouvé ou
corrigé.** Là où l'histoire de `Grocy_CloudRun` est "le mauvais primitif de stockage a cassé
SQLite, et voici la solution", l'histoire de `Grocy_GKE` est plus simple — le bon primitif de stockage
pour une charge de travail SQLite mono-écriture a été choisi dès le départ, et rien
n'a cassé.

---

## 5. Variables de configuration {#5-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Grocy sont listés ; toute autre entrée est héritée de [App_GKE](App_GKE.md) avec son comportement standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `grocy` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_display_name` | `Grocy` | Nom lisible par l'homme affiché dans la console. |
| `application_version` | `latest` | Tag de l'image LinuxServer. `"latest"` se résout en `v4.6.0-ls333` épinglé (l'ARG de build `GROCY_VERSION`, pas le générique `APP_VERSION`). |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `cpu_limit` / `memory_limit` | `1000m` / `1Gi` | Grocy est léger ; la mémoire par défaut offre une marge pour les téléchargements d'images/pièces jointes. |
| `min_instance_count` | `1` | Maintient le pod chaud — évite les démarrages à froid. |
| `max_instance_count` | `1` | **Doit rester à `1`.** La base de données SQLite de Grocy est mono-écriture sans support de clustering, et le `volumeClaimTemplates` d'un StatefulSet donne à chaque réplica supplémentaire son propre PVC non synchronisé. |
| `container_port` | `80` | Port HTTP par défaut de Grocy. |
| `enable_cloudsql_volume` | `false` | Grocy n'a pas de Cloud SQL — conservez `false`. |

### Groupe 6 — Configuration du backend GKE {#group-6--gke-backend-configuration}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `workload_type` | `null` | Se résout automatiquement en `"StatefulSet"` car `stateful_pvc_enabled = true` par défaut. |
| `service_type` | `LoadBalancer` | Valeur par défaut du module pour une application accessible par navigateur. Ce déploiement remplace par `ClusterIP` via `config/deploy.tfvars` (contrainte de quota d'IP statique par projet). |

### Groupe 7 — Configuration du StatefulSet {#group-7--statefulset-configuration}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | **La décision de conception fondamentale pour ce module** — voir §4. Un vrai PVC de stockage par blocs, pas un système de fichiers réseau ou GCS FUSE. |
| `stateful_pvc_size` | `20Gi` | Taille suffisante pour contenir la base de données SQLite, les images/pièces jointes et les sauvegardes sous `/config`. |
| `stateful_pvc_mount_path` | `/config` | Grocy conserve tout son état (base de données, configuration, téléchargements, sauvegardes) ici. Ne pas modifier sauf si le chemin des données de l'image upstream change. |
| `stateful_pvc_storage_class` | `standard-rwo` | Disque persistant équilibré — un véritable périphérique de blocs, pas de couche de traduction FUSE. |
| `stateful_fs_group` | `1000` | Correspond aux PUID/PGID réels de Grocy (1000/1000) — confirmé en direct via la génération réussie de clés TLS sous `/config/keys`. |

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | **Non utilisé sur GKE**, contrairement à `Grocy_CloudRun` qui repose sur NFS. Le PVC de bloc remplace ce rôle ici. |

### Groupe 15 — Redis {#group-15--redis}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` (valeur par défaut de la variable) | **Remplacé inconditionnellement par `false` dans `main.tf`** quelle que soit la valeur de cette variable — Grocy n'a pas de dépendance de cache. |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | Fixe — Grocy n'a aucune base de données SQL. |

### Groupe 11 — Automatisation des charges de travail {#group-11--workload-automation}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Pas de job d'initialisation par défaut — Grocy amorce son propre schéma SQLite au premier démarrage. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/`, délai de 15s, 10 tentatives | Page de connexion de Grocy — aucun point de terminaison de santé dédié n'existe. |
| `liveness_probe` | HTTP `/`, délai de 30s, 3 tentatives | Même point de terminaison que la sonde de démarrage. |

Toutes les autres entrées sont héritées de [App_GKE](App_GKE.md) avec un comportement standard.

---

## 6. Sorties {#6-outputs}

| Sortie | Description |
|---|---|
| `service_name` / `namespace` / `service_cluster_ip` | Identité du service Kubernetes. |
| `service_external_ip` / `service_url` | Adresse externe (si `LoadBalancer` et une IP statique sont utilisés). |
| `statefulset_name` | Nom du StatefulSet exécutant Grocy. |
| `storage_buckets` | Buckets Cloud Storage créés (le bucket `storage`, inutilisé pour `/config` lorsque le PVC est activé). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut et canaux de surveillance. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `initialization_jobs` | Noms des jobs d'initialisation créés (vides par défaut). |
| `kubernetes_ready` | Indique si l'endpoint du cluster est disponible et si toutes les ressources Kubernetes sont déployées. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | Statut et détails de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et statut CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe de l'utilisateur admin. |

---

## 7. Pièges de configuration et valeurs par défaut judicieuses {#7-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service
> dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration
> via le moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et
> combinaisons* au moment du plan. La plupart des entrées hors limites ou
> contradictoires sont interceptées avant qu'aucune ressource ne soit créée.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | Critique | Le désactiver sans montage `gcs_volumes` correspondant fait revenir `/config` à GCS FUSE, reproduisant le risque de corruption lié à la fréquence des écritures confirmé sur `Grocy_CloudRun` — une couche de traduction réseau / stockage d'objets ne peut pas supporter le modèle d'écriture `grocy.db-journal` de Grocy. |
| `stateful_pvc_mount_path` | `/config` | Critique | Grocy intègre en dur son chemin de données vers `/config`. Modifier le chemin de montage sans modification d'image correspondante fait perdre l'accès à la base de données, à la configuration et aux fichiers téléversés. |
| `max_instance_count` | `1` | Critique | La base de données SQLite de Grocy fonctionne avec un écrivain unique et ne prend pas en charge le clustering. Étant donné que le StatefulSet utilise `volumeClaimTemplates`, toute valeur supérieure à `1` ne partage même pas le stockage entre réplicas — chaque pod obtient sa propre copie isolée des données. |
| `stateful_fs_group` | `1000` | Élevé | Grocy s'exécute en UID 1000 / GID 1000 (LinuxServer PUID/PGID). Un `fsGroup` non concordant rend le PVC ininscriptible pour le processus réel du conteneur, générant des erreurs de permission au premier démarrage. |
| `enable_redis` | Nimporte quelle valeur — ignorée | Faible | `main.tf` intègre en dur `enable_redis = false` indépendamment de cette variable, donc la définir à `true` n'a aucun effet. Ce n'est pas un risque, juste un no-op bon à savoir. |
| `database_type` | `NONE` | Moyen | Grocy l'ignore entièrement (aucun chemin de code ne la lit), mais définir autre chose provisionne une instance Cloud SQL inutilisée et facturée. |
| Mot de passe admin | Généré (`admin_password_secret`) | Moyen | Une sauvegarde restaurée à partir d'un site plus ancien peut réintroduire le mot de passe publiquement connu ; le démarrage suivant du conteneur le remplace. |
| `min_instance_count` | `1` | Faible | Définir `0` permet des économies mais réintroduit des démarrages à froid sur la pile nginx + php-fpm de Grocy. |

---

Pour le comportement du socle mentionné tout au long de ce document (Workload
Identity, ingress et répartition de charge, autoscaling, CI/CD, Cloud Armor,
IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images),
consultez **[App_GKE](App_GKE.md)**. La configuration applicative spécifique à
Grocy partagée avec la variante Cloud Run est décrite dans
**[Grocy_Common](Grocy_Common.md)**. Pour le bug de corruption du stockage que
ce module évite par conception, consultez **[Grocy_CloudRun](Grocy_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Grocy sur GKE Autopilot](../labs/Grocy_GKE.md) — déployez-le étape par étape, avec les écrans de console et les commandes à chaque étape.
- [Grocy sur Google Cloud Run](Grocy_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Grocy Common — Configuration d'application partagée](Grocy_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Mealie sur GKE Autopilot](Mealie_GKE.md), [Homebox sur GKE Autopilot](Homebox_GKE.md), [Wallos sur GKE Autopilot](Wallos_GKE.md), [LubeLogger sur GKE Autopilot](LubeLogger_GKE.md) dans la solution **Gestion de la maison et de la vie**.
