---
title: "Excalidraw sur Google Cloud Run"
description: "Référence de configuration pour déployer Excalidraw sur Google Cloud Run avec le module RAD — variables, architecture, mise en réseau et opérations."
---

<!-- translated-from: docs/modules/Excalidraw_CloudRun.md @ 2ea88681 sha256:d59043510144 -->

# Excalidraw sur Google Cloud Run {#excalidraw-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Excalidraw_CloudRun.png" alt="Excalidraw sur Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Excalidraw est un tableau blanc virtuel open-source (MIT) permettant de concevoir des schémas, des maquettes et des dessins collaboratifs rapides au style « fait main ». La distribution auto-hébergée est une **application monopage (SPA) statique servie par nginx** — il n'y a pas de backend, de base de données ni de comptes utilisateurs, et les dessins sont stockés dans le propre navigateur du visiteur. Ce module déploie ce frontend statique sur **Cloud Run v2** au-dessus du socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud qu'Excalidraw utilise et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité de service, trafic entrant (ingress) et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls et cycle de vie du déploiement —, reportez-vous au [guide du module socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce qu'Excalidraw coûte sur RAD et comment cela se compare {#what-excalidraw-costs-on-rad-and-how-that-compares}

**Dans un projet Google Cloud dont vous êtes propriétaire, Excalidraw sur le module Cloud Run de RAD coûte environ 17 $ par mois, plus 4 $ une seule fois par déploiement, sans licence par utilisateur.** GKE Autopilot est l'alternative pour les charges de travail qui doivent rester disponibles en continu ou s'exécuter aux côtés d'autres applications Kubernetes ; consultez le [guide GKE](Excalidraw_GKE.md), environ 24 $ par mois. Excalidraw est un tableau blanc statique open-source pour des schémas au style fait main, sans base de données, Redis ou stockage persistant propre. Les chiffres sont valables au 8 octobre 2026 ; les sources sont répertoriées à la fin de cette section.

Si cette application s'exécute dans un projet géré par RAD, elle peut être supprimée et restaurée dans un délai de 30 jours sans frais supplémentaires au lieu de tourner en permanence — un déploiement à usage occasionnel ne coûte donc que quelques dollars par mois, au lieu des 48 $ par mois nécessaires pour le maintenir actif. Voir **Mettre en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD |
|---|---|---|
| Frais de module, une fois par déploiement | 40 crédits (4 $ au tarif de la recharge) | 36 crédits (10 % de réduction) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois civils UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou un build en échec, jusqu'à 10 builds en échec par jour (UTC). Les sessions de lab et les projets clients constituent l'exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **17 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Comptabilisé à l'heure en crédits ; RAD publie **16 crédits par jour**, soit environ 480 par mois (environ 48 $ au tarif de la recharge) |
| Qui possède quoi | Vous êtes propriétaire du projet et de sa facturation ; RAD le déploie et le met à jour | RAD est propriétaire du projet avec des garde-fous, des quotas et des alertes de budget ; vous disposez d'un accès à la console, et un solde minimum de crédits achetés est maintenu en réserve |

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quels qu'ils soient : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première qui réussit ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins dans le cadre d'un abonnement mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une seconde application n'ajoute pas de seconde base de données.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, tarifs publics Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Cloud Run, 1 vCPU / 0,5 Go, mise à l'échelle à zéro | 11 $ |
| Passerelle Cloud NAT et adresse IP | 5 $ |
| Cloud Storage pour les sauvegardes | 1 $ |
| **Total** | **environ 17 $** |


### Comment cela se compare {#how-it-compares}

Nous n'avons pas trouvé d'offre managée / SaaS commerciale spécifiquement dédiée à Excalidraw au 8 octobre 2026, la comparaison honnête consiste donc à l'exécuter vous-même :

