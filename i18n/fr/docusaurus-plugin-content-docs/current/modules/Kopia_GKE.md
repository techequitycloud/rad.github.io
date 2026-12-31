---
title: "Kopia sur GKE Autopilot"
description: "Référence de configuration pour le déploiement de Kopia sur GKE Autopilot avec le module RAD — variables, architecture, mise en réseau et opérations."
---

<!-- translated-from: docs/modules/Kopia_GKE.md @ 2ea88681 sha256:9abb7c653950 -->

# Kopia sur GKE Autopilot {#kopia-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Kopia_GKE.png" alt="Kopia on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Kopia est un outil de sauvegarde rapide, sécurisé et open-source doté d'un chiffrement côté client, de la compression et de la déduplication. Ce module exécute Kopia en **mode serveur de dépôt** sur **GKE Autopilot** : un serveur unique toujours accessible auquel des clients CLI `kopia` distants se connectent pour envoyer et récupérer des snapshots chiffrés, adossé nativement à un bucket Cloud Storage — au-dessus du socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Kopia et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toute application GKE — Workload Identity, ingress, mise à l'échelle automatique, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls et cycle de vie du déploiement —, référez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

**Il n'y a pas de `Kopia_CloudRun`.** Le protocole de snapshot client-serveur de Kopia est exclusivement gRPC, qui n'obtient de réel HTTP/2 qu'à travers le TLS+ALPN de Kopia lui-même — le GFE de Cloud Run termine toujours le HTTPS public à sa propre arête et ne peut jamais faire passer un flux TLS terminé par un conteneur, de sorte qu'une variante Cloud Run (construite, déployée et testée en direct) a échoué à chaque session de snapshot réelle. Voir [Kopia_Common](Kopia_Common.md) pour la description complète confirmée par le code source.

---

## Ce que coûte Kopia sur RAD et comment se situent ces tarifs {#what-kopia-costs-on-rad-and-how-that-compares}

**Kopia sur le module GKE Autopilot de RAD coûte environ 42 $US par mois dans un projet Google Cloud qui vous appartient, plus des frais de module uniques de 75 crédits (7,50 $US).** Kopia lui-même est gratuit et open source, sans base de données — il stocke les snapshots chiffrés et dédupliqués nativement dans Cloud Storage, il n'y a donc pas de ligne Cloud SQL dans le tableau ci-dessous. Si vous n'en avez besoin que de manière occasionnelle, un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, ce qui réduit ces 42 $US à quelques dollars par mois. Voir **Le suspendre gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud qui vous appartient | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 75 crédits (7,50 $US au prix de la recharge) | 67,5 crédits (10 % de réduction) |
| Builds | Inclus dans le prix : aucuns frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients font exception : ils sont toujours facturés pour le temps de build à la minute | Identique |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **42 $US par mois** pour la configuration par défaut (tableau ci-dessous) | Facturé à l'heure en crédits ; RAD publie **74 crédits par jour**, soit environ 2 220 par mois (environ 222 $US au prix de la recharge ; estimé à partir des prix publics de Google, et incluant les frais de cluster) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes de budget ; vous obtenez l'accès à la console, et un solde minimum acheté est maintenu en réserve |

**Pourquoi les deux colonnes diffèrent.** Le chiffre géré par RAD comprend les frais de gestion du cluster GKE (environ 73 $US par mois) et le socle partagé du projet. Dans votre propre projet, le niveau gratuit de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que suppose le chiffre du projet personnel. Il est estimé à partir des prix publics de Google, car il n'y a pas encore assez d'historique GKE géré par RAD pour le mesurer, de sorte que la confirmation de déploiement ne l'affiche pas. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quels que soient ces frais : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première qui réussit ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 $US lors d'une recharge ponctuelle, et moins sur un abonnement mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix publics de Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 1 vCPU / 1 Go | 36,08 $US |
| Cloud NAT et mise en réseau | 5,00 $US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $US |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre seul cluster, sinon ~73 |
| **Total** | **environ 42 $US** |

### Comment se situent ces tarifs {#how-it-compares}

