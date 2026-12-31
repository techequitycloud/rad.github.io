---
title: "Filebrowser sur GKE Autopilot"
description: "Référence de configuration pour le déploiement de Filebrowser sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Filebrowser_GKE.md @ 2ea88681 sha256:7049f23a5c4b -->

# Filebrowser sur GKE Autopilot {#filebrowser-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Filebrowser_GKE.png" alt="Filebrowser sur GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

File Browser est un gestionnaire de fichiers Web minimaliste et open source écrit en Go — il expose une arborescence de répertoires via HTTP pour parcourir, téléverser, éditer et partager des fichiers. Ce module déploie Filebrowser sur **GKE Autopilot** par-dessus le socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Filebrowser, ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide du module socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Filebrowser sur RAD et comment cela se compare {#what-filebrowser-costs-on-rad-and-how-that-compares}

**Dans un projet Google Cloud dont vous êtes propriétaire, Filebrowser sur le module GKE Autopilot de RAD coûte environ 42 $ par mois, plus 7,50 $ une seule fois par déploiement, sans licence par utilisateur.** Filebrowser est un gestionnaire de fichiers Web minimaliste et auto-hébergé doté d'une base de données SQLite intégrée. Les chiffres sont valables au 8 octobre 2026 ; les sources sont listées à la fin de cette section.

Si cette application s'exécute dans un projet géré par RAD pour vous, elle peut être supprimée et restaurée dans un délai de 30 jours sans frais supplémentaires au lieu de tourner en permanence — un déploiement à usage occasionnel ne coûte donc que quelques dollars par mois, au lieu des 225 $ par mois nécessaires pour le maintenir en fonctionnement continu. Voir **Mettre en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 75 crédits (7,50 $ au prix de la recharge) | 67,5 crédits (10 % de réduction) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (calendrier UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou un build en échec, jusqu'à 10 builds en échec par jour (UTC). Les sessions de lab et les projets clients font exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **42 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Facturé à l'heure en crédits ; RAD publie **75 crédits par jour**, soit environ 2 250 par mois (environ 225 $ au prix de la recharge ; estimé à partir des prix publics de Google, frais de cluster inclus) |
| Propriété | Vous êtes propriétaire du projet et de sa facturation ; RAD le déploie et le met à jour | RAD est propriétaire du projet, avec des garde-fous, des quotas et des alertes de budget ; vous disposez d'un accès à la console et un solde minimum acheté est maintenu en réserve |

**Pourquoi les deux colonnes diffèrent.** Le montant pour le projet géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ par mois) et le socle partagé du projet. Dans votre propre projet, le niveau gratuit (free tier) de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que suppose le chiffre pour un projet personnel. Ce montant est estimé à partir des prix publics de Google, car l'historique GKE géré par RAD est encore insuffisant pour le mesurer exactement ; la confirmation de déploiement ne l'affiche donc pas. Une seconde application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quel que soit leur montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans le cadre d'une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins avec un abonnement mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, si bien qu'une seconde application n'ajoute pas de seconde base de données.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix publics de Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 1 vCPU / 1 Go, en fonctionnement continu | 36 $ |
| Passerelle Cloud NAT et adresse IP | 5 $ |
| Cloud Storage pour les sauvegardes | 1 $ |
| **Total** | **environ 42 $** |

Le niveau gratuit de GKE couvre les frais de gestion d'un cluster Autopilot ou zonal par compte de facturation, de sorte que le total ci-dessus suppose qu'il s'agit de ce cluster ; le cas échéant, ajoutez environ 73 $ par mois.

### Comment cela se compare {#how-it-compares}

Nous n'avons pas trouvé d'offre commerciale gérée ou SaaS spécifique pour Filebrowser au 8 octobre 2026 ; la comparaison honnête consiste donc à l'exécuter vous-même :

| Option | Par mois | Qui l'exécute |
|---|---|---|
| Hetzner CPX22 (2 vCPU / 4 Go) | ~24 $ | Vous : OS, mises à jour, sauvegardes, correctifs de sécurité |
| DigitalOcean Droplet 2 vCPU / 4 Go | 24 $ | Vous : OS, mises à jour, sauvegardes, correctifs de sécurité |
| GCP Compute Engine e2-standard-2 (2 vCPU / 8 Go) | ~49 $ | Vous : OS, mises à jour, sauvegardes, correctifs de sécurité |
| **RAD, GKE Autopilot, votre propre projet** | **42 $**, plus 7,50 $ une fois | L'automatisation de RAD, dans votre projet |

