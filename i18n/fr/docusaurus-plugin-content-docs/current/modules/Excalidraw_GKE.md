---
title: "Excalidraw sur GKE Autopilot"
description: "Référence de configuration pour déployer Excalidraw sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Excalidraw_GKE.md @ 2ea88681 sha256:79a89593e248 -->

# Excalidraw sur GKE Autopilot {#excalidraw-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Excalidraw_GKE.png" alt="Excalidraw sur GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Excalidraw est un tableau blanc virtuel open-source (sous licence MIT) permettant de concevoir des schémas, des wireframes et des dessins collaboratifs rapides au style « fait main ». La distribution auto-hébergée est une **application monopage (SPA) statique servie par nginx** — il n'y a pas de backend, de base de données ni de comptes utilisateurs, et les dessins sont stockés dans le propre navigateur du visiteur. Ce module déploie ce frontend statique sur **GKE Autopilot** par-dessus le socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Excalidraw ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE (Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls et cycle de vie du déploiement), consultez le [guide du module socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce qu'Excalidraw coûte sur RAD et comment cela se compare {#what-excalidraw-costs-on-rad-and-how-that-compares}

**Dans un projet Google Cloud qui vous appartient, Excalidraw sur le module GKE Autopilot de RAD coûte environ 24 $ par mois, plus 4 $ par déploiement et sans licence par utilisateur.** Pour bénéficier du coût le plus bas, le [module Cloud Run](Excalidraw_CloudRun.md) exécute le même Excalidraw pour environ 17 $ par mois. Excalidraw est un tableau blanc statique open-source destiné aux schémas au style fait main, sans base de données, sans Redis et sans stockage persistant propre. Les chiffres sont valables au 8 octobre 2026 ; les sources sont répertoriées à la fin de cette section.

Si cette application s'exécute dans un projet géré par RAD pour vous, elle peut être supprimée et restaurée dans un délai de 30 jours sans frais supplémentaires au lieu de tourner en continu — un déploiement à usage occasionnel ne coûte donc que quelques dollars par mois, au lieu des 186 $ par mois nécessaires pour le maintenir actif en permanence. Voir **Faites une pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud qui vous appartient | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, par déploiement | 40 crédits (4 $ au prix de la recharge) | 36 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build à la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, aucun frais en cas de suppression ou d'échec de build (jusqu'à 10 échecs de build par jour en UTC). Les sessions de lab et les projets clients font exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **24 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Facturé au prorata horaire en crédits ; RAD publie **62 crédits par jour**, soit environ 1 860 par mois (environ 186 $ au prix de la recharge ; estimé à partir des prix publics de Google, frais de cluster inclus) |
| Propriété | Vous êtes propriétaire du projet et de sa facturation ; RAD le déploie et le met à jour | RAD est propriétaire du projet avec des garde-fous, des quotas et des alertes de budget ; vous disposez d'un accès à la console et un solde minimum acheté est maintenu en réserve |

**Pourquoi les deux colonnes diffèrent.** Le montant géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ par mois) et le socle partagé du projet. Dans votre propre projet, le niveau gratuit (free tier) de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que suppose le chiffre pour un projet personnel. Ce montant est estimé à partir des prix publics de Google, l'historique GKE géré par RAD étant encore insuffisant pour le mesurer précisément ; il n'est donc pas affiché lors de la confirmation du déploiement. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exempt de frais de module, quels qu'ils soient : une fois par compte, pour un module que vous déployez et payez vous-même (dans le cadre d'une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ lors d'un achat unique, et moins avec un abonnement mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet ; par conséquent, une deuxième application n'ajoute pas de seconde base de données.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix publics Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 0,5 vCPU / 0,5 Go, en cours d'exécution permanente | 18 $ |
| Passerelle Cloud NAT et adresse IP | 5 $ |
| Cloud Storage pour les sauvegardes | 1 $ |
| **Total** | **environ 24 $** |