| Option | Par mois | Qui s'en charge |
|---|---|---|
| Hetzner CPX22 (2 vCPU / 4 Go) | ~24 $ | Vous : OS, mises à jour, sauvegardes, correctifs de sécurité |
| Droplet DigitalOcean 2 vCPU / 4 Go | 24 $ | Vous : OS, mises à jour, sauvegardes, correctifs de sécurité |
| GCP Compute Engine e2-standard-2 (2 vCPU / 8 Go) | ~49 $ | Vous : OS, mises à jour, sauvegardes, correctifs de sécurité |
| **RAD, Cloud Run, votre propre projet** | **17 $**, plus 4 $ une seule fois | L'automatisation de RAD, dans votre projet |
| RAD, GKE Autopilot | environ 24 $ ; consultez le [guide GKE Autopilot](Excalidraw_GKE.md) | RAD |

L'empreinte propre d'Excalidraw ici (1 vCPU / 0,5 Go) est plus légère que cette machine de référence, une formule plus petite et moins chère chez les mêmes fournisseurs l'exécuterait donc aussi confortablement.

- **RAD n'est généralement pas moins cher en espèces qu'un VPS nu — la différence réside dans ce qui est géré pour vous.** Le prix d'un VPS n'inclut pas le temps passé par l'administrateur pour les sauvegardes, les correctifs de sécurité et les mises à niveau du système d'exploitation ; le Cloud SQL managé de RAD (que cette application utilise pour une base de données), Secret Manager et la surveillance prennent le relais.
- **Excalidraw est un tableau blanc statique open-source pour des schémas au style fait main, sans base de données, Redis ou stockage persistant propre.** Cela détermine quelle colonne importe : un fonctionnement prévisible et sans intervention humaine a plus de valeur pour la plupart des équipes utilisant ce type d'outil que d'économiser quelques dollars sur la facture mensuelle.

### Mettre en pause gratuitement : supprimer un projet géré par RAD, le restaurer lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Excalidraw s'exécute dans **un projet géré par RAD**, vous disposez d'une option allant au-delà de la réduction d'échelle : **supprimer le projet entier et le restaurer dans un délai de 30 jours pour un coût quasi nul.** Cette approche convient nettement mieux à un déploiement dont vous n'avez besoin qu'occasionnellement — préparation d'une certification, démonstration, besoin saisonnier — que de le faire tourner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; il ne faut donc pas compter sur cette dernière comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne le supprime pas immédiatement : il le conserve, récupérable, pendant 30 jours, et comme la facturation est déjà dissociée, aucun frais n'est généré pendant cette attente. Contrairement à la suppression d'un module individuel, cela ne démonte pas Cloud Run un par un — le projet entier et tout ce qu'il contient s'arrêtent simplement.
- **La restauration est une vérification, pas un rebuild.** Dans un délai de 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous demande d'exécuter un **Update** (Mise à jour) sur chaque déploiement pour confirmer que tout est revenu. Étant donné que rien n'a été détruit individuellement, cette mise à jour constate que les mêmes ressources sont déjà présentes — il s'agit d'une vérification et non d'un rebuild, et une mise à jour ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Un mois d'utilisation occasionnelle peut donc coûter quelques dollars, et non les 48 $ par mois nécessaires pour le maintenir actif.** Déployez Excalidraw, utilisez-le pour une session, supprimez le projet. Restaurez-le la prochaine fois que vous en aurez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous payez uniquement les frais de module une seule fois ainsi que les heures pendant lesquelles il a réellement été actif.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet personnel où RAD gère uniquement la facturation), et vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement. La restauration est soumise aux mêmes conditions que la création d'un nouveau projet : votre solde de crédits achetés doit toujours couvrir le plan minimal (100 crédits pour la formule sandbox utilisée par la plupart des sessions d'étude ou de démo conviennent). Google indique que la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.

### Ne payer que pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Cloud Run passe déjà à l'échelle à zéro entre les requêtes, de sorte que la majeure partie de son coût de calcul propre s'arrête d'elle-même lorsque personne ne l'utilise. L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois le délai de 30 jours écoulé, la méthode pour cesser de payer consiste à supprimer le déploiement et à le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 40 crédits (4,00 $). La suppression permet de faire des économies si Excalidraw devait autrement rester inutilisé pendant environ 9 jours ou plus dans votre propre projet (environ 0,56 $ par jour), ou environ 3 jours ou plus dans un projet géré par RAD (16 crédits par jour).
- **Notez vos paramètres.** RAD ne recrée pas un déploiement supprimé pour vous ; vous saisissez à nouveau les paramètres lors du déploiement.