L'empreinte propre de Filebrowser ici (1 vCPU / 1 Go) est plus légère que celle de cette machine de référence ; un palier plus petit et moins cher chez les mêmes fournisseurs l'exécuterait également sans problème.

- **RAD n'est généralement pas moins cher en espèces qu'un VPS nu — la différence réside dans ce qui est géré pour vous.** Le prix d'un VPS n'inclut pas le temps passé par l'administrateur pour les sauvegardes, les correctifs de sécurité et les mises à niveau de l'OS ; le Cloud SQL géré de RAD (là où cette application utilise une base de données), Secret Manager et la surveillance prennent le relais.
- **Filebrowser est un gestionnaire de fichiers Web minimaliste et auto-hébergé doté d'une base de données SQLite intégrée.** C'est ce qui détermine quelle colonne compte le plus : pour la plupart des équipes qui exécutent ce type d'outil, un fonctionnement prévisible et sans intervention vaut bien plus que d'économiser quelques dollars sur la facture mensuelle.

### Mettre en pause gratuitement : supprimer un projet géré par RAD, le restaurer quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Filebrowser s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une autre option que la réduction d'échelle : **supprimer l'ensemble du projet et le restaurer dans les 30 jours pour quasi rien.** Cette approche convient bien mieux à un déploiement dont vous n'avez besoin qu'occasionnellement — préparation d'une certification, démonstration, besoin saisonnier — que de le faire tourner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après leur restauration ; vous ne pouvez donc pas compter sur la restauration comme seule méthode de récupération d'un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne le supprime pas immédiatement : il le conserve, récupérable, pendant 30 jours et, comme la facture est déjà dissociée, rien n'est facturé pendant cette attente. Contrairement à la suppression d'un module individuel, cela ne démonte pas GKE Autopilot composant par composant — l'ensemble du projet, et tout ce qu'il contient, s'arrête simplement.
- **La restauration est une vérification, pas un rebuild.** Dans un délai de 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattaché son compte de facturation, puis vous invite à lancer une **Update** sur chaque déploiement pour confirmer que tout est revenu en ordre. Comme rien n'a été détruit individuellement, cette Update retrouve les ressources existantes telles quelles — il s'agit d'une vérification et non d'un rebuild, et une Update ne refacture jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Un mois d'utilisation occasionnelle ne coûte donc que quelques dollars, et non les 225 $ par mois d'un fonctionnement continu.** Déployez Filebrowser, utilisez-le pour une session, supprimez le projet. Restaurez-le la prochaine fois que vous en avez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module une seule fois et le nombre d'heures où il a réellement été en ligne.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet externe où RAD ne gère que la facturation), et vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement. La restauration est soumise aux mêmes règles que la création d'un nouveau projet : votre solde de crédits achetés doit toujours couvrir le plancher du palier (100 crédits pour le palier bac à sable utilisé pour la plupart des études ou des démos). Google indique que la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.

### Ne payer que pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

GKE maintient au moins un pod en cours d'exécution, de sorte que Filebrowser ne descend jamais à zéro de lui-même. L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois la période de 30 jours écoulée, la méthode pour cesser de payer consiste à supprimer le déploiement et à le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 75 crédits (7,50 $). La suppression permet d'économiser de l'argent si Filebrowser devait autrement rester inutilisé pendant environ 6 jours ou plus dans votre propre projet (environ 1,40 $ par jour), ou environ 1 jour ou plus dans un projet géré par RAD (75 crédits par jour).
- **Notez vos paramètres.** RAD ne recrée pas un déploiement supprimé pour vous ; vous saisissez à nouveau les paramètres lors du déploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant obtient Filebrowser dans son propre projet Google Cloud pour une durée de 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur construit un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour son propre compte. Tout est supprimé à la fin de la session et les crédits non utilisés sont restitués au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle les comptes directement avec le client. Si le solde du portefeuille faibli, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de facturation inattendue. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou mobile money.