Le niveau gratuit de GKE couvre les frais de gestion d'un cluster Autopilot ou zonal par compte de facturation ; le total ci-dessus suppose donc qu'il s'agit de ce cluster, sinon ajoutez environ 73 $ par mois.

### Comment cela se compare {#how-it-compares}

Nous n'avons trouvé aucune offre managée ou SaaS commerciale spécifique à Excalidraw au 8 octobre 2026. La comparaison la plus honnête consiste donc à l'exécuter vous-même :

| Option | Par mois | Qui s'en charge |
|---|---|---|
| Hetzner CPX22 (2 vCPU / 4 Go) | ~24 $ | Vous : OS, mises à jour, sauvegardes, correctifs de sécurité |
| DigitalOcean Droplet 2 vCPU / 4 Go | 24 $ | Vous : OS, mises à jour, sauvegardes, correctifs de sécurité |
| GCP Compute Engine e2-standard-2 (2 vCPU / 8 Go) | ~49 $ | Vous : OS, mises à jour, sauvegardes, correctifs de sécurité |
| **RAD, GKE Autopilot, votre propre projet** | **24 $**, plus 4 $ une seule fois | L'automatisation de RAD, dans votre projet |
| RAD, Cloud Run | environ 17 $ ; voir le [guide Cloud Run](Excalidraw_CloudRun.md) | RAD |

L'empreinte propre d'Excalidraw ici (0,5 vCPU / 0,5 Go) est plus légère que celle de cette machine de référence ; un palier plus petit et moins cher chez les mêmes fournisseurs l'exécuterait donc tout aussi confortablement.

- **RAD n'est généralement pas moins cher en valeur absolue qu'un VPS nu — la différence réside dans ce qui est géré pour vous.** Le prix d'un VPS n'inclut pas le temps passé par l'administrateur pour les sauvegardes, les correctifs de sécurité et les mises à niveau du système d'exploitation ; le Cloud SQL managé de RAD (là où cette application utilise une base de données), Secret Manager et la surveillance prennent le relais.
- **Excalidraw est un tableau blanc statique open-source destiné aux schémas au style fait main, sans base de données, sans Redis et sans stockage persistant propre.** Cela détermine quelle colonne importe le plus : pour la plupart des équipes qui utilisent ce type d'outil, un fonctionnement prévisible et sans intervention humaine vaut bien plus que d'économiser quelques dollars sur la facture mensuelle.

### Faites une pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Excalidraw s'exécute dans **un projet géré par RAD**, vous disposez d'une alternative au simple dimensionnement à la baisse : **supprimer l'entier du projet et le restaurer dans les 30 jours pour un coût quasi nul.** Cette option convient beaucoup mieux à un déploiement dont vous n'avez besoin qu'occasionnellement (préparation d'une certification, démonstration, besoin saisonnier) que de le laisser tourner en continu.

> **La restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après leur restauration ; vous ne pouvez donc pas compter sur cette méthode pour récupérer un projet supprimé. Avant de procéder à la suppression, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application, et de les avoir stockées en dehors du projet. En cas d'échec de la restauration ou de dysfonctionnement du projet restauré, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration ainsi que ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne le supprime pas immédiatement : il le conserve et le rend récupérable pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est généré pendant cette attente. Contrairement à la suppression d'un module individuel, cette opération ne détruit pas GKE Autopilot composant par composant — l'ensemble du projet et tout ce qu'il contient s'arrête simplement.
- **La restauration est une vérification et non un rebuild.** Dans un délai de 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous invite à exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu en l'ordre. Rien n'ayant été individuellement détruit, cette mise à jour (Update) retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification et non d'un rebuild, et un Update ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ainsi, un mois d'utilisation occasionnelle ne coûte que quelques dollars, au lieu des 186 $ par mois nécessaires pour le maintenir en fonctionnement.** Déployez Excalidraw, utilisez-le pour une session, puis supprimez le projet. Restaurez-le la prochaine fois que vous en avez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module une seule fois ainsi que les heures pendant lesquelles il a réellement été actif.
- **Prérequis.** Vous devez être propriétaire du projet (il ne peut pas s'agir d'un projet personnel apporté par vos soins dont RAD gère uniquement la facturation), et vous devez effectuer la restauration vous-même dans les 30 jours — passé ce délai, Google supprime définitivement le projet. La restauration est traitée comme la création d'un nouveau projet : votre solde de crédits achetés doit toujours couvrir le plancher du palier (les 100 crédits du palier bac à sable utilisés pour la plupart des études et démos conviennent). Selon Google, la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.

