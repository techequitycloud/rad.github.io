---
title: "Docuseal on GKE Autopilot"
description: "Référence de configuration pour le déploiement de Docuseal sur GKE Autopilot avec le module RAD — variables, architecture, réseau et exploitation."
---

<!-- translated-from: docs/modules/Docuseal_GKE.md @ 3ab7d334 sha256:96cc015d69f9 -->

# Docuseal on GKE Autopilot {#docuseal-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Docuseal_GKE.png" alt="Docuseal sur GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

DocuSeal est une plateforme de signature de documents open-source — une alternative
autohébergée à DocuSign permettant de créer, remplir et signer des documents PDF à l'aide
d'un générateur de formulaires visuel, de modèles réutilisables et de pistes d'audit.
Ce module déploie DocuSeal sur **GKE Autopilot** par-dessus le socle [App_GKE](App_GKE.md),
qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par DocuSeal et sur la manière de les
explorer et de les exploiter depuis la Google Cloud Console et la ligne de commande. Pour
les mécanismes communs à toutes les applications GKE — Workload Identity, ingress,
autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls,
sauvegardes et cycle de vie du déploiement —, référez-vous au [guide du socle App_GKE](App_GKE.md)
plutôt que de les répéter ici.

---

## Ce que coûte Docuseal sur RAD, et comment cela se compare {#what-docuseal-costs-on-rad-and-how-that-compares}

**Le module GKE Autopilot de Docuseal sur RAD coûte environ 149,81 $ US par mois sans licence par utilisateur.** Cela se compare aux 20 $ US par utilisateur et par mois pour le plan Pro hébergé de Docuseal. Un serveur auto-géré est moins cher en espèces, mais vous devez alors gérer vous-même la base de données, les sauvegardes, les correctifs de sécurité et les mises à niveau. Exceptionnellement pour ce catalogue, ce module GKE est en fait l'option la moins chère pour Docuseal — le [guide Cloud Run](Docuseal_CloudRun.md) par défaut maintient le calcul alloué en continu plutôt que de le réduire à zéro, ce qui coûte actuellement un peu plus cher (environ 180,87 $ US par mois) ; consultez ce guide uniquement si vous avez spécifiquement besoin de Cloud Run. Les chiffres sont à jour au 8 octobre 2026 ; les sources sont listées à la fin de cette section.

Si vous n'en avez besoin qu'occasionnellement — pour des études, une démo, une activité saisonnière — un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, de sorte que ces 149,81 $ US deviennent quelques dollars par mois. Voir **Mettez-le en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 175 crédits (17,50 $ US au prix de la recharge) | 157,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés au temps de build à la minute | Idem |
| Coût de fonctionnement Google Cloud | Facturé par Google à votre propre compte de facturation, environ **149,81 $ US par mois** pour la configuration par défaut (tableau ci-dessous) | Mesuré à l'heure en crédits ; RAD publie **141 crédits par jour**, environ 4 230 par mois (environ 423 $ US au prix de la recharge ; estimé à partir des prix catalogue Google, et incluant les frais de cluster) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est maintenu en réserve |

10 crédits coûtent 1 $ US en recharge unique, et moins avec un plan mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 2x vCPU / 4 Gio | 79,35 $ US |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| Frais de gestion de cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ si c'est votre seul cluster, sinon ~73 $ |
| **Total** | **environ 149,81 $ US** |

### Comment cela se compare {#how-it-compares}

| Option | Par mois | Qui l'exécute |
|---|---|---|
| Docuseal, plan Pro (par utilisateur) | 20 $ US par mois | Docuseal |
| **RAD, GKE Autopilot, votre propre projet** | **Environ 149,81 $ US** | L'automatisation de RAD, dans votre projet |
| **RAD, GKE Autopilot, un projet géré par RAD** | **Environ 333 $ US** | RAD |

- Le plan Pro de Docuseal est tarifé par signataire ; même avec cinq utilisateurs (100 $ US/mois), il coûte plus cher que le coût de fonctionnement du projet propre à RAD, et le coût de RAD ne change pas lorsque vous ajoutez un autre signataire.
- Le plan Basic de Docuseal est gratuit mais plafonné à 10 e-mails de demande de signature par mois ; le module de RAD exécute le même logiciel open source sans un tel plafonnement.

