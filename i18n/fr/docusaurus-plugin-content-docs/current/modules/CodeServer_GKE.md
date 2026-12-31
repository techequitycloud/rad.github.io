---
title: "code-server sur GKE Autopilot"
description: "Documentation de référence pour le déploiement de code-server sur GKE Autopilot avec le module RAD — variables, architecture, mise en réseau et opérations."
---

<!-- translated-from: docs/modules/CodeServer_GKE.md @ 2ea88681 sha256:8d36653019f5 -->

# code-server sur GKE Autopilot {#code-server-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/CodeServer_GKE.png" alt="code-server sur GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

code-server est la version open source (MIT) de Visual Studio Code par Coder, qui s'exécute sur un serveur distant et s'utilise entièrement via le navigateur. C'est un IDE complet doté de la place de marché d'extensions VS Code, d'un terminal intégré et de serveurs de langage, adossé à un espace de travail persistant. Ce module déploie code-server sur **GKE Autopilot** au-dessus du module socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par code-server, ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, Ingress, mise à l'échelle automatique, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte CodeServer sur RAD et comment cela se compare {#what-codeserver-costs-on-rad-and-how-that-compares}

**CodeServer sur le module GKE Autopilot de RAD coûte environ 42,08 $ par mois dans un projet Google Cloud dont vous êtes propriétaire, plus des frais de module uniques de 75 crédits (7,50 $).** CodeServer est la version open source de VS Code par Coder qui s'exécute dans le navigateur avec un espace de travail cloud persistant. Pour un coût minimal, le [guide Cloud Run](CodeServer_CloudRun.md) exécute le même CodeServer pour environ 32,57 $ par mois. Ne choisissez GKE ici que si CodeServer doit rester opérationnel en continu, s'étendre sur plusieurs pods ou s'exécuter aux côtés d'autres charges de travail Kubernetes.

Si CodeServer n'est nécessaire que de manière ponctuelle (démo, essai, charge de travail saisonnière ou d'étude), un projet géré par RAD peut être supprimé puis restauré dans un délai de 30 jours sans frais supplémentaires, ce qui ramène ces 42,08 $ à quelques dollars par mois. Consultez la section **Faites une pause gratuite**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, par déploiement | 75 crédits (7,50 $ au prix de recharge) | 67,5 crédits (10 % de réduction) |
| Builds | Inclus dans le prix : aucuns frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, rien pour la suppression ou un build échoué (jusqu'à 10 builds échoués par jour en UTC). Les sessions de lab et les projets clients font exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, soit environ **42,08 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Comptabilisé en crédits à l'heure ; RAD affiche **75 crédits par jour**, soit environ 2 250 par mois (environ 225 $ au prix de recharge ; estimé d'après les prix publics de Google et incluant les frais de cluster) |
| Qui possède quoi | Vous êtes propriétaire du projet et de sa facturation ; RAD le déploie et le met à jour | RAD est propriétaire du projet, avec des garde-fous, des quotas et des alertes de budget ; vous disposez d'un accès à la console et un solde minimum acheté est maintenu en réserve |

**Pourquoi les deux colonnes diffèrent.** Le montant géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ par mois) et le socle partagé du projet. Dans votre propre projet, l'offre gratuite de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que suppose le chiffre du projet propre. Ce montant est estimé à partir des prix publics de Google, car l'historique GKE géré par RAD est encore insuffisant pour le mesurer, de sorte que la confirmation du déploiement ne l'affiche pas. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quels qu'ils soient : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, moins avec un abonnement. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une seconde application n'ajoute pas une deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix publics Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 1 vCPU / 1 Go | 36,08 $ |
| Cloud NAT et réseau | 5 $ |
| Cloud Storage (add-ons, sauvegardes) | 1 $ |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre seul cluster, sinon ~73 $ |
| **Total** | **environ 42,08 $** |

### Comment cela se compare {#how-it-compares}

- **GitHub Codespaces**, l'équivalent géré le plus proche, est gratuit pour les particuliers jusqu'à 120 cœurs-heures (60 heures sur une machine à 2 cœurs) et 15 Go-mois de stockage, puis 0,18 $/heure pour une machine à 2 cœurs (ce montant double avec le nombre de cœurs) plus 0,07 $/Go-mois pour le stockage.
- Si vous l'exécutez vous-même, un petit VPS exécutant code-server coûte moins cher en espèces : une instance Hetzner CPX22 ou DigitalOcean à 2 vCPU / 4 Go coûte environ 24 $ par mois, ou une instance GCP `e2-standard-2` environ 49 $ par mois — sans compter votre propre temps pour les sauvegardes, les correctifs de sécurité et les mises à niveau, que Cloud SQL, Secret Manager et la surveillance gérés par RAD prennent en charge pour vous.
- RAD ne prétend jamais être moins cher que l'infrastructure nue en termes financiers — ce n'est généralement pas le cas. La différence réside dans ce que RAD gère pour vous : les correctifs, les sauvegardes, les secrets et la surveillance, ainsi que la possibilité de mettre CodeServer en pause gratuitement au lieu de payer pour de la capacité inactive (voir ci-dessous).

### Faites une pause gratuite : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si CodeServer s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une seconde option qui va bien au-delà de la mise à l'échelle à zéro : **supprimer l'entiereté du projet et le restaurer dans les 30 jours pour presque rien.** Cette option convient bien mieux à un CodeServer dont vous n'avez besoin que de temps en temps qu'un fonctionnement continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; par conséquent, on ne peut pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si la restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne supprime pas le projet immédiatement : il le conserve, récupérable, pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est prélevé pendant cette attente. Contrairement à la suppression d'un module unique, cela ne détruit pas les ressources GKE Autopilot une par une : l'ensemble du projet, et tout ce qu'il contient, s'arrête simplement.
- **La restauration est une vérification, pas un rebuild.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattachche son compte de facturation, puis vous invite à exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Rien n'ayant été individuellement détruit, cette mise à jour (Update) retrouve les mêmes ressources déjà en place : il s'agit d'une vérification et non d'un rebuild (reconstruction), et une mise à jour ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Un mois d'utilisation occasionnelle peut donc coûter quelques dollars, et non les 225 $ par mois d'un fonctionnement continu.** Déployez CodeServer, utilisez-le, supprimez le projet. Restaurez-le la prochaine fois que vous en avez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module une seule fois et les heures où il a réellement été actif.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet personnel où RAD gère uniquement la facturation), et vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement. La restauration est admise de la même manière que la création d'un nouveau projet : votre solde de crédits achetés doit toujours atteindre le seuil plancher du palier (100 crédits pour le palier bac à sable utilisé par la plupart des études et démos). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.
- **Un réel manque : le bucket de sauvegarde ne survit pas.** Les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé CodeServer et souhaitez conserver ce travail, copiez une sauvegarde en dehors (vers Google Drive, ou un bucket externe au projet) avant de procéder à la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