### Payez uniquement pendant votre utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

GKE maintient au moins un pod en cours d'exécution, de sorte qu'Excalidraw ne se réduit jamais de lui-même à zéro. L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois le délai de 30 jours écoulé, la méthode pour cesser de payer consiste à supprimer le déploiement et à le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 40 crédits (4,00 $). La suppression permet de faire des économies si Excalidraw devait autrement rester inutilisé pendant environ 6 jours ou plus dans votre propre projet (environ 0,80 $ par jour), ou environ 1 jour ou plus dans un projet géré par RAD (62 crédits par jour).
- **Notez vos paramètres.** RAD ne recrée pas pour vous un déploiement supprimé ; vous devez saisir à nouveau les paramètres lors du déploiement.

### Sessions de lab et environnements managés (Managed Environments) {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour un groupe. Chaque participant obtient Excalidraw dans son propre projet Google Cloud pour une durée de 15 minutes à 24 heures, dans le cadre d'une allocation définie par le formateur. Alternativement, le formateur construit un environnement partagé unique pour toute la classe, et tout le monde utilise la même application ainsi que ses données. Soit le formateur finance chaque place, soit chaque participant paie pour sa propre utilisation. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements managés (Managed Environments), pour les sociétés de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle les comptes directement avec le client. Si le solde du portefeuille faibli, la facturation est mise en pause et les données sont conservées, de sorte que personne ne reçoit de facture inattendue. À la fin, le partenaire remet le projet au client et les déploiements deviennent la propriété exclusive de ce dernier.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou paiement mobile.

**Sources (8 octobre 2026) :** Prix publics Google Cloud issus de l'API Cloud Billing Catalog ; tarifs propres de RAD et estimation des crédits journaliers sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour le mécanisme de pause et de restauration. Les prix sont sujets à modification ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Excalidraw s'exécute en tant que charge de travail web nginx unique et sans état. L'application ne possédant aucun backend, le déploiement ne connecte qu'un ensemble minimal de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pods nginx statiques sur le **port 80**, mise à l'échelle horizontale automatique ; facturés selon le CPU/mémoire demandés |
| Image de conteneur | Artifact Registry | Build personnalisé léger `FROM excalidraw/excalidraw`, mis en miroir dans le registre du projet |
| Base de données | _Aucune_ | Excalidraw n'a pas de backend — aucune instance Cloud SQL n'est créée |
| Stockage d'objets | _Aucune_ | Aucun bucket GCS n'est provisionné ; les dessins résident dans le navigateur |
| Cache & file d'attente | _Aucune_ | Pas de Redis, pas de file d'attente de messages |
| Secrets | _Aucune_ | Pas de clés de chiffrement, de secrets JWT ou de mots de passe de base de données — Secret Manager est inutilisé |
| Ingress | Cloud Load Balancing | LoadBalancer externe, domaine personnalisé facultatif + certificat managé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Totalement sans état (stateless) — aucune donnée n'est stockée côté serveur.** Les dessins persistent dans le stockage local de chaque navigateur et sont exportés/importés sous forme de fichiers `.excalidraw`. Le replanning des pods, les redéploiements et la mise à l'échelle ne font perdre **aucune** donnée serveur puisqu'il n'y en a pas.
- **Un réplica minimum est maintenu** (GKE ne prend pas en charge la réduction à zéro) pour que le tableau blanc reste toujours joignable. Le wrapper fixe `min_instance_count = 1`.
- **Charge de travail de type Deployment, pas StatefulSet.** Il n'y a pas de volume persistant par pod — chaque pod sert le même bundle statique, un `Deployment` standard est donc utilisé et les pods sont entièrement interchangeables.
- **Port fixe 80.** L'écouteur nginx est intégré à l'image ; `container_port` utilise 80 par défaut et ne doit pas être modifié.
- **Pas de Cloud SQL, Secret Manager, Redis, NFS ou GCS.** Les fonctionnalités de socle correspondantes sont inactives pour cette application — les activer provisionnerait de l'infrastructure inutilisée.
- **LoadBalancer externe par défaut** pour que le tableau blanc soit accessible depuis un navigateur ; une adresse IP statique réservée maintient l'adresse stable d'un redéploiement à l'autre.
- **Entrées héritées `homeserver_url` / `homeserver_name`.** Reprises du modèle Element et toujours injectées sous forme de `HOMESERVER_URL` / `HOMESERVER_NAME`, que la SPA statique ignore. Elles sont masquées dans le formulaire de déploiement.