**Sources (8 octobre 2026) :** Prix publics de Google Cloud issus de l'API Cloud Billing Catalog ; tarifs propres de RAD et estimation des crédits journaliers sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour le mécanisme de pause et de restauration. Les prix évoluent ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

> **Plus maintenu.** Les créateurs ont arrêté File Browser le 1er septembre 2026. Ce module installe leur dernière version,
> `v2.63.23` ; aucun correctif de sécurité supplémentaire ne sera publié. Ils conseillent de ne pas l'exposer directement sur Internet, mais de le placer derrière sa propre authentification et de désactiver l'exécuteur de commandes (il est désactivé par défaut). Ils indiquent également qu'une session volée ne peut pas être
> close. C'est pourquoi le site n'a pas d'adresse publique par défaut : ouvrez-le sur votre propre ordinateur avec `kubectl port-forward`.
> Pour l'utiliser depuis Internet, conservez `service_type = "ClusterIP"` et définissez `enable_custom_domain = true`, `enable_iap = true`,
> le client IAP et `iap_authorized_users` : les utilisateurs se connectent alors d'abord via Google. **Un site installé avant ce comportement par défaut
> perd son adresse publique lors de sa prochaine mise à jour**, à moins que ces paramètres n'aient été choisis ; ses données sont conservées. L'adresse réservée
> est définitivement restituée à Google, de sorte qu'un nom DNS qui y pointe cesse de fonctionner. Pour conserver un site tel quel, définissez
> `service_type = "LoadBalancer"`, `enable_custom_domain = true` et `reserve_static_ip = true` **avant** la mise à jour.
> Planifiez une migration vers un autre gestionnaire de fichiers.

Filebrowser s'exécute sous la forme d'une unique charge de travail Web en Go. Elle est délibérément minimale — pas de base de données
SQL, pas de cache, pas de file d'attente — de sorte que le déploiement assemble un petit ensemble de
services Google Cloud :

| Capacité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Pod Go unique, 1 vCPU / 1 Go par défaut ; `min = max = 1` |
| État persistant | Cloud Storage (GCS FUSE) **ou** un PVC bloc | Monté sur `/database` ; héberge la base de données SQLite intégrée |
| Base de données | Aucune (SQLite intégrée) | `database_type = NONE` ; aucun Cloud SQL n'est provisionné |
| Cache & file d'attente | Aucun | Filebrowser n'utilise pas Redis |
| Secrets | Secret Manager | Le premier mot de passe administrateur ; les utilisateurs résident dans la base SQLite |
| Ingress | Cloud Load Balancing | Service `ClusterIP` par défaut ; domaine personnalisé + certificat géré disponibles |

**Valeurs par défaut judicieuses à connaître dès le départ :**

- **L'état réside dans un fichier SQLite intégré à `/database`.** Filebrowser ne possède pas de base de données
  Cloud SQL. Ses utilisateurs, paramètres et liens de partage sont stockés dans
  `/database/filebrowser.db`. Par défaut, `/database` est un PVC bloc sur un StatefulSet ;
  ce n'est qu'avec `stateful_pvc_enabled = false` qu'il s'agit d'un compartiment (bucket) Cloud Storage monté via
  GCS FUSE (voir ci-dessous).
- **GCS FUSE vs. PVC bloc.** Avec `stateful_pvc_enabled = true` (par défaut), la charge de travail devient
  un **StatefulSet** doté d'un PersistentVolumeClaim (PVC) bloc persistant (par défaut `20Gi`) monté sur
  `/database`, et le volume GCS FUSE est automatiquement désactivé pour éviter un double montage
  sur le même chemin. Un PVC bloc offre à SQLite un verrouillage de fichiers POSIX correct
  et constitue le choix le plus robuste pour un gestionnaire de fichiers avec état.
- **Instance unique par conception.** `min_instance_count = max_instance_count = 1`.
  SQLite ne tolère pas les écritures concurrentes — conservez un seul réplica.
- **Mot de passe administrateur généré.** `start.sh` fournit à l'utilisateur `admin` le mot de passe
  provenant de Secret Manager avant que le site ne soit public.