GKE Autopilot maintient au moins un pod en cours d'exécution, de sorte qu'il ne descend jamais à zéro de lui-même. L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois la période de 30 jours écoulée, la solution pour cesser de payer est de supprimer le déploiement et de le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 75 crédits (7,50 $) dans votre propre projet. La suppression ne fait réaliser des économies qu'à partir du moment où CodeServer serait autrement resté inutilisé pendant environ 6 jours ou plus dans votre propre projet (1,40 $ par jour), ou environ 1 jour ou plus dans un projet géré par RAD (75 crédits par jour).
- **Conservez vos données au préalable.** Les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du déploiement et sont supprimées avec lui. Veillez donc à copier la dernière sauvegarde avant la suppression si vous souhaitez la conserver.
- **Notez vos paramètres.** RAD ne recrée pas un déploiement supprimé à votre place ; vous saisissez à nouveau les paramètres lors du déploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans le cadre d'un quota fixé par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application ainsi que ses données. Soit le formateur finance chaque place, soit chaque participant paie pour son propre compte. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille isolé qu'il finance, et règle directement avec le client. Si le solde du portefeuille faibli, la facturation est mise en pause et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte, virement bancaire ou paiement mobile.

**Sources (8 octobre 2026) :** Prix publics Google Cloud provenant de l'API Cloud Billing Catalog ; frais propres de RAD et estimations des crédits journaliers provenant de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de récupération de 30 jours et ce qu'elle indique concernant les objets Cloud Storage sans suppression logique (soft delete) ; [GitHub Codespaces](https://docs.github.com/en/billing/managing-billing-for-your-products/managing-billing-for-github-codespaces/about-billing-for-github-codespaces). Les prix sont susceptibles d'échanger ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

code-server s'exécute sous la forme d'une unique charge de travail web autonome à l'écoute sur le port **8080**.
Contrairement aux applications s'appuyant sur une base de données, il associe un ensemble délibérément minimal de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Pod unique sur le port **8080** ; 1 vCPU / 1 Go par défaut |
| Espace de travail persistant | Persistent Disk (PVC bloc) **ou** Cloud Storage (GCS FUSE) | Monté sur `/home/coder` ; PVC bloc par défaut (`stateful_pvc_enabled = true`) |
| Base de données | _Aucune_ | `database_type = NONE` — code-server n'a pas de base de données SQL |
| Cache & file d'attente | _Aucun_ | Redis est explicitement désactivé (`enable_redis = false`) |
| Secrets | Secret Manager | Éditeur `PASSWORD` généré automatiquement (quand `enable_password = true`), transmis via SecretSync |
| Ingress | Cloud Load Balancing | Public par défaut via une passerelle (Gateway) avec HTTPS sur `<reserved-ip>.nip.io` ; domaine propre optionnel |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Pas de base de données et pas de Redis.** code-server est un conteneur unique ; tout l'état réside dans le volume de l'espace de travail. `database_type` est fixé à `NONE` et Redis est désactivé.
- **Public par défaut.** `enable_custom_domain = true` crée une passerelle publique avec HTTPS. Sans `application_domains`, il utilise l'adresse `<reserved-ip>.nip.io`. Pour maintenir le site en interne, définissez `enable_custom_domain = false` et `service_type = "ClusterIP"` ; `ClusterIP` seul ne suffit pas. Conservez `enable_password = true` sur un site public : l'éditeur inclut un terminal.
- **Deux modes de stockage pour l'espace de travail.** Par défaut (`stateful_pvc_enabled = true`), l'espace de travail est un **PVC bloc StatefulSet** sur `/home/coder`, et le wrapper désactive le volume GCS pour éviter un double montage. Conservez cette option : l'installation d'une extension échoue sur GCS FUSE, car code-server renomme un répertoire sur place et gcsfuse ne peut pas renommer les répertoires.
- **Un mot de passe d'éditeur aléatoire `PASSWORD` est généré automatiquement** et stocké dans Secret Manager, puis transmis dans le pod via SecretSync en tant que variable d'environnement `PASSWORD`. `PASSWORD` est un nom secret SecretSync valide (`targetKey`, sans `__`/séparateurs consécutifs).
- **Un réplica unique par conception.** `min_instance_count = max_instance_count = 1`. code-server conserve l'état de l'éditeur par session en mémoire et possède un seul volume d'espace de travail.
- **`fsGroup = 3000`** est défini sur le contexte de sécurité du StatefulSet afin que le PVC bloc soit inscriptible par le groupe pour le processus code-server (qui s'exécute en tant qu'UID 1000 / GID 2000).
- **L'image est un wrapper léger au-dessus de `codercom/code-server`**, construit et mis en miroir dans Artifact Registry via Cloud Build ; `latest` épingle (pins) vers `4.151.0` au moment du build.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region <region> --project <project>` et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail code-server {#a-gke-autopilot--the-code-server-workload}

code-server s'exécute sous la forme d'un pod unique sur Autopilot (un StatefulSet par défaut, car `stateful_pvc_enabled = true` ; un Deployment lorsque le PVC est désactivé). Autopilot facture le processeur et la mémoire que le pod demande effectivement.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail code-server pour afficher le pod, les révisions et les événements. Kubernetes Engine → Services & Ingress affiche le ClusterIP / IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl get statefulset,pvc -n "$NAMESPACE"          # when stateful_pvc_enabled = true
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type de charge de travail (Deployment ou StatefulSet) sont gérés.

### B. Workspace storage — GCS FUSE or Persistent Disk {#b-workspace-storage--gcs-fuse-or-persistent-disk}

La ressource avec état unique, montée sur `/home/coder` :

- **PVC bloc (par défaut, `stateful_pvc_enabled = true`).** Un PVC **Persistent Disk** par pod (`standard-rwo` par défaut, `20Gi`) est monté sur `/home/coder`, et le volume GCS est désactivé pour éviter un double montage.
- **GCS FUSE (`stateful_pvc_enabled = false`).** Un bucket **Cloud Storage** dédié est monté à la place via le pilote CSI sur `/home/coder`. Les installations d'extensions y échouent.

```bash
# GCS FUSE workspace bucket:
gcloud storage buckets list --project "$PROJECT" --filter="name~codeserver"
# Block PVC (when enabled):
kubectl get pvc -n "$NAMESPACE"
kubectl describe pvc -n "$NAMESPACE" <pvc-name>
```

Consultez [App_GKE](App_GKE.md) pour les options CMEK, GCS FUSE et les détails des PVC StatefulSet.

### C. Secret Manager — the editor password {#c-secret-manager--the-editor-password}

Lorsque `enable_password = true` (par défaut), un `PASSWORD` aléatoire de 24 caractères est généré et stocké dans Secret Manager, puis synchronisé dans le pod en tant que variable d'environnement `PASSWORD` via SecretSync pour protéger la page de connexion. Il n'y a pas de mot de passe de base de données (pas de base de données).

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~codeserver AND name~password"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  # Confirm the env var reached the pod:
  kubectl exec -n "$NAMESPACE" statefulset/<service-name> -- env | grep -c PASSWORD
  ```

L'ID du secret apparaît dans la sortie `codeserver_password_secret_id`. Consultez [App_GKE](App_GKE.md) pour l'intégration et la rotation de Secret Store CSI.

### D. Réseau et ingress {#d-networking--ingress}

Par défaut, une passerelle publique avec HTTPS sur `<reserved-ip>.nip.io` mène au site (`enable_custom_domain = true`) ; le Service sous-jacent est `ClusterIP`. Définissez `application_domains` pour votre propre domaine. Pour maintenir le site en interne, définissez `enable_custom_domain = false` et `service_type = "ClusterIP"`. Conservez `enable_password = true` sur un site public : l'éditeur inclut un terminal.

- **Console :** Network services (Services réseau) → Load balancing (Équilibrage de charge) ; VPC network (Réseau VPC) → IP addresses (Adresses IP).
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails des adresses IP statiques.

### E. Cloud Logging et Monitoring {#e-cloud-logging--monitoring}

La sortie standard et les erreurs (stdout/stderr) du pod sont acheminées vers Cloud Logging ; les métriques GKE vont vers Cloud Monitoring. Des tests de disponibilité (uptime checks) et des règles d'alerte facultatifs sont disponibles (un test de disponibilité nécessite un point de terminaison externe accessible).

- **Console :** Logging → Logs Explorer (Explorateur de journaux) ; Monitoring → Dashboards (Tableaux de bord) / Alerting (Alertes).
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application code-server {#3-code-server-application-behaviour}

- **Pas de configuration de base de données au premier déploiement.** code-server n'a pas de base de données SQL et aucun job d'initialisation. Le pod démarre dès que le conteneur se lie à `0.0.0.0:8080` (défini via `BIND_ADDR`).
- **Pas de migrations.** La mise à niveau de `application_version` redémarre un nouveau pod sur l'image la plus récente ; il n'y a pas de schéma à migrer.
- **L'espace de travail est le seul état durable.** Tout ce qui se trouve sous `/home/coder` — dossiers ouverts, `settings.json`, raccourcis clavier et extensions installées — persiste sur le bucket GCS FUSE ou le PVC bloc. Sa suppression efface l'espace de travail.
- **La connexion est protégée par le secret `PASSWORD`.** Avec `enable_password = true`, l'éditeur demande le mot de passe transmis par SecretSync (§2C). Lorsqu'il est désactivé, quiconque accède au Service obtient un IDE non authentifié — ne l'exécutez de cette façon qu'avec `service_type = "ClusterIP"` et `enable_custom_domain = false`.
- **Chemin de santé.** Les sondes de démarrage / vivacité de la variante GKE utilisent par défaut `/health` ; lorsqu'un mot de passe est activé, remplacez le chemin par l'URL non authentifiée `/healthz` (qui renvoie `200` sans authentification), car `/health` renvoie `401` et ferait échouer la sonde. Inspectez le pod en cours d'exécution :
  ```bash
  kubectl exec -n "$NAMESPACE" statefulset/<service-name> -- env | grep BIND_ADDR
  ```
- **Mise à l'échelle à réplica unique.** Conservez `min = max = 1`. Les sessions de l'éditeur sont en mémoire et le volume de l'espace de travail n'a qu'un seul auteur (écrivain). Avec un PVC bloc, `stateful_pod_management_policy` utilise par défaut `OrderedReady` pour des redémarrages sécurisés.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour code-server sont répertoriés ; toutes les autres entrées sont héritées de [App_GKE](App_GKE.md) avec son comportement et ses valeurs par défaut standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | Adresses e-mail disposant d'un accès au projet et recevant les alertes de surveillance. |
| `resource_labels` | `{}` | Libellés (labels) appliqués à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `codeserver` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Tag de l'image code-server ; `latest` épingle vers `4.151.0` au moment du build. Éinglez une version (release) en production. |
| `enable_password` | `true` | Génère un `PASSWORD` d'éditeur aléatoire et l'exige à la connexion. **Conservez cette option activée pour tout déploiement exposé à l'extérieur.** |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `1000m` | vCPU par pod ; augmentez cette valeur pour les serveurs de langage lourds. |
| `memory_limit` | `1Gi` | Mémoire par pod ; dimensionnez en fonction des espaces de travail et des extensions que vous exécutez. |
| `min_instance_count` | `1` | Conserver à 1 — éditeur monoposte. GKE ne descend pas à zéro. |
| `max_instance_count` | `1` | Conserver à 1 — un volume d'espace de travail, session en mémoire. |
| `enable_cloudsql_volume` | `false` | code-server n'a pas de Cloud SQL — conserver à false. |
| `enable_image_mirroring` | `true` | Met en miroir l'image code-server dans Artifact Registry. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Le site est public via la passerelle (`enable_custom_domain = true`). Pour un site interne, définissez `ClusterIP` et `enable_custom_domain = false`. |
| `workload_type` | `null` | Se résout automatiquement en `StatefulSet` lorsque `stateful_pvc_enabled = true` ; sinon `Deployment`. |
| `session_affinity` | `None` | Le routage persistant (sticky) n'est pas nécessaire pour un éditeur à réplica unique. |
| `namespace_name` | `""` | Généré automatiquement à partir de `application_name` + `tenant_id` lorsqu'il est vide. |
| `termination_grace_period_seconds` | `60` | Permet à code-server de vider (flush) les écritures en cours avant un SIGKILL. |

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | Définissez `true` pour monter un PVC bloc sur `/home/coder` (recommandé pour les grands espaces de travail) ; sélectionne automatiquement StatefulSet et désactive le volume GCS. |
| `stateful_pvc_size` | `20Gi` | Taille du PVC par pod ; doit contenir tous les fichiers de l'espace de travail plus la surcharge. |
| `stateful_pvc_mount_path` | `/home/coder` | Chemin de montage de l'espace de travail. |
| `stateful_pvc_storage_class` | `standard-rwo` | PD équilibré par défaut ; utilisez `premium-rwo` pour des IOPS plus élevées. |
| `stateful_pod_management_policy` | `null` | `OrderedReady` recommandé pour des redémarrages sécurisés. |
| `stateful_fs_group` | `3000` | `fsGroup` au niveau du pod pour que le PVC soit inscriptible par le groupe (code-server s'exécute en UID 1000 / GID 2000). |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/health` délai 15s | Sonde de démarrage (startup). Remplacez `path` par `/healthz` lorsqu'un mot de passe est activé. |
| `liveness_probe` | HTTP `/health` délai 30s | Sonde de vivacité (liveness). Remplacez `path` par `/healthz` lorsqu'un mot de passe est activé. |
| `uptime_check_config` | `{ enabled = false, path = "/health" }` | Test de disponibilité (uptime) Cloud Monitoring ; désactivé par défaut (nécessite un point de terminaison externe). |
| `alert_policies` | `[]` | Règles d'alerte sur les métriques. |

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | NFS est désactivé par défaut ; l'espace de travail utilise GCS FUSE ou un PVC bloc, pas NFS. |
| `nfs_mount_path` | `/mnt/nfs` | Chemin de montage si NFS est activé. |

### Groupe 15 — Cache et file d'attente Redis {#group-15--redis-cache--queue}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | _(forcé à `false`)_ | Non applicable à code-server ; le wrapper remplace la valeur par défaut d'App_GKE qui est `true`. |
| `redis_auth` | `""` | Non applicable ; transmis au socle pour des raisons de compatibilité. |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `db_name` | `codeserverdb` | Non référencé — code-server n'a pas de base de données SQL ; transmis pour des raisons de compatibilité. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `codeserveruser` | Non référencé — transmis pour des raisons de compatibilité. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |

### Groupe 19 — Domaine personnalisé, adresse IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionne l'Ingress Gateway API + un certificat géré pour les noms d'hôtes personnalisés. |
| `application_domains` | `[]` | Noms d'hôtes à desservir (par ex. `codeserver.example.com`). |
| `reserve_static_ip` | `true` | Adresse IP externe stable lors des redéploiements. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du Service Kubernetes. |
| `namespace` | Espace de noms (namespace) dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | ClusterIP interne au cluster. |
| `stage_service_cluster_ips` | Table de correspondances des ClusterIP pour les services spécifiques aux environnements (stage). |
| `service_external_ip` | IP LoadBalancer externe (lorsqu'une adresse IP statique est réservée). |
| `service_url` | URL pour accéder à code-server. |
| `codeserver_password_secret_id` | ID du secret Secret Manager contenant le mot de passe de l'éditeur (vide lorsque `enable_password = false`). |
| `storage_buckets` | Buckets Cloud Storage créés (le bucket de l'espace de travail). |
| `statefulset_name` | Nom du StatefulSet (lorsqu'un PVC bloc est activé). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | État de la surveillance et canaux. |
| `initialization_jobs` | Noms des éventuels jobs d'init fournis par l'utilisateur (aucun par défaut). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `cicd_configuration` | État et détails de la CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails CI/CD GitHub. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État de VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journaux d'audit et état de CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré de l'éditeur (il n'y a pas de nom d'utilisateur). Vide lorsque enable_password est à false. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation inhérente au moment du plan.** Ce module transmet sa configuration au moteur du socle [App_GKE](App_GKE.md), qui valide les valeurs *et leurs combinaisons* au moment du plan — `workload_type = "Deployment"` aux côtés de `stateful_pvc_enabled = true`, IAP sans identités autorisées, une valeur `quota_memory_*` sous forme d'entier brut, une valeur `timeout_seconds` hors limites. Une configuration non valide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou à l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `enable_password` | `true` (maintenir activé pour une exposition externe) | Critique | La désactivation avec `service_type = LoadBalancer` (ou un domaine personnalisé) expose un IDE entièrement non authentifié — incluant un terminal — sur Internet. |
| Volume de l'espace de travail (bucket / PVC) | Ne jamais supprimer | Critique | Le bucket GCS ou le PVC `/home/coder` constitue le seul état persistant ; sa suppression efface tous les paramètres, extensions et fichiers. |
| Chemin `startup_probe` / `liveness_probe` | `/healthz` lorsqu'un mot de passe est défini | Élevé | La valeur par défaut GKE `/health` renvoie `401` sous une protection par mot de passe ; le pod ne devient jamais Ready et boucle en redémarrage. |
| `stateful_pvc_enabled` + `workload_type` | Ne pas définir `Deployment` avec le PVC activé | Élevé | La combinaison est rejetée au moment du plan ; le PVC nécessite un StatefulSet. |
| `max_instance_count` | `1` | Élevé | Une mise à l'échelle supérieure à 1 fragmente les sessions de l'éditeur entre les pods et risque des écritures concurrentes sur un unique volume d'espace de travail. |
| `stateful_fs_group` | `3000` (non nul) | Élevé | Définir `0` laisse `fsGroup` non défini ; le PVC bloc risque d'appartenir à root et code-server (UID 1000) ne pourra pas écrire sur `/home/coder`. |
| `enable_custom_domain` / `service_type` | Valeurs par défaut avec un mot de passe, ou `false` / `ClusterIP` pour un site interne | Élevé | Un site public sans mot de passe publie un IDE ouvert. `ClusterIP` seul ne ferme pas la passerelle. |
| `enable_cloudsql_volume` | `false` | Faible | code-server n'a pas de base de données ; l'activer ajoute un sidecar Auth Proxy inutilisé. |
| `memory_limit` | `1Gi`+ | Moyen | Les serveurs de langage / extensions lourds peuvent saturer la mémoire (OOM) en dessous de 1 Go. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Les entiers bruts sont des octets et bloquent toute planification de pod dans l'espace de noms. |

---

Pour le comportement du socle référencé tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique, Ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_GKE](App_GKE.md)**. La configuration de l'application spécifique à code-server partagée avec la variante Cloud Run est décrite dans **[CodeServer_Common](CodeServer_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : code-server sur GKE Autopilot](../labs/CodeServer_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [code-server sur Google Cloud Run](CodeServer_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [CodeServer Common — Configuration d'application partagée](CodeServer_Common.md) — la configuration partagée par les deux cibles de déploiement.