### Pausez-le gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Docuseal s'exécute dans **un projet géré pour vous par RAD**, vous disposez d'une deuxième option qui va bien au-delà de la réduction à zéro : **supprimer l'ensemble du projet et le restaurer dans les 30 jours pour un coût quasi nul.** Cette solution convient beaucoup mieux à un usage occasionnel de Docuseal (études, démo, activité saisonnière) que de le laisser tourner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration. Par conséquent, la restauration ne peut pas être considérée comme une méthode fiable pour récupérer un projet supprimé. Avant de supprimer le projet, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application, et d'avoir stocké ces sauvegardes en dehors du projet. Si la restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne supprime pas le projet immédiatement : il le conserve, récupérable, pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est généré pendant cette période d'attente. Contrairement à la suppression d'un seul module, cette opération ne supprime pas un par un Cloud SQL, la machine virtuelle NFS ou le pod GKE : l'ensemble du projet et tout ce qu'il contient s'arrête tout simplement.
- **La restauration est une vérification, pas un refactoring.** Dans un délai de 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattachera son compte de facturation, puis vous invite à exécuter **Update** (Mettre à jour) sur chaque déploiement pour confirmer que tout est revenu. Étant donné qu'aucun élément n'a été détruit individuellement, cette mise à jour (Update) retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification et non d'une reconstruction, et une mise à jour ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Un mois d'utilisation occasionnelle peut donc coûter quelques dollars, et non les 423 $ par mois nécessaires pour le maintenir en fonctionnement.** Déployez Docuseal, utilisez-le pendant un certain temps, puis supprimez le projet. Restaurez-le la prochaine fois que vous en aurez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module une seule fois et les heures où Docuseal a réellement été actif.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet « bring-your-own » où RAD gère uniquement la facturation), et vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google supprime définitivement le projet. La restauration est validée de la même manière que la création d'un nouveau projet : votre solde de crédits achetés doit toujours atteindre le seuil minimum du palier (100 crédits pour le palier sandbox, ce qui correspond à la plupart des utilisations pour les études et les démos). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.
- **Une lacune réelle : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un bucket situé à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression différée de Cloud Storage, telle que configurée par le module). Ne comptez donc pas dessus une fois que vous avez supprimé le projet, même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé les données et que vous souhaitez les conserver, copiez une sauvegarde en dehors du projet (vers Google Drive ou un bucket externe au projet) avant de procéder à la suppression, tout comme pour le flux de travail de redéploiement décrit ci-dessous. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.


### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

GKE maintient au moins un pod en cours d'exécution, il ne se met donc jamais à l'échelle zéro de lui-même. L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois la fenêtre de 30 jours passée, le moyen d'arrêter de payer est de supprimer le déploiement et de le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** Les frais de module à nouveau (les builds sont inclus) : 175 crédits (17,50 $ US), et environ une heure, car RAD recrée le projet et les services partagés avant Docuseal. La suppression permet d'économiser de l'argent une fois que Docuseal resterait inutilisé pendant environ **4 jours ou plus** dans votre propre projet (environ 4,99 $ US par jour), ou environ **2 jours ou plus** dans un projet géré par RAD (141 crédits par jour).
- **Supprimez tout ce que Docuseal utilise.** La majeure partie du coût de fonctionnement est la base de données et la VM NFS/cache. Ils ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise, donc la suppression de Docuseal pendant que quelque chose d'autre partage le projet n'économise que la partie calcul de Docuseal.
- **Conservez vos données en premier.** Les sauvegardes nocturnes de la base de données sont écrites dans un bucket à l'intérieur du déploiement, et ce bucket est supprimé avec lui. Avant de supprimer, copiez la dernière sauvegarde sur Google Drive, ou sur un bucket que vous conservez.
- **Notez vos paramètres.** RAD ne recrée pas un déploiement supprimé pour vous ; vous entrez à nouveau les paramètres lors du déploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant dispose de Docuseal dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute Docuseal pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud Billing Catalog ; frais propres à RAD et estimations de crédits quotidiens de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes et la fenêtre de pause/restauration. [Tarification DocuSeal](https://www.docuseal.com/pricing) pour le chiffre du plan Pro ;

## 1. Vue d'ensemble {#1-overview}

DocuSeal s'exécute sous la forme d'une unique charge de travail web Ruby on Rails (Puma). Le déploiement combine un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Pods Rails/Puma sur le port 3000, 2 vCPU / 4 GiB par défaut |
| Base de données | Cloud SQL for PostgreSQL 15 | Obligatoire — DocuSeal ne prend pas en charge MySQL ou d'autres moteurs |
| Documents persistants | Filestore / NFS **ou** PVC de type bloc | Les documents importés résident sur `/data/docuseal` |
| Stockage d'objets | Cloud Storage | Un bucket provisionné automatiquement (ce n'est pas le stockage de documents par défaut) |
| Secrets | Secret Manager | `SECRET_KEY_BASE` généré automatiquement ; mot de passe de base de données |
| Ingress | Cloud Load Balancing | LoadBalancer externe, domaine personnalisé optionnel + certificat géré |