- **Aucun fournisseur ne vend de SaaS Kopia hébergé.** Kopia est un outil de sauvegarde client-serveur vers lequel vous pointez vos propres clients `kopia` ; la comparaison commerciale la plus proche est un service de stockage de sauvegarde géré (par ex. Backblaze B2), qui tarifie le stockage et non un serveur de dépôt en cours d'exécution, ce qui n'est donc pas une comparaison équivalente.
- **Le serveur Kopia lui-même est léger** (1 vCPU / 1 Go) — un petit VPS autogéré bien en deçà de la classe de comparaison habituelle de 2 vCPU / 4 Go à 24 $US/mois peut exécuter `kopia server` directement, plus votre propre temps pour le TLS, les mises à niveau et son exposition sécurisée aux clients distants. Un pod GKE supporte le coût de base du cluster en plus de ce dont Kopia elle-même a besoin.
- La valeur de RAD réside ici moins dans le prix en espèces que dans le fait de n'avoir pas à exécuter et à patcher vous-même le serveur de dépôt : Secret Manager conserve ses identifiants, et le bucket Cloud Storage dans lequel il écrit hérite des conventions de sauvegarde et de surveillance de RAD.

### Le suspendre gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Kopia s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une seconde option qui va bien au-delà de la mise à l'échelle à zéro : **supprimer l'entièreté du projet et le restaurer dans les 30 jours pour presque rien.** Cela convient beaucoup mieux à Kopia lorsque vous n'en avez besoin qu'occasionnellement — un projet de cours, une démo, une évaluation de courte durée — que de le faire tourner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; par conséquent, la restauration ne peut pas être considérée comme une méthode fiable pour récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne supprime pas le projet immédiatement : il le conserve, récupérable, pendant 30 jours. La facturation étant déjà dissociée, rien n'est facturé pendant cette attente. Contrairement à la suppression d'un seul module, cela ne détruit pas les ressources de calcul de Kopia une par une — l'ensemble du projet, et tout ce qu'il contient, s'arrête tout simplement.
- **La restauration est une vérification, pas un rebuild.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous demande d'exécuter **Update** (Mettre à jour) sur chaque déploiement pour confirmer que tout est revenu. Étant donné que rien n'a été individuellement détruit, cette mise à jour (Update) retrouve les mêmes ressources déjà présentes — c'est une vérification, pas un rebuild, et une mise à jour ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ce que cela nécessite.** Vous devez posséder le projet (et non un projet personnel importé dont RAD gère uniquement la facturation), et vous le restaurez vous-même dans les 30 jours — après quoi Google le supprime définitivement. La restauration est admise comme la création d'un nouveau projet : votre solde de crédits achetés doit toujours atteindre le seuil plancher du palier (100 crédits pour le palier bac à sable utilisé par la plupart des études et des démos conviennent). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.
- **Une lacune réelle : le bucket de sauvegarde ne survit pas.** Les sauvegardes nocturnes de Kopia sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression douce de Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même est récupérable pendant 30 jours. Si vous avez personnalisé Kopia et souhaitez conserver ce travail, copiez une sauvegarde (vers Google Drive ou un bucket en dehors du projet) avant la suppression, de la même manière que pour le flux de travail de redéploiement ci-dessous. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Ne payer que pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

GKE maintient au moins un pod en cours d'exécution, de sorte qu'il ne descend jamais à zéro de lui-même. L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois la période de 30 jours écoulée, la façon d'arrêter de payer est de supprimer le déploiement et de le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 75 crédits (7,50 $US), car RAD recrée le projet et les services partagés avant Kopia. La suppression ne fait réaliser des économies que si Kopia devait par ailleurs rester inutilisée pendant environ six jours ou plus, à la fois dans votre propre projet (environ 1,40 $US par jour) et dans un projet géré par RAD (74 crédits par jour).
- **Supprimer tout ce que Kopia utilise.** La majeure partie du coût de fonctionnement ici est le calcul lui-même et, sur GKE, les frais de gestion du cluster dès lors que ce projet exécute plus d'un cluster — supprimer Kopia alors qu'un autre élément partage le projet et son cluster ne permet donc d'économiser que le pod propre à Kopia.
- **Conservez vos données d'abord.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, veuillez donc copier la dernière sauvegarde avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session Kopia pour une classe. Chaque participant obtient Kopia dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans le cadre d'un quota fixé par le formateur. Alternativement, le formateur construit un environnement partagé pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place à l'avance, soit chaque participant paie pour la sienne. Tout est supprimé à la fin de la session, et les crédits non utilisés sont restitués au formateur.
- **Environnements gérés, pour les cabinets de conseil.** Un partenaire exécute Kopia pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille s'épuise, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin de la prestation, le partenaire cède le projet, et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 monnaies, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte, virement bancaire ou mobile money.