### Sessions de lab et environnements managés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant obtient Excalidraw dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour sa propre utilisation. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements managés, pour les sociétés de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il alimente, et règle les comptes directement avec le client. Si le solde du portefeuille faibli, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de facture inattendue. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou paiement mobile.

**Sources (8 octobre 2026) :** Tarifs publics de Google Cloud provenant de l'API Cloud Billing Catalog ; frais propres de RAD et estimation des crédits journaliers provenant de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour le mécanisme de pause/restauration. Les tarifs évoluent ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Excalidraw s'exécute en tant que conteneur nginx sans état unique sur Cloud Run v2. L'application ne disposant d'aucun backend, le déploiement ne connecte qu'un ensemble minimal de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Conteneur nginx statique sur le **port 80**, 1 vCPU / 512 Mio par défaut, mise à l'échelle automatique serverless ; mise à l'échelle à zéro activée |
| Image de conteneur | Artifact Registry | Build personnalisé léger `FROM excalidraw/excalidraw`, mis en miroir dans le registre du projet |
| Base de données | _Aucune_ | Excalidraw n'a pas de backend — aucune instance Cloud SQL n'est créée |
| Stockage d'objets | _Aucun_ | Aucun compartiment GCS n'est provisionné ; les dessins résident dans le navigateur |
| Cache & file d'attente | _Aucun_ | Pas de Redis, pas de file d'attente de messages |
| Secrets | _Aucun_ | Pas de clés de chiffrement, de secrets JWT ou de mots de passe de base de données — Secret Manager n'est pas utilisé |
| Trafic entrant (Ingress) | URL Cloud Run / Cloud Load Balancing | URL par défaut `run.app` ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Entièrement sans état — aucune donnée n'est stockée côté serveur.** Les dessins persistent dans le stockage local de chaque navigateur et sont exportés/importés sous forme de fichiers `.excalidraw`. Les redéploiements, la mise à l'échelle à zéro et les changements de révision ne perdent **aucune** donnée serveur, puisqu'il n'y en a pas.
- **La mise à l'échelle à zéro est imposée.** Le wrapper fixe `min_instance_count = 0` ; il n'y a pas de tâche d'arrière-plan pour maintenir une instance active, les déploiements inactifs ne coûtent donc rien. Les démarrages à froid sont rapides (nginx servant un bundle statique) — généralement en moins d'une seconde.
- **Facturation basée sur les requêtes par défaut.** `cpu_always_allocated = false` : le processeur n'est facturé que pendant qu'une requête est traitée, ce qui convient parfaitement à un serveur de fichiers statique sans travail d'arrière-plan au sein du processus.
- **Port fixe 80.** L'écouteur nginx est intégré à l'image ; `container_port` utilise 80 par défaut et ne doit pas être modifié.
- **Pas de Cloud SQL, Secret Manager, Redis ou GCS.** Les fonctionnalités du socle correspondantes sont inactives pour cette application — les activer provisionnerait de l'infrastructure inutilisée.
- **Ingress public par défaut.** `ingress_settings = "all"` afin que le tableau blanc soit accessible depuis un navigateur. Placez IAP ou Cloud Armor en amont si vous devez restreindre l'accès.
- **Entrées héritées `homeserver_url` / `homeserver_name`.** Héritées du modèle Element et toujours injectées en tant que `HOMESERVER_URL` / `HOMESERVER_NAME`, que la SPA statique ignore. Elles sont masquées dans le formulaire de déploiement.

---

## 2. Services Google Cloud et méthodes d'exploration {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définies. Les noms des services et des ressources sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Excalidraw {#a-cloud-run--the-excalidraw-service}