- **Pas de Redis, pas de job d'initialisation.** `enable_redis = false` et aucun job `db-init` ne s'exécute ; le
  pod est prêt dès que le conteneur démarre.
- **Port de conteneur 80.** Filebrowser sert du HTTP/1.1 en clair sur le port 80.
- **Pas d'adresse publique par défaut.** `service_type = "ClusterIP"`, `enable_custom_domain = false`
  et `reserve_static_ip = false`. Avec un domaine personnalisé, fournissez `application_domains` pour desservir
  un nom d'hôte avec un certificat géré par Google.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms (namespace) et les autres
identifiants sont indiqués dans les [sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Filebrowser {#a-gke-autopilot--the-filebrowser-workload}

Filebrowser s'exécute sous la forme d'un StatefulSet à réplica unique (`stateful_pvc_enabled = true`, par
défaut ; un Deployment lorsqu'il s'agit de `false`) planifié sur Autopilot, qui facture le CPU et la mémoire
effectivement demandés par le pod.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Filebrowser pour afficher
  les pods, les révisions et les événements. Kubernetes Engine → Services & Ingress affiche le
  Service et toute adresse IP externe éventuelle.
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl get statefulset,pvc -n "$NAMESPACE"          # when stateful_pvc_enabled = true
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, l'autoscaling et le
type de charge de travail (Deployment vs StatefulSet) sont gérés.

### B. Cloud Storage / PVC bloc — état persistant {#b-cloud-storage--block-pvc--persistent-state}

Filebrowser n'a pas de base de données Cloud SQL. Sa base de données SQLite intégrée
(`/database/filebrowser.db`) est stockée sur le point de montage `/database` :

- **Par défaut — StatefulSet (`stateful_pvc_enabled = true`) :** un **PersistentVolumeClaim** (PVC) bloc
  (par défaut `20Gi`, StorageClass `standard-rwo`) monté sur `/database` ; le volume GCS FUSE
  est désactivé pour éviter un double montage. Conservez cette option : la base de données de Filebrowser
  repose sur bbolt, qui effectue des écritures à des décalages arbitraires que GCS FUSE rejette.
- **Deployment (`stateful_pvc_enabled = false`) :** un compartiment **Cloud Storage** dédié
  monté via GCS FUSE par l'intermédiaire du pilote CSI.

- **Console :** Cloud Storage → Buckets (Compartiments) ; ou Kubernetes Engine → Storage (Stockage) → PVCs.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~storage"   # GCS FUSE mode
  gcloud storage ls gs://<data-bucket>/filebrowser.db
  kubectl get pvc -n "$NAMESPACE"                                            # PVC mode
  ```

Consultez [App_GKE](App_GKE.md) pour les options CMEK, GCS FUSE et les PVC de StatefulSet.

### C. Secret Manager {#c-secret-manager}

Filebrowser possède un secret d'application, à savoir le premier mot de passe de l'utilisateur `admin`
(nommé par la sortie `admin_password_secret`). Il n'y a pas de clé de chiffrement ou de secret JWT
à gérer, car tout l'état des identités réside dans la base de données SQLite. Secret
Manager détient également les secrets gérés par la plateforme (par exemple, les jetons CI/CD si configurés).

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~filebrowser"
  ```

Consultez [App_GKE](App_GKE.md) pour l'intégration de Secret Store CSI et la rotation.

### D. Réseau et ingress {#d-networking--ingress}

Par défaut, le Service n'est accessible que depuis l'intérieur du cluster (`service_type = "ClusterIP"`),
sur `http://<service>.<namespace>.svc.cluster.local`. Pour ouvrir le site sur votre propre ordinateur :

```bash
kubectl port-forward -n "$NAMESPACE" "svc/$NAMESPACE" 8080:80
# then open http://localhost:8080
```

- **Console :** Network services (Services réseau) → Load balancing (Équilibrage de charge) ; VPC network (Réseau VPC) → IP addresses (Adresses IP).
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails des adresses IP statiques.

### E. Cloud Logging et Monitoring {#e-cloud-logging--monitoring}

La sortie standard (stdout/stderr) des pods est acheminée vers Cloud Logging ; les métriques GKE sont acheminées vers Cloud Monitoring.
Des tests de disponibilité (uptime checks) et des règles d'alerte facultatifs sont disponibles.

- **Console :** Logging → Logs Explorer (Explorateur de journaux) ; Monitoring → Dashboards (Tableaux de bord) / Alerting (Alertes).
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Filebrowser {#3-filebrowser-application-behaviour}

- **Pas de configuration de base de données au premier déploiement.** Il n'y a pas de job `db-init` ni d'instance
  Cloud SQL. Lors du premier démarrage, le binaire Filebrowser crée sa base de données SQLite sur
  `/database/filebrowser.db` si elle n'existe pas déjà, avec l'utilisateur `admin`.
- **Persistance de l'état.** Les utilisateurs, les paramètres et les liens de partage résident entièrement dans
  `/database/filebrowser.db` sur le point de montage `/database` (compartiment GCS FUSE ou PVC bloc),
  ce qui leur permet de survivre aux redémarrages et aux redéploiements. Les fichiers eux-mêmes se trouvent dans
  `/database/files` (`FB_ROOT`), sur le même disque.
- **Premier mot de passe administrateur.** Connectez-vous en tant que `admin` avec le mot de passe lu par
  `gcloud secrets versions access latest --secret=<admin_password_secret> --project "$PROJECT"`.
  Cette vérification s'exécute à chaque démarrage de conteneur. Seul un premier mot de passe (celui connu publiquement ou celui généré
  par un nouveau site) est remplacé ; un mot de passe que vous avez choisi n'est jamais modifié. Si la vérification est
  incertaine, le conteneur s'arrête avec une erreur.
- **Mise à jour depuis la v2.32.0.** Ne définissez rien : avec `application_version = "latest"`, la mise à jour suivante compile la v2.63.23. Les utilisateurs,
  les fichiers et les liens de partage sont conservés. L'image des créateurs ne s'exécute plus en tant que root et démarre différemment ; l'image propre du module
  conserve le comportement de la v2.32.0, de sorte que rien sur le disque n'a besoin d'être modifié.
- **Contrainte d'écriture unique.** La base de données SQLite intégrée ne prend pas en charge
  les écritures concurrentes. Conservez `min_instance_count = max_instance_count = 1` ; un PVC bloc de
  StatefulSet fournit un verrouillage de fichiers correct mais reste limité à un réplica unique.
- **Chemin de santé.** Les sondes de démarrage (startup) et de vivacité (liveness) ciblent **`/health`** — l'endpoint
  de santé non authentifié de Filebrowser, qui renvoie `200` dès que le serveur est
  à l'écoute :
  ```bash
  kubectl exec -n "$NAMESPACE" statefulset/<service-name> -- wget -qO- http://localhost:80/health
  ```
- **Pas de Redis.** `enable_redis = false` ; Filebrowser est un gestionnaire de fichiers autonome
  sans file d'attente ni cache. La valeur par défaut `enable_redis = true` d'App_GKE est explicitement
  remplacée.
- **Une image personnalisée nécessite `imagePullPolicy = Always`.** L'image est un wrapper léger
  compilé et mis en miroir dans Artifact Registry ; App_GKE définit `imagePullPolicy = Always`
  pour les images personnalisées ou mises en miroir afin qu'un rebuild suivi d'un redéploiement récupère toujours la couche fraîche.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls
les paramètres spécifiques ou notables pour Filebrowser sont listés ; toutes les autres entrées sont
héritées d'[App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `filebrowser` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Tag d'image Filebrowser. `latest` se résout vers l'élément épinglé `v2.63.23` au moment du build ; épinglez explicitement en production. |

### Groupe 4 — Exécution et mise à l'échelle (Runtime) {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `1000m` | CPU par pod ; Filebrowser est léger. |
| `memory_limit` | `1Gi` | Mémoire par pod ; 256 Mio sont amplement suffisants pour le serveur Go. |
| `min_instance_count` | `1` | Réplicas minimums. À maintenir à 1 — SQLite ne gère qu'un seul écrivain. |
| `max_instance_count` | `1` | **À maintenir à 1** pour éviter les écritures SQLite concurrentes. |
| `container_port` | `80` | Écouteur HTTP/1.1 de Filebrowser. |
| `enable_cloudsql_volume` | `false` | Filebrowser n'a pas de Cloud SQL ; laissez `false`. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image Filebrowser dans Artifact Registry. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `ClusterIP` | Pas d'adresse publique par défaut, car l'application ne reçoit plus de correctifs de sécurité. |
| `workload_type` | `null` | Se résout automatiquement vers `StatefulSet` lorsque `stateful_pvc_enabled = true`, sinon `Deployment`. |
| `session_affinity` | `None` | Réplica unique, le routage affine (sticky) est donc inutile. |

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | Définissez `true` pour stocker `/database` sur un PVC bloc au lieu de GCS FUSE (recommandé pour le verrouillage de fichiers SQLite). |
| `stateful_pvc_size` | `20Gi` | Taille de stockage PVC par pod. |
| `stateful_pvc_mount_path` | `/database` | Chemin de montage — doit correspondre au répertoire de `FB_DATABASE`. |
| `stateful_pvc_storage_class` | `standard-rwo` | StorageClass (`standard-rwo` Balanced PD ; `premium-rwo` pour des IOPS plus élevées). |

### Groupe 9 — Politiques de fiabilité {#group-9--reliability-policies}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protéger la disponibilité lors des mises à niveau des nœuds. |
| `pdb_min_available` | `1` | Nombre minimum de pods disponibles lors de perturbations volontaires. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/health` délai de 15s | Sonde de démarrage (startup) ; Filebrowser expose `/health` une fois prêt. |
| `liveness_probe` | HTTP `/health` délai de 30s | Sonde de vivacité (liveness) sur l'endpoint non authentifié `/health`. |
| `uptime_check_config` | `{enabled=false, path="/health"}` | Test de disponibilité (uptime check) Cloud Monitoring ; désactivé par défaut. |
| `alert_policies` | `[]` | Politiques d'alerte sur métriques facultatives. |

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | NFS est désactivé par défaut ; non nécessaire pour Filebrowser. |
| `nfs_mount_path` | `/mnt/nfs` | Chemin de montage à l'intérieur du conteneur. |

### Groupe 14 — Cloud Storage et Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Créer le compartiment Filebrowser `/database` (et tout `storage_buckets` supplémentaire). |
| `storage_buckets` | `[]` | Compartiments supplémentaires à provisionner. |
| `gcs_volumes` | `[]` | Montages GCS FUSE supplémentaires. Le compartiment `/database` est ajouté automatiquement (sauf si un PVC est utilisé). |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

### Groupe 15 — Cache Redis et file d'attente {#group-15--redis-cache--queue}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Hérité d'App_GKE et **non** remplacé par ce module. Filebrowser n'utilise pas Redis, définissez-le donc sur `false` lors du déploiement — le laisser actif câblerait une dépendance inutilisée. |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

Non applicable — Filebrowser n'a pas de base de données SQL. `database_password_length` et
`db_name` / `db_user` sont transmis au socle uniquement pour des raisons de compatibilité ;
`database_type` est fixé à `NONE` par `Filebrowser_Common`.

### Groupe 19 — Domaine personnalisé, IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `false` | Provisionner un Ingress pour les noms d'hôtes personnalisés + un certificat géré. |
| `application_domains` | `[]` | Noms d'hôtes à desservir. |
| `reserve_static_ip` | `false` | Adresse IP externe stable entre les redéploiements. |

### Groupe 20 — Identity-Aware Proxy (IAP) {#group-20--identity-aware-proxy-iap}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Exiger une connexion Google en amont de Filebrowser. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Requis lorsque l'IAP est activé (sensible). |

> Une personne autorisée à accéder à une application via l'IAP passe également la connexion Google des autres applications protégées par l'IAP dans le même projet :
> n'en prévoyez qu'une par projet, ou les mêmes personnes sur toutes. Plus d'informations dans [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR des niveaux d'accès / mode simulation (dry-run). |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

Toutes les autres entrées suivent le comportement standard d'[App_GKE](App_GKE.md).

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de
localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du Service Kubernetes. |
| `namespace` | Espace de noms dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | ClusterIP interne au cluster. |
| `stage_service_cluster_ips` | Table de correspondances des ClusterIP pour les services spécifiques aux environnements (stage). |
| `service_external_ip` | IP externe du LoadBalancer (lorsqu'une adresse IP statique est réservée). |
| `service_url` | URL pour accéder à Filebrowser. |
| `storage_buckets` | Compartiments Cloud Storage créés (inclut le compartiment `/database` en mode GCS FUSE). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut de surveillance et canaux. |
| `initialization_jobs` | Noms de tout job d'initialisation (vide par défaut). |
| `statefulset_name` | Nom du StatefulSet (lorsque `stateful_pvc_enabled = true`). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `cicd_configuration` | Statut et détails CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Statut de la journalisation d'audit et CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe de l'utilisateur admin. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur du socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* au moment du plan — IAP sans informations d'identification OAuth, `min_instance_count > max_instance_count`, `workload_type = Deployment` conjointement avec `stateful_pvc_enabled = true`, valeurs de mémoire ResourceQuota sans suffixes d'unités binaires. Une configuration invalide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment du apply ou à l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| Volume `/database` (compartiment ou PVC) | Ne jamais supprimer | Critique | La base SQLite intégrée y réside ; sa suppression détruit tous les utilisateurs, paramètres et liens de partage. |
| Premier mot de passe administrateur (`admin`) | Généré (`admin_password_secret`) | Moyen | Une sauvegarde restaurée à partir d'un ancien site peut réintroduire le mot de passe connu publiquement ; le démarrage du conteneur suivant le remplace. |
| `service_type` | `ClusterIP` (par défaut) | Élevé | Avec `LoadBalancer`, ou un domaine personnalisé sans IAP, seule l'authentification d'une application dépourvue de correctifs de sécurité protège les fichiers. |
| `max_instance_count` | `1` | Élevé | Une valeur >1 soumet la base de données SQLite unique à des écritures concurrentes, ce qui la corrompt. |
| `stateful_pvc_mount_path` | `/database` | Élevé | Doit correspondre au répertoire de `FB_DATABASE` ; une inéquation stocke la base de données sur un disque éphémère et entraîne la perte de l'état au redémarrage. |
| `stateful_pvc_enabled` + `enable_gcs_storage_volume` | Laisser Common désactiver GCS FUSE | Élevé | Les deux à `/database` provoquent un double montage ; Common active automatiquement `enable_gcs_storage_volume = false` lorsque le PVC est présent — ne forcez pas les deux. |
| `container_port` | `80` | Élevé | Filebrowser écoute sur le port 80 ; un port différent fait échouer la sonde de démarrage et le pod n'atteint jamais l'état Ready. |
| Chemin `startup_probe` / `liveness_probe` | `/health` | Élevé | Pointer les sondes vers un chemin authentifié renvoie 401/403 et le pod ne passe jamais à l'état Ready. |
| `enable_cloudsql_volume` | `false` | Moyen | Filebrowser n'a pas de Cloud SQL ; l'activer ajoute un sidecar Auth Proxy inutile. |
| `enable_redis` | `true` | Moyen | Filebrowser n'a pas de Redis, mais la valeur par défaut `true` d'App_GKE est héritée telle quelle — définissez-la explicitement sur `false`, sous peine de câbler une dépendance inutilisée. |
| `enable_iap` | identifiants requis | Élevé | Activer l'IAP sans `iap_oauth_client_id`/`secret` expose silencieusement le service sans authentification (bloqué par une protection au moment du plan). |
| `application_version` | épingler en production | Moyen | `latest` se résout vers un élément épinglé `v2.63.23` au moment du build ; épinglez explicitement pour contrôler les mises à niveau. |

---

Pour le comportement du socle référencé tout au long de ce document — IAM et Workload Identity,
autoscaling, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez
**[App_GKE](App_GKE.md)**. La configuration de l'application spécifique à Filebrowser partagée
avec la variante Cloud Run est décrite dans
**[Filebrowser_Common](Filebrowser_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Filebrowser sur GKE Autopilot](../labs/Filebrowser_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Filebrowser Common — Configuration d'application partagée](Filebrowser_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Kopia sur GKE Autopilot](Kopia_GKE.md), [UrBackup sur GKE Autopilot](UrBackup_GKE.md) dans la solution **Backup & Disaster Recovery**.