**Sources (8 octobre 2026) :** Prix publics de Google Cloud provenant de l'API Cloud Billing Catalog ; frais RAD et estimation journalière de 67 crédits sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de récupération de 30 jours et ce qu'elle indique concernant les objets Cloud Storage sans suppression douce. Les prix changent ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Kopia s'exécute en tant que charge de travail GKE Autopilot à pod unique, son dépôt résidant nativement dans Cloud Storage — pas de base de données, pas de volume de données monté sur système de fichiers pour les sauvegardes elles-mêmes :

| Capacité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Pod de serveur Go, 1 vCPU / 1 Go par défaut ; un seul réplica de Deployment |
| Stockage du dépôt | Cloud Storage (API GCS native, pas un montage) | Chaque snapshot jamais écrit, sous un préfixe d'objet `repository/` |
| Persistance du certificat TLS | Cloud Storage (montage GCS FUSE à `/var/lib/kopia`) | Même bucket, préfixe `tls/` — certificat/clé auto-signé, généré une seule fois |
| Secrets | Secret Manager | Deux secrets indépendants : `ADMIN_PASSWORD` (connexion) et `REPO_PASSWORD` (clé de chiffrement du dépôt) |
| Ingress | LoadBalancer / Cloud Load Balancing | Externe par défaut (les clients distants doivent l'atteindre) ; transmission TCP L4 brute — Kopia termine son propre TLS |

**Valeurs par défaut judicieuses utiles à connaître d'emblée :**

- **Pas de base de données, pas de montage de système de fichiers sur le plan de données.** Le dépôt de Kopia est écrit directement par l'intermédiaire du client d'API GCS natif de Kopia (authentifié par ADC) — le bucket n'est pas monté en tant que système de fichiers pour les données de sauvegarde. `database_type = "NONE"`.
- **Un seul bucket, deux rôles.** Le même bucket `storage` est également monté via FUSE à `/var/lib/kopia` uniquement pour persister le certificat TLS auto-signé entre les redémarrages (préfixe `tls/` — n'entre jamais en collision avec `repository/`).
- **Kopia termine son propre TLS.** Nécessaire car le Service `LoadBalancer` L4 simple de GKE n'a pas sa propre arête de terminaison HTTP (contrairement au GFE de Cloud Run). Généré une seule fois, au premier démarrage ; chaque démarrage ultérieur réutilise le même certificat persisté (Kopia refuse de se régénérer face à un fichier de certificat existant). L'empreinte SHA256 dont chaque client a besoin s'affiche une fois, dans les logs, au moment de la génération.
- **Deux secrets indépendants, non interchangeables.** `ADMIN_PASSWORD` protège l'interface Web/API de contrôle et peut être pivoté en toute sécurité. `REPO_PASSWORD` est la clé de chiffrement du contenu propre au dépôt, définie une seule fois lors du premier déploiement — la pivoter indépendamment du contenu réel du dépôt rend orphelin de manière permanente chaque snapshot existant.
- **Une session client réelle nécessite plus qu'une simple authentification HTTP Basic.** Le point d'entrée provisionne un utilisateur stocké dans le dépôt (`<ADMIN_USERNAME>@kopia`) avec les ACL activées à chaque démarrage — requis pour une session de snapshot gRPC réelle, que la seule couche `ADMIN_PASSWORD` n'autorise pas.
- **Port `51515`, LoadBalancer par défaut.** Le port du serveur natif de Kopia est fixé par `Kopia_Common` ; `service_type` prend par défaut la valeur `LoadBalancer` puisque l'accessibilité externe depuis des clients distants est l'objectif même de ce module.
- **Serveur unique, sûr pour la mise à l'échelle à zéro.** `max_instance_count` doit rester `1` (la maintenance du dépôt suppose la propriété par un serveur unique) ; `min_instance_count = 0` est sûr car le dépôt réside dans Cloud Storage, et non dans un volume local à l'instance.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region <region> --project <project>` et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Kopia {#a-gke-autopilot--the-kopia-workload}

Kopia s'exécute en tant que pod unique (Deployment par défaut ; StatefulSet est disponible mais non nécessaire — voir la section 4).

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Kopia pour afficher le pod et les événements.
- **CLI :**
  ```bash
  kubectl get deployment,pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deployment/<service-name> --tail=100
  ```

Voir [App_GKE](App_GKE.md) pour le fonctionnement de la planification Autopilot et de Workload Identity.

### B. Cloud Storage — le dépôt (pas de Cloud SQL) {#b-cloud-storage--the-repository-no-cloud-sql}

Il n'y a **aucune instance Cloud SQL** — `database_type = "NONE"`. Les données du dépôt de Kopia sont écrites directement dans le bucket `storage` par le biais du propre client d'API GCS natif de Kopia, sous le préfixe d'objet `repository/` :

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~storage"
gcloud storage ls -r gs://<storage-bucket>/repository/ | head
```

Le même bucket est également monté via FUSE à `/var/lib/kopia` uniquement pour persister le certificat TLS auto-signé sous un préfixe `tls/` distinct (voir la section §D) — les deux ne se croisent jamais.

### C. Secret Manager — deux secrets indépendants {#c-secret-manager--two-independent-secrets}

```bash
gcloud secrets list --project "$PROJECT" --filter="name~admin-password OR name~repo-password"
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

`ADMIN_PASSWORD` protège l'interface Web/API de contrôle ; `REPO_PASSWORD` est la clé de chiffrement du contenu propre au dépôt et l'identifiant avec lequel un client réel se connecte. Voir [Kopia_Common §2](Kopia_Common.md#2-two-independent-secrets-in-secret-manager) pour tous les détails sur les raisons pour lesquelles ils ne sont pas interchangeables.

### D. Certificat TLS — auto-signé, persisté {#d-tls-certificate--self-signed-persisted}

```bash
# From the pod's first-boot logs (fingerprint prints once, at generation time):
kubectl logs <pod> -n "$NAMESPACE" -c kopia | grep -A2 -i fingerprint

# Recompute at any time (GKE gives real shell access, unlike Cloud Run):
kubectl exec <pod> -n "$NAMESPACE" -c kopia -- \
  openssl x509 -in /var/lib/kopia/tls/cert.pem -noout -fingerprint -sha256
```

### E. Réseau et ingress {#e-networking--ingress}

Par défaut, la charge de travail est un Service **LoadBalancer**, externe et accessible dès le départ par des clients CLI `kopia` distants. Il s'agit d'une **transmission TCP L4 brute** — sans arête de terminaison HTTP — de sorte que le propre TLS de Kopia atteint le client de bout en bout.

```bash
kubectl get svc -n "$NAMESPACE"    # confirm the external port -> 51515 mapping
gcloud compute addresses list --project "$PROJECT"
```

> **Le port de Service externe est défini par défaut sur `80`, et non sur `51515`.** `Kopia_GKE` n'expose pas la variable `service_port` de `App_GKE`, il utilise donc toujours la valeur par défaut de `App_GKE` (`80`) ; le `target_port` du Service est le port réel de Kopia (`51515`). S'agissant d'une transmission TCP brute, le TLS de Kopia se termine toujours correctement de bout en bout — mais un client doit se connecter explicitement à `https://<external-ip>:80` (`https://` seul implique le port 443, qui n'est pas ouvert). Confirmez toujours le mappage réel avec `kubectl get svc` avant de connecter un client.

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

La sortie standard (stdout/stderr) du pod est acheminée vers Cloud Logging ; les métriques GKE sont acheminées vers Cloud Monitoring.

```bash
gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
  --project "$PROJECT" --limit 50
```

Une sonde `uptime_check_config` est disponible mais **désactivée par défaut** — si elle est activée, sachez qu'elle émet une vérification HTTP, et que Kopia n'a pas de point de terminaison HTTP non authentifié à cibler, elle échouera donc continuellement.

---

## 3. Comportement de l'application Kopia {#3-kopia-application-behaviour}

- **Connexion ou création du dépôt à chaque démarrage.** Le point d'entrée exécute `kopia repository connect gcs --bucket=... --prefix=repository/`, en se repliant sur `kopia repository create gcs ...` si le dépôt n'existe pas encore. Cette logique idempotente remplace entièrement ce que ferait par ailleurs le job d'initialisation d'une application de type base de données — il n'y a pas de job de migration/initialisation séparé pour Kopia.
- **Utilisateur stocké dans le dépôt + ACL, provisionnés à chaque démarrage.** `kopia server users
  add/set "${ADMIN_USERNAME}@kopia" --user-password="${REPO_PASSWORD}"` suivi de `kopia server acl enable`, tous deux idempotents (ajouter-ou-définir / activer-ou-ignorer). C'est ce qui autorise réellement la session de snapshot gRPC d'un client — l'authentification HTTP Basic (`ADMIN_PASSWORD`) seule ne suffit pas.
- **TLS généré une seule fois, réutilisé indéfiniment.** Premier démarrage : aucun fichier de certificat persisté → `--tls-generate-cert`, empreinte imprimée une seule fois dans les logs. Chaque démarrage ultérieur : fichiers de certificat trouvés à `/var/lib/kopia/tls/` → réutilisés tels quels, aucune régénération (Kopia refuse de se régénérer face à un fichier de certificat existant).
- **Commande de connexion client** — le flux exact, vérifié en direct :
  ```bash
  kopia repository connect server \
    --url=https://<external-ip>:<service-port> \
    --server-cert-fingerprint=<sha256-fingerprint> \
    --password=<REPO_PASSWORD> \
    --override-username=admin --override-hostname=kopia
  ```
  plus les variables d'environnement `KOPIA_SERVER_USERNAME=admin` / `KOPIA_SERVER_PASSWORD=<ADMIN_PASSWORD>` pour la couche d'authentification HTTP Basic externe que l'interface Web/l'API de contrôle utilisent. Notez que le mot de passe utilisé pour la *connexion au dépôt* est `REPO_PASSWORD`, et non `ADMIN_PASSWORD` — voir [Kopia_Common §4](Kopia_Common.md#4-the-third-mechanism--a-repository-stored-user--acls).
- **Maintenance du dépôt à écriture unique.** Le propre GC/compactage de Kopia suppose qu'un seul serveur possède le dépôt à la fois — conservez `max_instance_count = 1`.
- **La mise à l'échelle à zéro est sécurisée pour les données.** Le dépôt réside dans Cloud Storage, et non dans un volume local à l'instance, de sorte qu'un démarrage à froid se contente de se reconnecter (et, lors du tout premier démarrage, régénère le certificat TLS).
- **Les mises à jour recréent le pod.** Une augmentation de version reconstruit l'image personnalisée et recrée le pod unique ; la logique de connexion-ou-création/utilisateur/ACL du point d'entrée s'exécute à nouveau sur le nouveau pod sans nécessiter de traitement particulier.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement telles qu'elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Kopia sont répertoriés ; chaque autre entrée est héritée de [App_GKE](App_GKE.md) avec son comportement et ses valeurs par défaut standard. Consultez la ressource `modules/Kopia_GKE/README.md` pour la référence exhaustive des entrées, groupe par groupe.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. Utilisez `gke` pour l'exécuter en même temps qu'une variante Cloud Run d'une autre application sur le même locataire (tenant). |
| `support_users` | `[]` | E-mails disposant d'un accès au projet et aux alertes de surveillance. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `kopia` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Tag d'image Kopia ; `latest` épingle le build sur `0.23.1` (Docker Hub, et non GHCR — pas d'ambiguïté de préfixe `v` ici). |
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `cpu_limit` | `1000m` | Les chargements/restaurations de snapshots sont gourmands en processeur (compression, chiffrement, hachage) — à augmenter pour les jobs de sauvegarde volumineux/fréquents. |
| `memory_limit` | `1Gi` | L'empreinte de Kopia elle-même est modeste ; une marge de manœuvre supplémentaire profite au cache de contenu sur les dépôts comportant de nombreux/gros snapshots. |
| `min_instance_count` | `0` | La mise à l'échelle à zéro est sûre — le dépôt réside dans Cloud Storage. |
| `max_instance_count` | `1` | Maintenir sur `1` — la maintenance du dépôt de Kopia suppose la propriété par un serveur unique. |
| `enable_cloudsql_volume` | `false` | Kopia n'a pas de Cloud SQL — conserver `false`. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image Kopia construite dans Artifact Registry. |

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres supplémentaires en texte brut, fusionnés avec la valeur par défaut du module `ADMIN_USERNAME=admin`. |
| `secret_environment_variables` | `{}` | Références supplémentaires de Secret Manager injectées en tant que variables d'environnement. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Accessibilité externe par défaut — les clients distants doivent pouvoir atteindre ce serveur. N'utilisez `ClusterIP` et `enable_custom_domain = false` que lorsque chaque client s'exécute déjà au sein du même cluster/VPC. |
| `workload_type` | `null` | Se résout automatiquement en `StatefulSet` uniquement si `stateful_pvc_enabled = true` (non recommandé — voir le groupe 7). |
| `termination_grace_period_seconds` | `60` | Secondes après SIGTERM avant SIGKILL — permet à Kopia de vider (flush) les écritures en cours. |

> **`service_port` n'est pas exposé par ce module** — voir la section §2E ci-dessus. Le port LoadBalancer externe est toujours `80` (la valeur par défaut de `App_GKE`) ; `target_port` est le `51515` réel de Kopia.

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` | **Disponible mais non recommandé.** La seule chose qui résiderait sur un PVC est le minuscule certificat TLS persisté — aucun besoin significatif en IOPS / verrouillage qu'un périphérique bloc n'améliore. GCS FUSE (par défaut) convient parfaitement. |
| `stateful_pvc_mount_path` | `/var/lib/kopia` | Doit correspondre au chemin de montage GCS FUSE par défaut si vous activez un PVC. |
| `stateful_pvc_storage_class` | `rad-hdd-rwo` | HDD `pd-standard` par défaut — le certificat persisté est un tout petit fichier qui ne nécessite pas d'IOPS élevées. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | TCP, délai de 15s, seuil de 10 nouvelles tentatives | **TCP, et non HTTP** — chaque point de terminaison de Kopia nécessite une authentification, de sorte qu'une sonde de chemin HTTP renverrait toujours une erreur 401. |
| `liveness_probe` | TCP, délai de 30s, seuil de 3 nouvelles tentatives | Même raisonnement que pour `startup_probe`. |
| `uptime_check_config` | désactivé | S'il est activé, il s'agit d'une vérification HTTP et elle échouera continuellement face aux points de terminaison de Kopia protégés par authentification. |

### Groupe 11 — Jobs et tâches planifiées {#group-11--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Aucun job d'initialisation par défaut — la propre logique de connexion ou de création du point d'entrée le remplace. |
| `cron_jobs` | `[]` | CronJobs Kubernetes (par exemple, un `kopia maintenance run` périodique pour le GC du dépôt). |

### Groupe 14 — Cloud Storage et Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Crée le bucket `storage` (données du dépôt + persistance du certificat TLS). |
| `gcs_volumes` | `[]` | Montages GCS FUSE supplémentaires — le montage du certificat TLS de Kopia est ajouté automatiquement. |

### Groupes 15 / 16 — Redis / Base de données (non applicable) {#group-15--16--redis--database-not-applicable}

Kopia n'utilise ni l'un ni l'autre. `enable_redis` est codé en dur à `false` dans `main.tf` (remplaçant la valeur par défaut `App_GKE` de `true`) ; `database_type` est fixé à `NONE`.

### Groupe 19 — Domaine personnalisé, IP statique et mise en réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionne la passerelle (Gateway) pour un nom d'hôte personnalisé. Notez que le protocole client de Kopia est du gRPC brut, et non du HTTP de navigateur — un domaine personnalisé profite principalement à un `--url` stable pour les clients, et non à une interface utilisateur navigable. |
| `reserve_static_ip` | `true` | IP externe stable entre les redéploiements, de sorte que les clients distants n'ont pas besoin de réépingler `--url`. |

### Groupe 20 — Identity-Aware Proxy (IAP) {#group-20--identity-aware-proxy-iap}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | IAP est conçu pour l'authentification de navigateur/HTTP, et non pour le protocole de snapshot gRPC brut — il ne convient que pour protéger l'interface Web sur un domaine personnalisé, et non le point de terminaison de connexion client. |

> Une personne autorisée à accéder à une application via IAP réussit également la connexion Google des autres applications avec IAP dans le même projet :
> n'en ayez qu'une par application, ou les mêmes personnes dans toutes. Plus d'informations dans [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Groupes 12, 8, 9, 13, 17, 18, 21, 22 {#groups-12-8-9-13-17-18-21-22}

Comportement standard de `App_GKE` — CI/CD & Binary Authorization, quota de ressources, politiques de fiabilité, NFS, sauvegarde et maintenance (générique au socle, et non au dépôt propre de Kopia), SQL personnalisé (non applicable), Cloud Armor et VPC Service Controls. Voir [App_GKE](App_GKE.md).

**Clés après une restauration.** Une partie de ce que cette application conserve est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` la nomme) — `REPO_PASSWORD` : l'ensemble du dépôt Kopia dans le bucket (tous les snapshots). Elle ne se trouve pas dans une sauvegarde. Chaque sauvegarde en consigne une empreinte, et une restauration dans un site doté d'une autre clé s'arrête avant de modifier quoi que ce soit et indique la marche à suivre. Conservez la valeur là où vous conservez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site dans lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { REPO_PASSWORD = "..." }`. Une clé n'est créée que lors de la création du secret du site ; sur un site existant, le paramètre ne change rien. Détails : le guide App_GKE, « Clés après une restauration ».

**Plus d'un Kopia dans un locataire (tenant).** Donnez à chacun son propre `application_name`. Avant cette version, ils partageaient tous les noms de leurs deux secrets, et l'installation d'un second supprimait celui du premier, avec le mot de passe de son dépôt. Avant de mettre à jour de tels sites, copiez la valeur du mot de passe du dépôt que le pod de chaque site utilise encore. Mettez d'abord à jour le site le plus récent, puis le premier juste après : la mise à jour du site le plus récent supprime le secret partagé, et la mise à jour du premier recrée le sien, avec son ancienne valeur. Un site doté d'un nom autre que `kopia` qui a été restauré à partir d'une sauvegarde nécessite `restore_data_keys` dans la configuration pour cette unique mise à jour, car son secret est recréé à neuf.

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du Service Kubernetes. |
| `namespace` | Espace de noms dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | ClusterIP interne au cluster. |
| `service_external_ip` | IP externe (quand `reserve_static_ip = true`) — la moitié hôte de la valeur `kopia repository connect server --url=`. |
| `service_url` | URL calculée par le socle. **Ne vous fiez pas au schéma/port pour Kopia** — utilise par défaut un `http://<ip>` brut sans port ; confirmez le port réel avec `kubectl get svc`. |
| `storage_buckets` | Buckets Cloud Storage créés (le bucket `storage`). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | État et canaux de surveillance. |
| `initialization_jobs` | Vide par défaut — Kopia n'a pas de job d'initialisation. |
| `statefulset_name` | Nom du StatefulSet (uniquement lorsque `workload_type = "StatefulSet"`). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `cicd_configuration` | État et détails de la CI/CD. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État du VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | État de l'audit logging et de CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (nom d'utilisateur : admin). |

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration via
> le moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *ainsi
> que les combinaisons* au moment du plan — `workload_type = "Deployment"` avec
> `stateful_pvc_enabled = true`, IAP sans identité autorisée, unités de quota non binaires.
> Une configuration invalide fait échouer le **plan** avec une erreur claire et explicite
> avant qu'aucune ressource ne soit créée.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `REPO_PASSWORD` (Secret Manager) | Ne jamais faire de rotation manuelle après le premier déploiement | **Critique** | Il n'existe aucun chemin de re-chiffrement pris en charge pour un dépôt actif ; faire pivoter ce secret indépendamment du contenu réel du dépôt GCS isole définitivement chaque instantané existant. |
| Mot de passe d'utilisateur de dépôt | Connecter les clients avec `--password=<REPO_PASSWORD>`, jamais avec `<ADMIN_PASSWORD>` | **Critique** | `kopia repository connect server` n'a pas de fanion de mot de passe utilisateur-serveur distinct ; sa seule entrée de mot de passe EST le justificatif de session gRPC, vérifié par rapport au mot de passe de l'utilisateur stocké dans le dépôt. L'utilisation de `ADMIN_PASSWORD` fait échouer chaque session avec `PermissionDenied`. |
| `max_instance_count` | `1` | **Critique** | La propre maintenance du dépôt par Kopia (nettoyage/compaction) suppose une propriété à serveur unique ; un deuxième serveur simultané met en concurrence les exécutions de maintenance sur le même dépôt. |
| Sondes de santé | Laisser sur TCP (valeur par défaut du module) | **Élevé** | Chaque point de terminaison Kopia nécessite une authentification — une sonde de chemin HTTP renvoie toujours une erreur 401 et le pod ne devient jamais Ready, même si le serveur a démarré correctement. |
| URL/port de connexion du client | Port explicite, confirmé via `kubectl get svc` | **Élevé** | `service_port` n'est pas exposé par ce module et utilise par défaut `80`, et non le vrai `51515` de Kopia. Un `https://<ip>` nu implique le port 443 (qui n'est pas ouvert) et échoue silencieusement à se connecter. |
| `uptime_check_config` | Laisser `enabled = false` (valeur par défaut du module) | **Moyen** | S'il est activé, il émet une vérification HTTP vers un point de terminaison protégé par authentification et échouera en continu, générant de fausses alertes. |
| `stateful_pvc_enabled` | Laisser `false` / non défini (valeur par défaut du module) | **Faible** | Disponible, mais la seule chose qui y résiderait serait le minuscule certificat TLS persistant — aucun avantage en termes d'IOPS ou de verrouillage par rapport au montage GCS FUSE par défaut. |
| `enable_iap` | Uniquement pour l'interface Web / l'API de contrôle, pas pour le point de terminaison de connexion client | **Moyen** | IAP est orienté navigateur / authentification HTTP ; il ne protège pas (et ne peut pas protéger utilement) la session d'instantané gRPC brute. |
| Certificat TLS | Ne jamais supprimer `/var/lib/kopia/tls/*` hors bande | **Élevé** | Chaque client distant déjà connecté a épinglé l'ancienne empreinte via `--server-cert-fingerprint=` ; un certificat régénéré interrompt chaque client existant jusqu'à ce qu'il procède à un nouvel épinglage. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity,
mise à l'échelle automatique, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC et mise en miroir des images —, voir **[App_GKE](App_GKE.md)**.
La configuration d'application spécifique à Kopia est décrite dans
**[Kopia_Common](Kopia_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Kopia sur GKE Autopilot](../labs/Kopia_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Kopia Common — Configuration d'application partagée](Kopia_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [UrBackup sur GKE Autopilot](UrBackup_GKE.md), [Filebrowser sur GKE Autopilot](Filebrowser_GKE.md) dans la solution **Sauvegarde et reprise après sinistre** (Backup & Disaster Recovery).