Excalidraw s'exécute en tant que service Cloud Run v2 qui s'adapte automatiquement en fonction du volume de requêtes entre le nombre minimal (`0`) et maximal d'instances. Chaque déploiement crée une révision immuable ; le trafic peut être réparti entre les révisions pour des déploiements sécurisés.

- **Console :** Cloud Run → sélectionner le service pour les révisions, le trafic, les journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION" \
    --filter="metadata.name~excalidraw"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  # Confirm the listening port and image on the running revision:
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].ports[0].containerPort, spec.template.spec.containers[0].image)'
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Artifact Registry — l'image de conteneur {#b-artifact-registry--the-container-image}

L'image Excalidraw est un build personnalisé léger `FROM excalidraw/excalidraw` que Cloud Build produit et pousse dans l'Artifact Registry du projet (`enable_image_mirroring
= true`). Aucun téléchargement (pull) depuis Docker Hub n'est nécessaire au moment de l'exécution.

- **Console :** Artifact Registry → Repositories (Dépôts).
- **CLI :**
  ```bash
  gcloud artifacts repositories list --project "$PROJECT" --location "$REGION"
  gcloud artifacts docker images list <repo-path> --include-tags
  # Cloud Build history for the image build:
  gcloud builds list --project "$PROJECT" --region "$REGION" --limit 5
  ```

### C. Base de données, Secret Manager, Cloud Storage, Redis — non utilisés {#c-database-secret-manager-cloud-storage-redis--not-used}

Excalidraw ne provisionne **aucun** de ces éléments. Il n'y a pas d'instance Cloud SQL, pas de secret Secret Manager, pas de compartiment GCS et pas de Redis pour ce déploiement. Les commandes suivantes renverront des résultats vides pour l'application — c'est le comportement attendu :

```bash
gcloud sql instances list --project "$PROJECT" --filter="name~excalidraw"   # (none)
gcloud secrets list --project "$PROJECT" --filter="name~excalidraw"          # (none)
gcloud storage buckets list --project "$PROJECT" --filter="name~excalidraw"  # (none)
```

La collaboration en direct fonctionne, mais via le propre serveur de salons hébergé d'Excalidraw (`oss-collab.excalidraw.com`, chiffré de bout en bout), et non via un service de votre projet — voir les valeurs par défaut ci-dessus. Héberger vous-même la collaboration nécessiterait un build à partir des sources du frontend et un serveur `excalidraw-room` séparé, que ce module ne déploie **pas**.

### D. Réseau et ingress {#d-networking--ingress}

Le service est accessible via son URL `run.app` par défaut. Un équilibreur de charge HTTPS externe avec un domaine personnalisé, Cloud CDN et Cloud Armor peut être superposé ; les paramètres d'ingress et le contrôle de l'exportation VPC (egress) gèrent la connectivité. La charge utile étant constituée d'assets statiques, Cloud CDN est particulièrement indiqué pour réduire la latence et les coûts.

- **Console :** Cloud Run (URL du service) ; Network services (Services réseau) → Load balancing (Équilibrage de charge).
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md).

### E. Cloud Logging et Monitoring {#e-cloud-logging--monitoring}

Les journaux du conteneur (accès/erreurs nginx) affluent vers Cloud Logging ; les métriques Cloud Run affluent vers Cloud Monitoring, avec des tests de disponibilité (uptime checks) et des politiques d'alerte optionnels. Un test de disponibilité sur le chemin racine public constitue un signal de santé naturel pour le frontend statique.