---

## 2. Services Google Cloud & Comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region <region> --project <project>` et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Excalidraw {#a-gke-autopilot--the-excalidraw-workload}

Les pods Excalidraw sont planifiés sur Autopilot, qui facture le CPU et la mémoire réellement demandés par les pods. Le composant Horizontal Pod Autoscaling dimensionne le déploiement entre le nombre minimal (`1`) et maximal de réplicas. Chaque pod étant identique et sans état, la mise à l'échelle horizontale est sûre et ne nécessite aucune coordination.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Excalidraw pour les pods, révisions et événements. Kubernetes Engine → Services & Ingress affiche l'adresse IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100      # nginx access/error logs
  kubectl describe hpa -n "$NAMESPACE"                                # current vs target utilisation
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type de charge de travail sont gérés.

### B. Artifact Registry — l'image de conteneur {#b-artifact-registry--the-container-image}

L'image Excalidraw est un build personnalisé léger `FROM excalidraw/excalidraw` produit par Cloud Build et poussé dans l'Artifact Registry du projet (`enable_image_mirroring
= true`). App_GKE définit `imagePullPolicy=Always` pour les images personnalisées ou mises en miroir afin qu'un tag reconstruit soit toujours re-téléchargé.

- **Console :** Artifact Registry → Repositories (Dépôts).
- **CLI :**
  ```bash
  gcloud artifacts repositories list --project "$PROJECT" --location "$REGION"
  gcloud artifacts docker images list <repo-path> --include-tags
  gcloud builds list --project "$PROJECT" --region "$REGION" --limit 5
  # Confirm the digest running in the cluster matches the freshly built image:
  kubectl get pod -n "$NAMESPACE" -o jsonpath='{.items[0].status.containerStatuses[0].imageID}'
  ```

### C. Base de données, Secret Manager, Cloud Storage, Redis — non utilisés {#c-database-secret-manager-cloud-storage-redis--not-used}

Excalidraw ne provisionne **aucun** de ces éléments. Il n'y a pas d'instance Cloud SQL, pas de secret Secret Manager, pas de bucket GCS ni de Redis pour ce déploiement. Les commandes suivantes renverront des résultats vides pour l'application — c'est le comportement attendu :

```bash
gcloud sql instances list --project "$PROJECT" --filter="name~excalidraw"   # (none)
gcloud secrets list --project "$PROJECT" --filter="name~excalidraw"          # (none)
gcloud storage buckets list --project "$PROJECT" --filter="name~excalidraw"  # (none)
```

La collaboration en direct fonctionne, mais via le propre serveur de salles hébergé d'Excalidraw (`oss-collab.excalidraw.com`, chiffré de bout en bout), et non via un service de votre projet — voir les valeurs par défaut ci-dessus. Héberger vous-même la collaboration nécessiterait un build à partir des sources du frontend et un serveur `excalidraw-room` distinct, que ce module ne déploie **pas**.