**Valeurs par défaut judicieuses utiles à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** Le moteur de base de données est figé par la couche applicative partagée ; la sélection de tout autre moteur provoque l'échec du démarrage.
- **`container_port = 3000` et les sondes doivent y correspondre.** Sur GKE, la variable d'environnement `PORT` n'est **pas** injectée (contrairement à Cloud Run), donc Puma utilise sa configuration par défaut (port 3000). Si `container_port` ou les sondes pointent ailleurs, elles se connectent à un port inactif et le pod ne devient jamais Ready, même si l'application est saine.
- **Le sidecar Auth Proxy est utilisé sur GKE.** `enable_cloudsql_volume = true` exécute le sidecar Cloud SQL Auth Proxy, de sorte que DocuSeal accède à PostgreSQL via `127.0.0.1` (TCP en clair, TLS terminé par le proxy) — le point d'entrée emprunte la branche locale (loopback).
- **`SECRET_KEY_BASE` est généré automatiquement** et stocké dans Secret Manager. Il ne doit jamais être permuté après le premier démarrage — faire cela invalide tous les cookies de session signés et déconnecte tous les utilisateurs.
- **Les documents importés nécessitent un volume persistant.** Par défaut, `enable_nfs = true` monte le volume NFS partagé sur `/data/docuseal` ; vous pouvez également définir `stateful_pvc_enabled = true` (ce qui sélectionne automatiquement un StatefulSet) avec `stateful_pvc_mount_path = /data/docuseal` pour un PVC de type bloc par pod.
- **Minimum 1 réplica** (GKE ne prend pas en charge la mise à l'échelle à zéro) ; `session_affinity` prend la valeur par défaut `ClientIP` et une IP statique est réservée afin que l'adresse du LoadBalancer persiste après les nouveaux déploiements.
- **Pas de Redis.** DocuSeal n'a pas besoin d'un Redis externe (`enable_redis = false`).
- **Les migrations s'exécutent au démarrage.** DocuSeal applique ses propres migrations ActiveRecord à chaque démarrage ; le seul job d'initialisation crée le rôle et la base de données PostgreSQL.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres
identifiants sont rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail DocuSeal {#a-gke-autopilot--the-docuseal-workload}

Les pods DocuSeal sont planifiés sur Autopilot, qui facture le CPU/la mémoire
demandés par les pods. L'autoscaling horizontal des pods dimensionne le
déploiement entre le nombre minimum et maximum de réplicas. Lorsqu'un PVC de
bloc est activé, la charge de travail devient un StatefulSet.

- **Console :** Kubernetes Engine → Charges de travail → sélectionnez la charge de
  travail DocuSeal pour les pods, les révisions et les événements. Kubernetes
  Engine → Services et Ingress affiche l'IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"           # current vs target utilisation
  ```

Voir [App_GKE](App_GKE.md) pour la gestion d'Autopilot, de la mise à l'échelle et
du type de charge de travail (Déploiement vs StatefulSet).

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

DocuSeal stocke toutes les données de l'application (modèles, soumissions, signataires, utilisateurs, piste d'audit) dans une instance Cloud SQL pour PostgreSQL 15 gérée. Les pods y accèdent en privé via le sidecar **Cloud SQL Auth Proxy** sur `127.0.0.1` ; aucune adresse IP publique n'est exposée. Lors du premier déploiement, un job d'initialisation crée la base de données et le rôle de l'application.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, le nom de la base de données, l'utilisateur et le secret Secret Manager contenant le mot de passe sont tous affichés dans la section [Sorties](#5-outputs). Pour le modèle de connexion, les sauvegardes automatisées et la rotation des mots de passe, consultez [App_GKE](App_GKE.md).

### C. Documents persistants — NFS ou PVC de bloc {#c-persistent-documents--nfs-or-block-pvc}

DocuSeal écrit les documents et pièces jointes téléchargés à `/data/docuseal`. Par
défaut, cela est pris en charge par le volume **NFS** partagé (`enable_nfs = true`) ;
alternativement, un **PVC de bloc** par pod (`stateful_pvc_enabled = true`, 10 Gio par défaut) monté
au même chemin le prend en charge dans un StatefulSet.

- **Console :** Filestore → Instances (NFS) ; Kubernetes Engine → Stockage (PVC).
- **CLI :**
  ```bash
  kubectl get pvc -n "$NAMESPACE"
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- ls -la /data/docuseal
  ```

Voir [App_GKE](App_GKE.md) pour le modèle de découverte NFS et les modèles de PVC
StatefulSet.

### D. Cloud Storage {#d-cloud-storage}

Un bucket **Cloud Storage** (suffixe de nom `storage`) est provisionné
automatiquement et le compte de service de la charge de travail se voit accorder
l'accès. Le magasin de documents de DocuSeal utilise par défaut le volume
persistant ci-dessus, de sorte que ce bucket est disponible pour une utilisation
auxiliaire plutôt que comme magasin de documents principal.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<bucket-name>/           # bucket name is in the Outputs
  ```

Voir [App_GKE](App_GKE.md) pour les options CMEK et les montages GCS Fuse.

### E. Secret Manager {#e-secret-manager}

Un secret cryptographique est généré automatiquement et stocké dans Secret
Manager : `SECRET_KEY_BASE` (utilisé par Rails pour signer les cookies de session et
autres valeurs signées). Le mot de passe de la base de données est géré
séparément par la fondation.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~docuseal"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Le nom du secret du mot de passe de la base de données se trouve dans les
[Sorties](#5-outputs). Voir [App_GKE](App_GKE.md) pour l'intégration et la
rotation de Secret Store CSI.

### F. Réseau et ingress {#f-networking--ingress}

Par défaut, la charge de travail est exposée via une IP externe Cloud Load Balancing (`service_type = LoadBalancer`) avec une adresse IP statique réservée afin que l'adresse persiste lors des redéploiements. Un domaine personnalisé avec un certificat géré par Google peut être activé.

- **Console :** Network services → Load balancing ; VPC network → IP addresses.
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les détails concernant les domaines personnalisés, Cloud CDN et l'adresse IP statique.

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les sorties standard/erreur des pods (Rails se connecte à la sortie standard)
sont acheminées vers Cloud Logging ; les métriques GKE et Cloud SQL sont
acheminées vers Cloud Monitoring. Des tests de disponibilité et des politiques
d'alerte facultatifs sont disponibles.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Docuseal {#3-docuseal-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job d'initialisation s'exécute `db-init.sh` en utilisant `postgres:15-alpine`. Il se connecte via le Cloud SQL Auth Proxy et crée de manière idempotente le rôle et la base de données `docuseal`, accorde tous les privilèges, réattribue la propriété du schéma `public` au rôle de l'application (PostgreSQL 15 n'accorde plus `CREATE` sur `public` par défaut) et indique au conteneur secondaire (sidecar) du proxy de s'arrêter afin que le pod du job se termine. Le job peut être relancé en toute sécurité.
- **Migrations au démarrage.** DocuSeal exécute automatiquement ses propres migrations ActiveRecord à chaque démarrage en tant que rôle de l'application, de sorte que la mise à niveau de la version de l'application applique les modifications de schéma sans étape de migration séparée.
- **`SECRET_KEY_BASE` est immuable après le premier démarrage.** Il est généré une seule fois et écrit dans Secret Manager. Sa rotation invalide tous les cookies de session signés, obligeant chaque utilisateur à se reconnecter. N'effectuez une rotation que pendant une fenêtre de maintenance planifiée.
- **Chemin de santé.** Les sondes de démarrage, de vivacité et de disponibilité (readiness) ciblent `/up` — le point de terminaison de santé intégré de Rails, qui renvoie un code `200` non authentifié une fois que l'application est démarrée. Les sondes s'exécutent sur le port 3000 ; étant donné que GKE n'injecte pas `PORT`, `container_port` et le port de la sonde doivent tous deux être 3000.
- **Premier administrateur.** Le module crée le compte et son premier administrateur avant que le site ne soit public : connectez-vous avec `admin_email` (par défaut `admin@example.com`) et le mot de passe généré dans Secret Manager (sortie `admin_password_secret`), puis modifiez le nom, l'e-mail et le mot de passe dans votre profil. La page de configuration propre à DocuSeal est fermée dès le départ, de sorte qu'un inconnu ne peut pas s'approprier le site. Un site qui compte déjà des utilisateurs n'est jamais modifié : un propriétaire qui a créé le compte sur la page de configuration le conserve, et le mot de passe généré n'est pas utilisé.
- **Documents persistants.** Les documents importés se trouvent dans `/data/docuseal` sur le volume NFS (ou le PVC bloc). Inspectez le point de montage depuis un pod :
  ```bash
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- df -h /data/docuseal
  ```
- **Inspecter l'exécution du job :**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<job-name>
  ```

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la
plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour
DocuSeal sont listés ; toutes les autres entrées sont héritées de
[App_GKE](App_GKE.md) avec leur comportement standard et leurs valeurs par
défaut.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Court suffixe qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | Adresses e-mail ayant accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `docuseal` | Nom de base des ressources. Ne le modifiez pas après le premier déploiement. |
| `application_version` | `latest` | Version de DocuSeal à exécuter, sous forme de tag exact de son image. `latest` désigne la version testée `3.4.4`, afin qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et faites un apply. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définir `false` pour provisionner uniquement l'infrastructure. |
| `container_resources` | `{ cpu_limit = "2000m", memory_limit = "4Gi" }` | Limites et requêtes CPU/mémoire pour le conteneur DocuSeal. |
| `min_instance_count` | `1` | Réplicas minimum ; GKE nécessite ≥ 1. |
| `max_instance_count` | `5` | Réplicas maximum. |
| `container_port` | `3000` | Puma écoute sur 3000 ; les sondes doivent correspondre. Ne pas modifier. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image DocuSeal dans Artifact Registry. |
| `container_image_source` | `custom` | Wrapper léger construit à partir de `docuseal/docuseal`. |

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres supplémentaires non secrets. Les valeurs principales (`RAILS_LOG_TO_STDOUT`, `WORKDIR`) sont définies automatiquement. |
| `secret_environment_variables` | `{}` | Mappage de variable d'environnement → nom de secret Secret Manager. `SECRET_KEY_BASE` est injecté automatiquement. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Comment le service Kubernetes est exposé. |
| `workload_type` | `null` | Sélectionne automatiquement le déploiement ; devient StatefulSet lorsque `stateful_pvc_enabled = true`. |
| `session_affinity` | `ClientIP` | Routage persistant pour les sessions d'interface utilisateur. |
| `reserve_static_ip` | `true` | IP externe stable entre les redéploiements. |
| `database_type` | `POSTGRES_15` | Moteur PostgreSQL 15 fixe. |
| `enable_cloudsql_volume` | `true` | Sidecar Auth Proxy → TCP de bouclage. Maintenir activé. |

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` | Définir `true` pour un PVC de bloc par pod (sélectionne automatiquement StatefulSet) comme alternative à NFS. |
| `stateful_pvc_mount_path` | `/data/docuseal` | Chemin de montage du PVC — doit correspondre à `WORKDIR` de DocuSeal. |
| `stateful_pvc_size` | `10Gi` | Taille de stockage du PVC par pod. |
| `stateful_fs_group` | `0` | fsGroup appliqué au volume PVC. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/up`, délai 60s, timeout 10s, période 15s, 30 tentatives | Sonde de démarrage vers le point de terminaison de santé de Rails. |
| `liveness_probe` | HTTP `/up`, délai 60s, timeout 5s, période 30s, 3 tentatives | Sonde de vivacité. |
| `uptime_check_config` | `{ enabled=false, path="/" }` | Test de disponibilité Cloud Monitoring facultatif ; désactivé par défaut. |

### Groupe 11 — Jobs et tâches planifiées {#group-11--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide pour utiliser le job intégré `db-init` (crée le rôle + la base de données). |

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Monter le volume NFS partagé à `/data/docuseal` pour les documents persistants (le modèle de persistance par défaut). |
| `nfs_mount_path` | `/data/docuseal` | Chemin de montage — doit correspondre à `WORKDIR` de DocuSeal. |

### Groupe 15 — Cache et file d'attente Redis {#group-15--redis-cache--queue}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | DocuSeal n'a pas besoin de Redis externe ; laissez désactivé. |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_database_name` | `docuseal` | Nom de la base de données PostgreSQL. Immutable après le premier déploiement. |
| `application_database_user` | `docuseal` | Utilisateur de la base de données de l'application. Immutable après le premier déploiement. |

Tous les autres inputs suivent le comportement standard de [App_GKE](App_GKE.md).

**Clés après un restauration.** Une partie de ce que cette application conserve est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` la nomme) — `SECRET_KEY_BASE` : les paramètres que DocuSeal stocke de manière chiffrée (identifiants de messagerie et de stockage) et les secrets à usage unique des utilisateurs. Elle ne figure pas dans une sauvegarde. Chaque sauvegarde consigne une empreinte de celle-ci, et une restauration dans un site doté d'une autre clé s'arrête avant de modifier quoi que ce soit et indique comment procéder. Conservez la valeur là où vous gardez des copies de vos sauvegardes (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site dans lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { SECRET_KEY_BASE = "..." }`. Une clé n'est créée qu'au moment de la génération du secret du site ; sur un site existant, le paramètre ne modifie rien. Détails : le guide App_GKE, section « Clés après une restauration ».

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées en cas de déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel la charge de travail s'exécute. |
| `service_cluster_ip` | ClusterIP interne au cluster. |
| `stage_service_cluster_ips` | Mappage des adresses ClusterIP pour les services spécifiques aux environnements (stage). |
| `service_external_ip` | IP externe du LoadBalancer (lorsqu'une IP statique est réservée). |
| `service_url` | URL pour accéder à DocuSeal. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` | Nom de la base de données de l'application. |
| `database_user` | Utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (127.0.0.1 via le proxy d'authentification Auth Proxy) / port. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | État de la surveillance et canaux. |
| `initialization_jobs` / `db_import_job` | Noms des jobs de configuration et (optionnel) d'importation. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `cicd_configuration` | État et détails de la CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État de VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | État de la journalisation d'audit et de CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré du premier administrateur. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* au moment du plan (plan time) — un `Deployment` `workload_type` associé à `stateful_pvc_enabled = true`, des unités non binaires `quota_memory_*`, IAP sans identités autorisées, un `database_type` qui ne correspond pas à une extension activée. Une configuration non valide provoque l'échec du **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée ; la plupart des erreurs ci-dessous sont ainsi détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `SECRET_KEY_BASE` (généré automatiquement) | Ne jamais effectuer de rotation après le premier démarrage | Critique | Une rotation invalide tous les cookies de session signés — tous les utilisateurs sont déconnectés. |
| `enable_nfs` / `stateful_pvc_enabled` | Exactement un activé | Critique | Sans aucun des deux, les documents sont écrits sur le disque éphémère du pod et sont perdus lors d'un redémarrage ou d'un replanification. |
| `nfs_mount_path` / `stateful_pvc_mount_path` | `/data/docuseal` | Critique | Doit correspondre à `WORKDIR` de DocuSeal ; un chemin non concordant signifie que les documents sont écrits sur un stockage non persistant. |
| `application_database_name` / `application_database_user` | Définir une seule fois | Critique | Immutable après le premier déploiement ; le renommage recrée la base de données / l'utilisateur et détruit toutes les données. |
| `container_port` | `3000` | Élevé | GKE n'injecte pas `PORT` ; un port non concordant amène les sondes à cibler un port mort et le pod ne passe jamais à l'état Ready. |
| `enable_cloudsql_volume` | `true` | Élevé | Le sidecar Auth Proxy fournit le chemin de bouclage (loopback) attendu par le point d'entrée ; le désactiver rompt la connectivité à la base de données sur GKE. |
| `workload_type` | `null` / `StatefulSet` | Élevé | Forcer `Deployment` avec `stateful_pvc_enabled = true` échoue au moment du plan. |
| `session_affinity` | `ClientIP` | Moyen | Sans affinité de session (stickiness), les sessions de signature en plusieurs étapes risquent d'être routées vers des pods différents. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Des nombres entiers bruts sont traités comme des octets et bloquent toute planification de pod dans l'espace de noms. |
| `memory_limit` | `4Gi` | Moyen | Le rendu et la signature de PDF sont gourmands en mémoire ; une réduction excessive risque une erreur OOM sous charge. |
| `application_version` | `latest` (`3.4.4`) ou un tag exact | Moyen | Version de DocuSeal à exécuter, sous forme de tag exact de son image. `latest` désigne la version testée `3.4.4`, garantissant qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et lancez un apply. |

---

Pour tout ce qui concerne le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique (autoscaling), ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_GKE](App_GKE.md)**. La configuration applicative spécifique à DocuSeal et partagée avec la variante Cloud Run est décrite dans **[Docuseal_Common](Docuseal_Common.md)**.

<!-- related-guides -->

## Guides connexes {#related-guides}

- [Lab pratique : DocuSeal sur GKE Autopilot](../labs/Docuseal_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [DocuSeal sur Google Cloud Run](Docuseal_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [DocuSeal Common — Configuration d'application partagée](Docuseal_Common.md) — la configuration partagée par les deux cibles de déploiement.