- **Console :** Logging → Logs Explorer (Explorateur de journaux) ; Monitoring → Dashboards (Tableaux de bord) / Alerting (Alertes).
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Excalidraw {#3-excalidraw-application-behaviour}

- **Aucune configuration au premier déploiement.** Il n'y a pas de base de données, pas de job d'initialisation et pas de migrations. Le service est prêt dès que nginx commence à servir le bundle statique — généralement en une ou deux secondes après l'activation de la révision.
- **Pas de comptes, pas de connexion, pas de persistance côté serveur.** Le frontend auto-hébergé ne comporte aucune authentification et ne stocke rien côté serveur. Les dessins de chaque utilisateur résident dans **le stockage local de leur propre navigateur** ; effacer les données du navigateur entraîne la perte des dessins locaux. Utilisez **Export** (Exporter) (`.excalidraw`, PNG ou SVG) pour sauvegarder ou partager votre travail.
- **Certaines fonctionnalités optionnelles utilisent les services hébergés d'Excalidraw.** Le bundle amont intègre la collaboration en direct (`oss-collab.excalidraw.com` et Firebase), « Export to link » (Exporter vers un lien) (`json.excalidraw.com`), les fonctionnalités d'IA texte-vers-schéma et schéma-vers-code (`oss-ai.excalidraw.com`) ainsi que le navigateur de bibliothèques de formes (`libraries.excalidraw.com`) vers les serveurs d'Excalidraw, et non vers des éléments de votre projet. Rien n'est contacté lors du chargement simple d'une page — uniquement lorsqu'un utilisateur invoque la fonctionnalité — et la collaboration est chiffrée de bout en bout, mais ce contenu quitte bien le projet. Les URL sont compilées dans le frontend au moment du build, ce module ne peut donc pas les rediriger ; l'auto-hébergement de la collaboration nécessiterait un build à partir des sources ainsi qu'un serveur `excalidraw-room`.
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent la racine `/`, à laquelle nginx répond immédiatement par `200`. Vérifiez depuis un navigateur ou via :
  ```bash
  SERVICE_URL=$(gcloud run services describe <service-name> \
    --region "$REGION" --project "$PROJECT" --format='value(status.url)')
  curl -sI "$SERVICE_URL/" | head -1          # expect: HTTP/2 200
  ```
- **Les mises à niveau de version s'effectuent via un rebuild + un redéploiement.** Incrémenter `application_version` reconstruit l'image à partir d'un nouveau tag `excalidraw/excalidraw` et déploie une nouvelle révision ; en l'absence d'état, les mises à niveau et les retours arrière (rollbacks) sont triviaux et sans danger.
- **Variables d'environnement vestigiales.** `HOMESERVER_URL` / `HOMESERVER_NAME` sont injectées (héritage d'Element) mais ignorées par la SPA statique. Les définir n'a aucun effet.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Excalidraw sont répertoriés ; toutes les autres entrées sont héritées de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `excalidraw` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Build d'Excalidraw à exécuter. Excalidraw ne publie pas de versions numérotées de son image, uniquement le tag mobile `latest`. `latest` désigne ce build testé, figé par son condensé (digest), afin qu'un site ne change pas de lui-même. Pour passer à un autre build ou à une autre version, effectuez une sauvegarde, définissez son tag exact et appliquez. |
| `homeserver_url` / `homeserver_name` | `""` | Héritage d'Element, masqué dans le formulaire — ignoré par la SPA Excalidraw. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définir `false` pour provisionner l'infrastructure seule. |
| `container_image_source` | `custom` | Conserver `custom` — le build léger met l'image statique en miroir dans Artifact Registry. Avec `custom`, `container_image` est ignoré ; il n'est lu qu'avec `prebuilt`. |
| `cpu_limit` | `1000m` | Processeur par instance ; un serveur de fichiers statique en requiert peu. |
| `memory_limit` | `512Mi` | Mémoire par instance. Gen2 impose un plancher de 512 Mio ; le bundle statique en utilise bien moins. |
| `cpu_always_allocated` | `false` | Facturation basée sur les requêtes — appropriée pour un serveur statique sans travail d'arrière-plan. |
| `container_port` | `80` | Port d'écoute de nginx ; intégré à l'image — ne pas modifier. |
| `min_instance_count` | `0` | Forcé à `0` par le wrapper — mise à l'échelle à zéro, aucune instance active requise. |
| `max_instance_count` | `3` | Plafond de coût / concurrence. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image Excalidraw dans Artifact Registry. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Variables d'environnement en texte clair supplémentaires. La SPA statique n'en lit aucune à l'exécution ; les surcharges sont rarement utiles. |
| `secret_environment_variables` | `{}` | Inutilisé — Excalidraw ne nécessite aucun secret. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 5 — Accès et contrôle de l'ingress {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Accès public pour que le tableau blanc soit accessible depuis un navigateur. |
| `enable_iap` | `false` | Placer la connexion Google en amont d'Excalidraw pour restreindre l'accès. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupes 10 à 21 — Stockage, base de données, Redis {#groups-1021--storage-database-redis}

Ces groupes sont **inactifs** pour Excalidraw : il n'y a pas de base de données (`database_type = NONE`), pas de compartiment GCS et pas de Redis. Laisser `enable_nfs`, `enable_redis`, `create_cloud_storage` et les entrées de base de données à leurs valeurs par défaut ne provisionne aucune infrastructure inutilisée. Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

---

## 5. Sorties {#5-outputs}

Renvoyées lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution. Les sorties de stockage/base de données/secrets sont présentes pour assurer la parité des interfaces avec les autres modules, mais renvoient ici des valeurs vides.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région d'exécution du service. |
| `stage_services` | Détails du service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'il est activé). |
| `storage_buckets` | Compartiments Cloud Storage créés — vides pour Excalidraw. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | État de la surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs de configuration — vides pour Excalidraw. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | État et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journaux d'audit et état CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur du socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et les combinaisons* au moment du plan — un port hors limites, un environnement d'exécution `gen1` avec des montages NFS/GCS, IAP sans identités autorisées. Une configuration invalide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `container_port` | `80` | Élevé | Le nginx de l'image n'écoute que sur le port 80 ; un port inadéquat empêche la sonde de démarrage de passer et la révision ne sert jamais de trafic. |
| `container_image_source` | `custom` | Élevé | Passer à `prebuilt` sans image mise en miroir pointe le service vers un chemin Artifact Registry non construit (`Image not found`). |
| `memory_limit` | `512Mi` | Moyen | Gen2 rejette `< 512Mi` lors de l'apply ; le bundle statique n'en demande pas plus. |
| `ingress_settings` | `all` | Moyen | `internal` rend le tableau blanc inaccessible depuis un navigateur situé en dehors du VPC. |
| `application_version` | `latest` (le build testé) ou un tag exact | Moyen | Build d'Excalidraw à exécuter. Excalidraw ne publie pas de versions numérotées de son image, uniquement le tag mobile `latest`. `latest` désigne ce build testé, figé par son condensé, afin qu'un site ne change pas de lui-même. Pour passer à un autre build ou à une autre version, effectuez une sauvegarde, définissez son tag exact et appliquez. |
| `enable_redis` / entrées de base de données | laisser par défaut | Faible | Les activer provisionne Redis/Cloud SQL qu'Excalidraw n'utilise jamais — coût gaspillé, aucun avantage. |
| `homeserver_url` / `homeserver_name` | laisser vide | Faible | Entrées vestigiales d'Element ; les définir n'a aucun effet sur la SPA Excalidraw. |
| `min_instance_count` | `0` | Faible | La mise à l'échelle à zéro est idéale ici ; forcer `> 0` n'ajoute que des coûts d'inactivité sans état à maintenir au chaud. |

---

Pour tout ce qui concerne le comportement du socle référencé tout au long de ce document — identité de service, mise à l'échelle et concurrence, ingress et équilibrage de charge, CI/CD, Cloud CDN, Cloud Armor, IAP, Binary Authorization, VPC-SC et mise en miroir des images — consultez **[App_CloudRun](App_CloudRun.md)**. La configuration de l'application spécifique à Excalidraw partagée avec la variante GKE est décrite dans **[Excalidraw_Common](Excalidraw_Common.md)**.

## Guides associés {#related-guides}

- [Lab pratique : Excalidraw sur Cloud Run](../labs/Excalidraw_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque phase.
- [Excalidraw sur GKE Autopilot](Excalidraw_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Excalidraw Common — Configuration applicative partagée](Excalidraw_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Penpot sur Google Cloud Run](Penpot_CloudRun.md), [AFFiNE sur Google Cloud Run](Affine_CloudRun.md) dans la solution **Design & Visual Collaboration**.