### D. Réseau & ingress {#d-networking--ingress}

Par défaut, la charge de travail est exposée via une adresse IP externe Cloud Load Balancing. Un domaine personnalisé doté d'un certificat géré par Google peut être activé, et une adresse IP statique peut être réservée pour que l'adresse survive aux redéploiements. Cloud CDN convient parfaitement pour les ressources statiques.

- **Console :** Network services (Services réseau) → Load balancing (Équilibrage de charge) ; VPC network (Réseau VPC) → IP addresses (Adresses IP).
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour plus de détails sur les domaines personnalisés, Cloud CDN et les adresses IP statiques.

### E. Cloud Logging et Monitoring {#e-cloud-logging--monitoring}

La sortie standard et les erreurs standard des pods (logs nginx) sont acheminées vers Cloud Logging ; les métriques GKE vont vers Cloud Monitoring. Des tests de disponibilité (uptime checks) et des politiques d'alerte facultatifs sont disponibles ; un test de disponibilité public sur la racine est un signal de santé naturel pour le frontend statique.

- **Console :** Logging → Logs Explorer (Explorateur de logs) ; Monitoring → Dashboards (Tableaux de bord) / Alerting (Alertes).
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Excalidraw {#3-excalidraw-application-behaviour}

- **Pas de configuration au premier déploiement.** Il n'y a pas de base de données, pas de job d'initialisation ni de migrations. Un pod passe à l'état Ready dès que nginx commence à servir le bundle statique — généralement en une ou deux secondes.
- **Pas de comptes, pas de connexion, pas de persistance côté serveur.** Le frontend auto-hébergé ne comporte aucune authentification et ne stocke rien côté serveur. Les dessins de chaque utilisateur résident dans **le stockage local de leur propre navigateur** ; utilisez **Export** (`.excalidraw`, PNG ou SVG) pour enregistrer ou partager le travail.
- **Les pods sont interchangeables.** Chaque réplica sert le même bundle statique, les requêtes ne nécessitent donc aucune affinité de session et la mise à l'échelle horizontale ne requiert aucune coordination — contrairement aux modules d'applications avec état (stateful).
- **Certaines fonctionnalités optionnelles utilisent les services hébergés propres d'Excalidraw.** Le bundle amont intègre la collaboration en direct (`oss-collab.excalidraw.com` et Firebase), la fonction « Export to link » (`json.excalidraw.com`), les fonctionnalités d'IA texte-vers-schéma et schéma-vers-code (`oss-ai.excalidraw.com`) ainsi que le navigateur de bibliothèques de formes (`libraries.excalidraw.com`) vers les serveurs d'Excalidraw, et non vers des éléments de votre projet. Rien n'est contacté lors d'un simple chargement de page — uniquement lorsqu'un utilisateur invoque la fonctionnalité — et la collaboration est chiffrée de bout en bout, mais ce contenu quitte bien le projet. Les URL sont compilées dans le frontend au moment du build, ce module ne peut donc pas les rediriger ; l'auto-hébergement de la collaboration nécessiterait un build à partir des sources plus un serveur `excalidraw-room`.
- **Chemin de santé (Health path).** Les sondes de démarrage (startup) et de vivacité ciblent la racine `/`, à laquelle nginx répond immédiatement par `200`. Vérifiez depuis l'intérieur du cluster ou via l'adresse IP du LoadBalancer :
  ```bash
  kubectl port-forward -n "$NAMESPACE" deploy/<service-name> 8080:80
  curl -sI http://localhost:8080/ | head -1        # expect: HTTP/1.1 200 OK
  ```
- **Les mises à niveau de version s'effectuent par un rebuild + redéploiement.** Une modification de `excalidraw/excalidraw` (via `application_version`) reconstruit l'image à partir d'un nouveau tag et déploie de nouveaux pods ; l'application étant sans état, les mises à niveau et les retours arrière sont triviaux et non destructifs.
- **Variables d'environnement vestigiales.** `HOMESERVER_URL` / `HOMESERVER_NAME` sont injectées (héritage d'Element) mais ignorées par la SPA statique. Confirmez/inspectez les variables d'environnement avec :
  ```bash
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep HOMESERVER
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement de la même manière qu'elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Excalidraw sont répertoriés ; toutes les autres entrées sont héritées de [App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `excalidraw` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Build d'Excalidraw à exécuter. Excalidraw ne publie aucune version numérotée de son image, uniquement le tag mouvant `latest`. `latest` désigne ce build testé, figé par son condensé (digest), afin qu'un site ne change pas de lui-même. Pour passer à un autre build ou à une autre version, effectuez une sauvegarde, définissez son tag exact et appliquez. |
| `homeserver_url` / `homeserver_name` | `""` | Héritage d'Element, masqué du formulaire — ignoré par la SPA Excalidraw. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `custom` | Conservez `custom` — le build léger met en miroir l'image statique dans Artifact Registry. Avec `custom`, `container_image` est ignoré ; il est lu uniquement avec `prebuilt`. |
| `container_port` | `80` | Port d'écoute nginx ; intégré à l'image — ne pas modifier. |
| `container_resources` | `cpu_limit=500m`, `memory_limit=512Mi` | Un serveur de fichiers statiques nécessite peu de ressources ; la requête pilote la facturation Autopilot. |
| `min_instance_count` | `1` | Forcé à `1` par le wrapper — GKE ne prend pas en charge la réduction à zéro ; maintient le tableau blanc joignable. |
| `max_instance_count` | `3` | Nombre maximal de réplicas ; peut être augmenté en toute sécurité puisque les pods sont sans état. |
| `enable_image_mirroring` | `true` | Met en miroir l'image Excalidraw dans Artifact Registry. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Variables d'environnement en texte clair supplémentaires. La SPA statique n'en lit aucune à l'exécution ; les surcharges sont rarement utiles. |
| `secret_environment_variables` | `{}` | Inutilisé — Excalidraw ne nécessite aucun secret. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Expose une adresse IP externe pour que le tableau blanc soit accessible depuis un navigateur. |
| `workload_type` | `null` (résout vers `Deployment`) | Sans état — les pods sont interchangeables. Laissé à `null`, App_GKE résout cette valeur en `Deployment` car `stateful_pvc_enabled` utilise également `null`/`false` par défaut pour Excalidraw ; configurer explicitement `stateful_pvc_enabled = true` résoudrait automatiquement ceci en `StatefulSet` à la place (ce qui est inutile pour Excalidraw). |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Group 7 — StatefulSet / Groups 13–16 — NFS, Storage, Redis, Database {#group-7--statefulset--groups-1316--nfs-storage-redis-database}

Ces groupes sont **inactifs** pour Excalidraw : il n'y a pas de PVC par pod à modéliser (`stateful_pvc_enabled` doit rester `false`), pas de NFS, pas de bucket GCS, pas de Redis et pas de base de données (`database_type = NONE`). Les laisser à leurs valeurs par défaut ne provisionne aucune infrastructure inutilisée. Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 20 — Identity-Aware Proxy (IAP) {#group-20--identity-aware-proxy-iap}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Place l'authentification Google devant Excalidraw pour restreindre l'accès au tableau blanc. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Personnes autorisées à accéder lorsque IAP est activé. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

> Une personne autorisée à accéder à une application protégée par IAP passe également l'authentification Google des autres applications protégées par IAP dans le même projet :
> n'en utilisez qu'une par application par projet, ou les mêmes personnes pour toutes. Plus d'informations dans [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution. Les sorties de stockage/base de données/secrets sont présentes pour assurer la parité des interfaces avec les autres modules, mais renvoient ici des valeurs vides.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms (namespace) dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | ClusterIP interne au cluster. |
| `stage_service_cluster_ips` | Table de correspondances des ClusterIP pour les services spécifiques à chaque étape. |
| `service_external_ip` | Adresse IP du LoadBalancer externe (lorsqu'une adresse IP statique est réservée). |
| `service_url` | URL pour accéder à Excalidraw. |
| `storage_buckets` | Buckets Cloud Storage créés — vides pour Excalidraw. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut de surveillance et canaux. |
| `initialization_jobs` | Noms des jobs d'installation — vides pour Excalidraw. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `cicd_configuration` | Statut et détails de la CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub pour la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journaux d'audit et statut CMEK. |

---

## 6. Pièges de configuration & valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation in-plan héritée.** Ce module transmet sa configuration au moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et leurs combinaisons* au moment du plan — un port hors limites, un StatefulSet sans PVC, IAP sans identités autorisées, ou des valeurs de quota mémoire sans suffixe d'unité binaire. Une configuration non valide provoque l'échec du **plan** avec une erreur claire et explicite avant même qu'aucune ressource ne soit créée.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `container_port` | `80` | Élevé | Le serveur nginx de l'image n'écoute que sur le port 80 ; un port discordant signifie que la sonde de démarrage (startup probe) ne réussit jamais et que le pod n'atteint jamais l'état Ready. |
| `container_image_source` | `custom` | Élevé | Passer à `prebuilt` sans image mise en miroir déclenche `build_and_push_application_image` sans Dockerfile / pointe vers un chemin non construit. |
| `min_instance_count` | N/A — codé en dur à `1` | Faible | `excalidraw.tf` surcharge toujours la configuration à `min_instance_count = 1` quelle que soit la valeur de cette variable (il n'y a pas de garde-fou au plan rejetant `0` — App_GKE lui-même autorise `0` pour les applications capables de se réduire à zéro). Définir cette variable sur `0` n'a aucun effet et ne réduira pas les coûts ; un pod résiduel maintient le tableau blanc joignable à tout moment. |
| `service_type` | `LoadBalancer` | Moyen | `ClusterIP` rend Excalidraw inaccessible depuis l'extérieur du cluster. |
| `application_version` | `latest` (le build testé) ou un tag exact | Moyen | Build d'Excalidraw à exécuter. Excalidraw ne publie aucune version numérotée de son image, uniquement le tag mouvant `latest`. `latest` désigne ce build testé, figé par son condensé, afin qu'un site ne change pas de lui-même. Pour passer à un autre build ou à une autre version, effectuez une sauvegarde, définissez son tag exact et appliquez. |
| `stateful_pvc_enabled` / `enable_redis` / entrées de base de données | laisser par défaut (désactivé) | Faible | Les activer provisionne des PVC, Redis ou Cloud SQL qu'Excalidraw n'utilise jamais — coût gaspillé, aucun avantage. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Moyen | Les entiers bruts sont traités comme des octets et bloquent toute planification de pods dans l'espace de noms (uniquement pertinent si vous activez les quotas de ressources). |
| `homeserver_url` / `homeserver_name` | laisser vide | Faible | Entrées Element vestigiales ; les configurer n'a aucun effet sur la SPA Excalidraw. |

---

Pour le comportement du socle référencé tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique, ingress et certificats, CI/CD, Cloud CDN, Cloud Armor, IAP, Binary Authorization, VPC-SC et mise en miroir des images — consultez **[App_GKE](App_GKE.md)**. La configuration d'application spécifique à Excalidraw partagée avec la variante Cloud Run est décrite dans **[Excalidraw_Common](Excalidraw_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Excalidraw sur GKE Autopilot](../labs/Excalidraw_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque phase.
- [Excalidraw sur Google Cloud Run](Excalidraw_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Excalidraw Common — Configuration d'application partagée](Excalidraw_Common.md) — la configuration partagée par les deux cibles de déploiement.
