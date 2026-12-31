---
title: "Module Invoice Ninja GKE — Guide de configuration"
description: "Référence de configuration pour déployer InvoiceNinja sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/InvoiceNinja_GKE.md @ 3ab7d334 sha256:d82135356e10 -->

# Module Invoice Ninja GKE — Guide de configuration {#invoice-ninja-gke-module--configuration-guide}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/InvoiceNinja_GKE.png" alt="Invoice Ninja GKE Module — Configuration Guide" style={{maxWidth: "100%", borderRadius: "8px"}} />

Ce guide décrit chaque variable de configuration disponible dans le module `InvoiceNinja_GKE`. `InvoiceNinja_GKE` est un **module d'encapsulation** (wrapper) qui combine le module d'infrastructure générique `App_GKE` avec la configuration d'application partagée `InvoiceNinja_Common` pour déployer [Invoice Ninja](https://invoiceninja.com/) — la plateforme open-source de facturation et de facturation client — sur Google Kubernetes Engine (GKE) Autopilot.

Invoice Ninja fournit une suite complète de facturation auto-hébergée : devis, factures, reçus, paiements clients, facturation récurrente, suivi des dépenses, suivi du temps, gestion de projet et portail client en libre-service. C'est une alternative auto-hébergée à FreshBooks ou QuickBooks.

La plupart des options de configuration dans `InvoiceNinja GKE` correspondent directement aux mêmes options dans `App GKE`. Lorsqu'une variable a un comportement identique, ce guide renvoie au guide `App GKE` plutôt que de répéter la même documentation. Seules les variables et valeurs par défaut qui sont **spécifiques à Invoice Ninja** sont décrites en détail ici.

> **Remarque :** Les variables marquées comme *gérées par la plateforme* sont définies et maintenues par la plateforme. Vous n'avez normalement pas besoin de les modifier.

---

## Ce qu'Invoice Ninja coûte sur RAD et comment cela se compare {#what-invoice-ninja-costs-on-rad-and-how-that-compares}

**Invoice Ninja sur le module GKE de RAD coûte environ 143 $ US par mois dans votre propre projet, plus des frais de module de 175 crédits (18 $ US) une seule fois par déploiement.** Si vous n'en avez besoin que de manière saisonnière, consultez la section "Mettre en pause gratuitement" ci-dessous pour cesser de payer sans perdre vos factures. Invoice Ninja est également proposé sous forme de module Cloud Run, qui constitue l'option la moins coûteuse ici (environ 99 $ US/mois) — consultez le guide Cloud Run à moins que vous n'utilisiez déjà GKE Autopilot pour d'autres applications.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 175 crédits (17,50 $ US) | 157,5 crédits (10 % de réduction) |
| Builds | Inclus dans le prix : aucuns frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites, puis 2 crédits chacune, et rien à payer pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients constituent l'exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **142,62 $ US par mois** pour la configuration par défaut (tableau ci-dessous) | Facturé à l'heure en crédits ; RAD publie **142 crédits par jour**, soit environ 4 260 par mois (environ 426 $ au prix de la recharge ; estimé d'après les prix publics de Google, et incluant les frais de cluster) |
| Qui possède quoi | Vous êtes propriétaire du projet et de sa facturation ; RAD le déploie et le met à jour | RAD est propriétaire du projet, avec des garde-fous, des quotas et des alertes de budget ; vous obtenez un accès à la console et un solde minimal acheté est maintenu en réserve |

10 crédits coûtent 1 $ US lors d'une recharge ponctuelle, et moins sur une formule. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas de seconde base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix publics de Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 2 vCPU / 2 Go | 72,16 $ US |
| Cloud SQL for MySQL, 1 vCPU / 3,75 Go, zonal, SSD de 10 Go | 51,02 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5,00 $ US |
| Cloud Storage (compléments, sauvegardes) | 1,00 $ US |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre seul cluster, sinon ~73 |
| **Total** | **environ 142,62 $ US** |

### Comment cela se compare {#how-it-compares}

- Les propres formules hébergées d'Invoice Ninja sont **Ninja Pro à 14 $/mois** et **Enterprise à partir de 18 $/mois** pour 1 à 2 utilisateurs de compte, augmentant avec la taille de l'équipe — 94 $/mois pour 11 à 20 utilisateurs et jusqu'à 300 $/mois pour 51 à 100 utilisateurs ([invoiceninja.com/pricing-plans](https://invoiceninja.com/pricing-plans/), 8 octobre 2026).
- Le coût d'exécution sur le propre projet avec RAD (environ 99 $/mois) est un coût d'infrastructure fixe qui ne change pas lorsque vous ajoutez du personnel en contact avec les clients ; il coûte donc plus cher que Ninja Pro pour un utilisateur unique, mais devient plus avantageux qu'Enterprise dès qu'une poignée de personnes ont besoin de comptes.
- Un VPS nu (Hetzner CPX22 ou DigitalOcean 2 vCPU/4 Go, environ 24 $/mois) est moins cher en espèces, mais vous gérez alors vous-même MySQL, les sauvegardes, les correctifs de sécurité et les dépendances de rendu PDF — sur un système qui contient des dossiers de paiement et de facturation clients, où ce compromis mérite d'être pesé.

### Mettre en pause gratuitement : supprimer un projet géré par RAD, le restaurer lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Invoice Ninja s'exécute dans un projet géré par RAD pour vous et que vous prévoyez d'y revenir — une pause entre deux cours, un creux saisonnier ou tout simplement le fait de ne pas savoir encore si vous en aurez besoin le mois prochain —, c'est la meilleure option, et cela ne coûte presque rien.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; par conséquent, la restauration ne peut pas être considérée comme une méthode fiable pour récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet : la suppression logicielle (soft delete) récupérable standard de 30 jours de Google. Contrairement à la suppression d'Invoice Ninja en tant que module unique, cela ne détruit pas un par un le service Cloud Run/GKE, la base de données Cloud SQL, le serveur de fichiers NFS et le réseau — tout le projet s'arrête simplement, et rien n'est facturé pendant son attente, car la facturation est déjà dissociée.

La restauration, dans un délai de 30 jours et uniquement par le propriétaire du projet, demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous demande d'exécuter Update sur chaque déploiement pour confirmer que tout est revenu. Étant donné que rien n'a été détruit individuellement, cette mise à jour (Update) retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification et non d'une reconstruction, et une mise à jour ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.

Ce que cela implique : vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), vous devez le restaurer vous-même dans les 30 jours (passé ce délai, Google le supprime définitivement) et la restauration est acceptée comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours atteindre le seuil minimal du palier (100 crédits pour le palier sandbox utilisé par la plupart conviennent). Google indique que la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.

Une véritable lacune : les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du projet, et ce bucket conserve les objets supprimés pendant seulement 7 jours (suppression logicielle Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet, même si le projet lui-même reste récupérable pendant 30 jours. L'exportation nocturne propre d'Invoice Ninja de la base de données et des documents téléchargés est conservée dans ce bucket ; copiez-le au préalable si vous souhaitez obtenir un instantané restaurable au-delà des 30 jours propres au projet.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois la fenêtre de 30 jours ci-dessus écoulée, la solution de repli consiste à supprimer complètement Invoice Ninja et à le redéployer ultérieurement.

- **Coût d'un redéploiement :** de nouveau les frais de module (les builds sont inclus) — les frais de module indiqués ci-dessus.
- **Quand est-ce intéressant :** la suppression ne fait réaliser des économies que si Invoice Ninja risquait par ailleurs de rester inutilisé pendant environ 4 jours ou plus dans votre propre projet (environ 2 jours ou plus dans un projet géré par RAD). La base de données et le serveur de fichiers NFS représentent la majeure partie du coût de fonctionnement ici ; par conséquent, la seule suppression d'Invoice Ninja permet d'économiser l'intégralité de la facture ci-dessus, sauf si un autre élément du projet les partage.
- **Conservez vos données en priorité.** Des sauvegardes nocturnes sont écrites dans un bucket au sein du déploiement, et ce bucket est supprimé avec lui — extrayez la dernière sauvegarde (vers Google Drive ou un bucket que vous conservez) avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur lance une session pour une classe. Chaque participant dispose de l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application ainsi que ses données. Soit le formateur finance chaque emplacement, soit chaque participant paie pour le sien. Tout est supprimé à la fin de la session et les crédits non utilisés sont restitués au formateur.
- **Environnements gérés, pour les cabinets de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il alimente, et règle les comptes directement avec le client. Si le solde du portefeuille baisse, la facturation est mise en pause et les données sont conservées, de sorte que personne ne reçoit de prélèvement imprévu. À la fin, le partenaire transfère le projet et les déploiements deviennent ceux du client.
- Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou mobile money.

**Sources (8 octobre 2026) :** prix catalogue Google Cloud provenant de l'API Cloud Billing Catalog ; frais RAD et estimation des crédits journaliers sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Google Cloud : supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour le mécanisme de mise en pause / restauration ; [tarifs d'Invoice Ninja](https://invoiceninja.com/pricing-plans/) pour la comparaison des offres hébergées Ninja Pro/Enterprise. Les prix sont susceptibles de changer ; vérifiez chaque source avant de vous baser sur un chiffre.

---

## Référence de la configuration standard {#standard-configuration-reference}

Les zones de configuration suivantes sont fournies par le module sous-jacent `App_GKE`.

| Zone de configuration | Notes spécifiques à Ghost |
|---|---|
| Project & Identity | Identique à `App_GKE`. |
| Application Identity | Valeurs par défaut spécifiques à Invoice Ninja pour `application_name`, `application_display_name` et `application_version` ; voir [Group 3: Application Identity](#group-3-application-identity). |
| Runtime & Scaling | Valeurs par défaut spécifiques à Invoice Ninja pour `container_port`, `cpu_limit`, `memory_limit` et `container_resources` ; voir [Group 4: Runtime & Scaling](#group-4-runtime--scaling). |
| Environment Variables & Secrets | Variables `DB_CONNECTION=mysql`, `TRUSTED_PROXIES` et snappdf définies automatiquement ; voir [Group 5: Environment Variables & Secrets](#group-5-environment-variables--secrets). |
| Networking & Network Policies | Identique à `App_GKE`. |
| Initialization Jobs & CronJobs | Job MySQL `db-init` et `artisan-migrate` fournis automatiquement par `InvoiceNinja Common` ; voir [Group 11: Jobs & Scheduled Tasks](#group-11-jobs--scheduled-tasks). |
| Storage — NFS | `enable_nfs` par défaut sur `true` ; voir [Group 16: Storage — NFS](#group-16-storage--nfs). |
| Storage — GCS | Bucket GCS `data` provisionné automatiquement ; voir [Group 17: Storage — GCS](#group-17-storage--gcs). |
| Database Configuration | **MySQL 8.0 requis** ; voir [Group 18: Database Configuration](#group-18-database-configuration). |
| Backup Schedule & Retention | Identique à `App_GKE`. |
| Custom SQL Scripts | Identique à `App_GKE`. |
| Observability & Health | Réglage des sondes Invoice Ninja ; voir [Group 13: Observability & Health](#group-13-observability--health). |
| Cloud Armor WAF | Identique à `App_GKE`. |
| Identity-Aware Proxy | Identique à `App_GKE`. |
| Binary Authorization | Identique à `App_GKE`. |
| VPC Service Controls | Identique à `App_GKE`. |
| Redis Cache | Invoice Ninja **nécessite** Redis ; `enable_redis = true` par défaut ; voir [Group: Redis Cache](#redis-cache). |

---

## Lien entre InvoiceNinja GKE et App GKE {#how-invoiceninja-gke-relates-to-app-gke}

`InvoiceNinja GKE` transmet toutes les variables à `App GKE` et ajoute un sous-module `InvoiceNinja Common` qui fournit des valeurs par défaut et une configuration d'application spécifiques à Invoice Ninja. Les principaux effets sont les suivants :

1. **MySQL 8.0 est requis.** L'application Laravel d'Invoice Ninja ne prend en charge que MySQL. La valeur par défaut `database_type` est `"MYSQL_8_0"`.
2. **`DB_CONNECTION=mysql` est injecté automatiquement.** Laravel nécessite cette variable d'environnement pour sélectionner le pilote PDO MySQL.
3. **`TRUSTED_PROXIES` est défini au démarrage.** Défini au démarrage : les équilibreurs de charge de Google, l'adresse depuis laquelle arrivent les requêtes Cloud Run et la propre adresse publique du site. Invoice Ninja voit ainsi l'adresse de chaque visiteur et `https`. Une valeur personnalisée est conservée. Avec `*`, tous les visiteurs compteraient pour un seul : ils partageraient la limite de 15 affichages par minute pour la page de connexion du portail client, et les signatures enregistreraient l'adresse de l'équilibreur de charge.
4. **Les variables de génération de PDF snappdf sont injectées.** `PDF_GENERATOR=snappdf` et `SNAPPDF_EXECUTABLE_PATH=/usr/bin/chromium` sont définies automatiquement. Le conteneur `invoiceninja/invoiceninja:5.14.1-1` intègre Chromium à cet emplacement.
5. **`APP_KEY` est généré automatiquement et stocké dans Secret Manager.** `InvoiceNinja Common` crée la clé de chiffrement Laravel lors du premier apply et l'injecte à l'exécution. Elle n'est jamais écrite dans l'état (state) en clair.
6. **Un bucket GCS `data` est provisionné automatiquement.** `InvoiceNinja Common` fournit une définition de bucket `data` pour le stockage de documents.
7. **Deux jobs d'initialisation s'exécutent lors du premier déploiement.** `db-init` crée le schéma MySQL et l'utilisateur ; `artisan-migrate` exécute les migrations Laravel, y compris les données d'initialisation (seed data). Les deux s'exécutent à chaque apply (`execute_on_apply = true`) afin que les mises à jour de version appliquent automatiquement les modifications de schéma.
8. **Les valeurs par défaut des ressources sont dimensionnées pour Invoice Ninja.** Les valeurs par défaut `cpu_limit` (2 vCPU) et `memory_limit` (2 Gi) prennent en compte la génération de PDF par Chromium. 4 Gi sont recommandés pour les déploiements à fort volume.
9. **Redis est requis et activé par défaut.** Invoice Ninja utilise Redis pour `QUEUE_CONNECTION`, `CACHE_DRIVER` et `SESSION_DRIVER`. Sans Redis, la génération de PDF en arrière-plan et l'envoi d'e-mails bloquent le cycle des requêtes HTTP et échouent en cas de charge concurrente.
10. **L'affinité de session est configurée par défaut sur `"ClientIP"`.** Invoice Ninja utilise des sessions PHP côté serveur. Sans routage persistant (sticky routing), les utilisateurs administrateurs sont déconnectés lors des requêtes acheminées vers un autre pod.

---

## Groupe 1 : Projet et identité {#group-1-project--identity}

Identique à `App_GKE`.

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | — | ID du projet GCP. **Requis.** |
| `region` | `"us-central1"` | Région GCP. Utilisée comme solution de repli lorsque la découverte réseau ne parvient pas à déterminer la région à partir des sous-réseaux VPC existants. |

---

## Groupe 2 : Identité de déploiement {#group-2-deployment-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `"demo"` | Suffixe court ajouté à tous les noms de ressources. |
| `support_users` | `[]` | Adresses e-mail pour les alertes de surveillance et l'accès IAM. |
| `resource_labels` | `{}` | Étiquettes (labels) appliquées à toutes les ressources provisionnées. |

---

## Groupe 3 : Identité de l'application {#group-3-application-identity}

**Valeurs par défaut spécifiques à Invoice Ninja :**

| Variable | Valeur par défaut InvoiceNinja GKE | Valeur par défaut App GKE | Notes |
|---|---|---|---|
| `application_name` | `"invoiceninja"` | `"gkeapp"` | Nom de base pour les ressources GCP et Kubernetes. **Ne pas modifier après le déploiement.** |
| `application_display_name` | `"Invoice Ninja"` | `"App GKE Application"` | Affiché dans l'interface utilisateur de la plateforme et les tableaux de bord. |
| `application_description` | `"Invoice Ninja Invoicing on GKE Autopilot"` | `"App GKE Custom Application…"` | Étiquette descriptive. |
| `application_version` | `"latest"` | `"1.0.0"` | Version à installer. `latest`, ainsi que l'ancienne valeur enregistrée `5`, installent la version testée 5.14.1-1. Vous pouvez également saisir une version 5.x exacte. |
| `display_name` | `"Invoice Ninja"` | *(absent dans App GKE)* | Non utilisé. Définissez `application_display_name`. |
| `description` | `"Invoice Ninja - Open-source invoicing platform on GKE Autopilot"` | *(absent dans App GKE)* | Non utilisé. Définissez `application_description`. |

---

## Groupe 4 : Exécution et mise à l'échelle {#group-4-runtime--scaling}

**Valeurs par défaut et comportement spécifiques à Invoice Ninja :**

| Variable | Valeur par défaut InvoiceNinja GKE | Valeur par défaut App GKE | Notes |
|---|---|---|---|
| `container_port` | `80` | `8080` | Invoice Ninja utilise nginx sur le port 80. Ne modifiez pas cette valeur sauf si votre Dockerfile personnalisé lie nginx à un autre port. |
| `container_resources` | `{ cpu_limit = "2000m", memory_limit = "2Gi" }` | `{ cpu_limit = "1000m", memory_limit = "512Mi" }` | Invoice Ninja nécessite un minimum de 2 vCPU / 2 Gi pour la génération de PDF par Chromium. |
| `cpu_limit` | `"2000m"` | — | Alias abrégé pour `container_resources.cpu_limit`. Transmis à `InvoiceNinja Common`. Utilisé uniquement lors de la première installation : une modification ultérieure n'a aucun effet. |
| `memory_limit` | `"2Gi"` | — | Alias abrégé pour `container_resources.memory_limit`. Minimum 2 Gi pour Chromium. Utilisé uniquement lors de la première installation : une modification ultérieure n'a aucun effet. |
| `min_instance_count` | `1` | `1` | Identique à la valeur par défaut de `App_GKE` — Invoice Ninja est maintenu au chaud. Les démarrages à froid impliquent PHP-FPM + l'initialisation de Laravel + une éventuelle migration. |
| `max_instance_count` | `1` | `3` | Par défaut à 1 : chaque conteneur exécute le planificateur d'Invoice Ninja, de sorte qu'avec plus d'un réplica, les factures récurrentes et les rappels peuvent être traités plusieurs fois. |
| `container_image_source` | `"prebuilt"` | `"custom"` | L'image officielle `invoiceninja/invoiceninja:5.14.1-1` est prête pour la production sans personnalisation. |
| `enable_cloudsql_volume` | `true` | `true` | Sidecar Cloud SQL Auth Proxy requis pour la connexion par socket Unix MySQL. |
| `session_affinity` | `"ClientIP"` | `"None"` | **Important pour Invoice Ninja.** Sans `"ClientIP"`, les administrateurs sont déconnectés lors des requêtes acheminées vers un autre pod, car les sessions PHP ne sont pas partagées entre les réplicas. |
| `timeout_seconds` | `300` | `300` | Augmentez à `600` pour les déploiements à fort volume où la génération de PDF ou les exportations de rapports par lots peuvent prendre plus de temps. |

Les variables `deploy_application`, `container_image`, `container_build_config`, `enable_image_mirroring`, `enable_vertical_pod_autoscaling`, `container_protocol`, `cloudsql_volume_mount_path`, `service_annotations`, `service_labels` et `enable_cloudsql_volume` se comportent comme décrit dans la documentation d'App_GKE.

---

## Groupe 5 : Variables d'environnement et secrets {#group-5-environment-variables--secrets}

**Variables d'environnement injectées automatiquement et spécifiques à Invoice Ninja :**

Les variables suivantes sont injectées automatiquement par `InvoiceNinja Common` et ne doivent pas être définies manuellement dans `environment_variables` :

| Variable | Valeur injectée automatiquement | Objectif |
|---|---|---|
| `APP_ENV` | `"production"` | Mode d'environnement Laravel. |
| `APP_DEBUG` | `"false"` | Désactive la sortie de débogage Laravel. |
| `DB_CONNECTION` | `"mysql"` | Pilote de base de données Laravel. |
| `TRUSTED_PROXIES` | défini au démarrage | Défini au démarrage : les équilibreurs de charge de Google, l'adresse de provenance des requêtes Cloud Run et la propre adresse publique du site. Invoice Ninja voit ainsi l'adresse de chaque visiteur et `https`. Une valeur personnalisée est conservée. |
| `PDF_GENERATOR` | `"snappdf"` | Sélection du moteur de rendu PDF d'Invoice Ninja. |
| `SNAPPDF_EXECUTABLE_PATH` | `"/usr/bin/chromium"` | Chemin d'accès au Chromium intégré dans le conteneur. |
| `MAIL_FROM_NAME` | `var.mail_from_name` | Nom d'affichage de l'expéditeur des e-mails. |
| `MAIL_FROM_ADDRESS` | `var.mail_from_address` | Adresse de l'expéditeur des e-mails. |

**La variable `APP_KEY` est injectée en tant que référence Secret Manager** via `secret_environment_variables`, et non sous forme de variable d'environnement en texte clair. Elle est résolue au démarrage du pod et n'est jamais écrite dans l'état Terraform.

**Variables configurables par l'utilisateur :**

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Variables d'environnement supplémentaires en texte clair injectées dans le pod. À utiliser pour la configuration SMTP : `MAIL_MAILER`, `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`. Les variables principales sont définies automatiquement. |
| `secret_environment_variables` | `{}` | Références Secret Manager. À utiliser pour `MAIL_PASSWORD` et d'autres valeurs sensibles. |
| `secret_rotation_period` | `"2592000s"` | Fréquence de notification de rotation des secrets. Par défaut : 30 jours. |
| `secret_propagation_delay` | `30` | Nombre de secondes à attendre après la création du secret avant le démarrage du pod. Augmentez cette valeur si les déploiements échouent avec des erreurs de secret introuvable. |

**Exemple de configuration SMTP :**

```hcl
environment_variables = {
  MAIL_MAILER   = "smtp"
  MAIL_HOST     = "smtp.mailgun.org"
  MAIL_PORT     = "587"
  MAIL_USERNAME = "postmaster@mg.example.com"
}

secret_environment_variables = {
  MAIL_PASSWORD = "invoiceninja-smtp-password-secret"
}
```

---

## Groupe 6 : Sauvegarde et maintenance {#group-6-backup--maintenance}

**Valeurs par défaut spécifiques à Invoice Ninja :**

| Variable | Valeur par défaut | Notes |
|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Tous les jours à 02:00 UTC. Ajustez pour correspondre à votre objectif de point de récupération (RPO). |
| `backup_retention_days` | `7` | Rétention de 7 jours. Augmentez considérablement pour les données de facturation — de nombreuses juridictions exigent une conservation de 5 à 7 ans des registres de facturation. Minimum recommandé : 90 jours. |

**Importation de sauvegarde :**

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_backup_import` | `false` | Lorsque `true`, exécute un job Kubernetes ponctuel lors du déploiement pour restaurer la sauvegarde spécifiée. **Restaure uniquement dans une base de données vide**, effectuez donc la restauration sur un nouveau site. Sur un site contenant des données, l'importation s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans les logs du job indique la permission ponctuelle qui remplace volontairement les données. |
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site sur lequel vous restaurez : les clés du site qui a généré la sauvegarde. Voir ci-dessous. |
| `backup_source` | `"gcs"` | Conserver à `gcs` : sur GKE, l'importation lit uniquement le bucket de sauvegardes. `gdrive` est refusé lors du plan. |
| `backup_uri` | `""` | Non utilisé. L'importation lit `backup_file` depuis le bucket de sauvegardes géré par le module. |
| `backup_file` | `"backup.sql"` | Nom de fichier d'une sauvegarde située dans le bucket de sauvegardes GCS géré par le module. |
| `backup_format` | `"sql"` | Format du fichier de sauvegarde : `sql`, `tar`, `gz`, `tgz`, `tar.gz`, `zip`, `auto`. |

**Clés après une restauration.** Une partie de ce que cette application conserve est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` l'indique) — `APP_KEY` : les identifiants des passerelles de paiement et les autres champs chiffrés enregistrés dans Invoice Ninja. Elle ne se trouve pas dans une sauvegarde. Chaque sauvegarde consigne son empreinte, et une restauration sur un site doté d'une autre clé s'arrête avant de modifier quoi que ce soit et indique la marche à suivre. Conservez la valeur là où vous gardez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site que vous restaurez lors de son premier déploiement : `restore_data_keys = { APP_KEY = "..." }`. Une clé n'est créée que lors de la génération du secret du site ; sur un site existant, le paramètre ne modifie rien. Détails : le guide App_GKE, section « Clés après une restauration ».

---

## Groupe 7 : CI/CD et intégration GitHub {#group-7-cicd--github-integration}

Identique à `App_GKE`. Variables disponibles : `enable_cicd_trigger`, `github_repository_url`, `github_token`, `github_app_installation_id`, `cicd_trigger_config`, `enable_cloud_deploy`, `cloud_deploy_stages`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et fichiers, et démarre vide : ce que le site contient jusqu'à présent reste où il est et n'est pas copié.

**Cas d'utilisation typique :** `container_image_source = "prebuilt"` est la valeur par défaut. Les déclencheurs CI/CD sont donc particulièrement utiles lors du passage à `"custom"` pour builder une image Invoice Ninja intégrant une configuration spécifique à l'entreprise, des éléments de marque ou des plugins étendus.

---

## Groupe 9 : Politiques de fiabilité {#group-9-reliability-policies}

Identique à `App_GKE`.

Variables disponibles : `enable_pod_disruption_budget` (par défaut `true`), `pdb_min_available` (par défaut `"1"`), `enable_topology_spread` (par défaut `false`), `topology_spread_strict` (par défaut `false`).

> **Remarque :** Avec la valeur par défaut `max_instance_count = 1`, le module ne crée aucun PodDisruptionBudget, car un PDB avec `pdb_min_available = "1"` sur un seul réplica bloquerait indéfiniment les interruptions volontaires. Deux réplicas ou plus permettent une maintenance en continu (rolling), mais chaque conteneur exécutant le planificateur d'Invoice Ninja, les factures récurrentes et les rappels peuvent alors être traités plusieurs fois.

---

## Groupe 10 : Configuration du backend GKE {#group-10-gke-backend-configuration}

**Valeurs par défaut et comportement spécifiques à Invoice Ninja :**

| Variable | Valeur par défaut | Notes |
|---|---|---|
| `service_type` | `"LoadBalancer"` | Expose Invoice Ninja via un équilibreur de charge externe GKE. |
| `workload_type` | `null` | Par défaut à `Deployment`. Définir `stateful_pvc_enabled = true` se résout automatiquement en `StatefulSet`. |
| `session_affinity` | `"ClientIP"` | **Requis pour Invoice Ninja.** Les sessions PHP sont stockées par pod. Sans `"ClientIP"`, les administrateurs sont déconnectés lors des requêtes acheminées vers un autre réplica. |
| `namespace_name` | `""` | Généré automatiquement à partir de `application_name` et `tenant_id` lorsqu'il est vide. |
| `gke_cluster_name` | `""` | Laisser vide pour découvrir automatiquement un cluster géré par Services_GCP. |
| `deployment_timeout` | `1800` | Délai d'expiration du déploiement (rollout) de 30 minutes. Invoice Ninja peut nécessiter un temps supplémentaire lors des migrations initiales sur de grandes bases de données. |
| `enable_network_segmentation` | `false` | Définissez `true` pour créer des ressources Kubernetes NetworkPolicy limitant le trafic entre pods. |
| `termination_grace_period_seconds` | `30` | Kubernetes attend 30 secondes après SIGTERM avant de forcer SIGKILL. Augmentez à `60` si Invoice Ninja a besoin de temps pour terminer le traitement des requêtes de génération de PDF en cours. |

---

## Groupe 11 : Jobs et tâches planifiées {#group-11-jobs--scheduled-tasks}

**Jobs d'initialisation par défaut d'Invoice Ninja :**

`InvoiceNinja Common` fournit automatiquement deux jobs :

| Job | Image | Objectif | Exécuté à chaque apply |
|---|---|---|---|
| `db-init` | `mysql:8.0-debian` | Crée la base de données MySQL et l'utilisateur avec le bon jeu de caractères et les privilèges appropriés | Oui |
| `artisan-migrate` | `invoiceninja/invoiceninja:5.14.1-1` | Exécute `php artisan migrate --force` et `php artisan db:seed --force` pour appliquer le schéma et charger les données initiales | Oui |

`artisan-migrate` dépend de `db-init` et s'exécute une fois que ce dernier est terminé. L'exécution à chaque apply est intentionnelle — les mises à niveau de version d'Invoice Ninja incluent des migrations de base de données qui doivent être appliquées lorsque `application_version` est incrémenté.

Les jobs que vous ajoutez s'exécutent parallèlement à ceux intégrés ; un job portant le même nom remplace celui intégré.

Les **CronJobs** sont disponibles et se comportent comme décrit dans la documentation de App_GKE. Les champs de CronJob utilisent la sémantique des CronJobs Kubernetes (`restart_policy`, `concurrency_policy`, `failed_jobs_history_limit`, `successful_jobs_history_limit`, `starting_deadline_seconds`, `suspend`) plutôt que les champs de style Cloud Run.

Des **services additionnels** (conteneurs sidecar) sont également disponibles via `additional_services`.

---

## Groupe 13 : Observabilité et santé {#group-13-observability--health}

**Valeurs par défaut des sondes spécifiques à Invoice Ninja :**

L'initialisation PHP-FPM d'Invoice Ninja, le démarrage de Laravel et la migration de la base de données au premier démarrage font de cette application une application lente à démarrer. Les valeurs par défaut des sondes de santé sont ajustées en conséquence.

`InvoiceNinja_GKE` déclare **deux** jeux de variables de sonde, mais un seul atteint réellement la spécification du pod Kubernetes :

- **`startup_probe` / `liveness_probe`** — ce sont elles qui contrôlent la véritable sonde K8s. `main.tf` fusionne inconditionnellement un objet codé en dur dans `application_config`, supplantant tout ce que `Invoice Ninja Common` fournit :

  | Variable | Valeur |
  |---|---|
  | `startup_probe` | `{ enabled=true, type="HTTP", path="/", initial_delay_seconds=90, timeout_seconds=10, period_seconds=15, failure_threshold=20 }` |
  | `liveness_probe` | `{ enabled=true, type="HTTP", path="/", initial_delay_seconds=120, timeout_seconds=10, period_seconds=30, failure_threshold=3 }` |

  Invoice Ninja n'a pas d'endpoint de santé dédié ; la page `/login` renvoyant le code HTTP 200 (une fois que PHP-FPM/nginx sont actifs) sert de signal de disponibilité (readiness). 20 × 15s = 300s de tolérance supplémentaire après le délai initial de 90s permettent d'absorber les migrations du premier démarrage.

- **`startup_probe_config` / `health_check_config`** — déclarées avec des valeurs par défaut **TCP** (leur propre description en explique la raison : le composant `/` d'Invoice Ninja redirige parfois en 302 vers `https://<app_url>/`, et une sonde kubelet HTTP qui suit la redirection atteint `https://<pod-ip>:443` sans qu'aucun service n'écoute, provoquant un faux échec). **Cependant, l'analyse du câblage montre que ces deux variables ne sont jamais lues par le chemin de sonde K8s effectif de `App_GKE` pour ce module** — la substitution codée en dur `startup_probe`/`liveness_probe` ci-dessus l'emporte toujours. Considérez-les actuellement comme inactives pour GKE ; ne comptez pas sur leur modification pour altérer le type de sonde déployé.

| Variable | Valeur par défaut |
|---|---|
| `startup_probe_config` | `{ enabled=true, type="TCP", path="/", initial_delay_seconds=90, timeout_seconds=10, period_seconds=15, failure_threshold=20 }` |
| `health_check_config` | `{ enabled=true, type="TCP", path="/", initial_delay_seconds=120, timeout_seconds=10, period_seconds=30, failure_threshold=3 }` |

**`uptime_check_config` :** Par défaut à `{ enabled = false, path = "/" }` — les tests de disponibilité sont **désactivés par défaut** dans la variante GKE. Activez-les explicitement pour la surveillance en production.

| Variable | Valeur par défaut | Description |
|---|---|---|
| `uptime_check_config` | `{ enabled=false, path="/" }` | Test de disponibilité Cloud Monitoring depuis des emplacements de sondes mondiaux. À activer pour la production. |
| `alert_policies` | `[]` | Politiques d'alerte sur métriques Cloud Monitoring personnalisées. |

---

## Groupe 14 : Quota de ressources {#group-14-resource-quota}

Identique à `App_GKE`.

Variables disponibles : `enable_resource_quota`, `quota_cpu_requests`, `quota_cpu_limits`, `quota_memory_requests`, `quota_memory_limits`, `quota_max_pods`, `quota_max_services`, `quota_max_pvcs`.

> **Critique :** `quota_memory_requests` et `quota_memory_limits` doivent utiliser des suffixes d'unités binaires (`Gi`, `Mi`) lorsqu'elles sont définies. Les nombres entiers bruts sont traités comme des octets par Kubernetes et empêchent la planification de tous les pods.

---

## Group 16: Storage — NFS {#group-16-storage--nfs}

**Valeurs par défaut spécifiques à Invoice Ninja :**

| Variable | Valeur par défaut | Notes |
|---|---|---|
| `enable_nfs` | `true` | NFS est activé par défaut. Invoice Ninja écrit les documents téléchargés, les logos de clients et les PDF générés sur le système de fichiers du conteneur. Sans NFS, les fichiers sont isolés par pod et perdus lors d'un redémarrage ou d'un replanification de pod. |
| `nfs_mount_path` | `"/var/www/app/public/storage"` | Chemin du conteneur où le volume NFS est monté. |
| `nfs_volume_name` | `"nfs-data-volume"` | Nom du volume Kubernetes pour le montage NFS. |
| `nfs_instance_name` | `""` | Nom d'une VM GCE NFS existante. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Nom de base pour la VM NFS intégrée (inline). L'identifiant de déploiement y est ajouté. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

---

## Group 17: Storage — GCS {#group-17-storage--gcs}

`InvoiceNinja Common` provisionne automatiquement un bucket GCS `data` en plus de tous les buckets définis dans `storage_buckets`. Vous n'avez pas besoin de le définir manuellement.

| Bucket | `name_suffix` | Objectif |
|---|---|---|
| Auto-provisionné | `data` | Stockage des documents Invoice Ninja (fichiers téléchargés, logos, PDF générés) |

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Définissez `false` pour ignorer la création du bucket GCS. |
| `storage_buckets` | `[{ name_suffix = "data" }]` | Buckets GCS supplémentaires à provisionner. |
| `gcs_volumes` | `[]` | Buckets GCS à monter via le pilote CSI GCS Fuse. |
| `manage_storage_kms_iam` | `false` | Crée une clé KMS CMEK et active CMEK sur tous les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | Crée une clé KMS Artifact Registry pour le chiffrement des images au repos. |

---

## Groupe 18 : Configuration de la base de données {#group-18-database-configuration}

**Valeurs par défaut et restrictions spécifiques à Invoice Ninja :**

| Variable | Valeur par défaut InvoiceNinja GKE | Valeur par défaut App GKE | Notes |
|---|---|---|---|
| `database_type` | `"MYSQL_8_0"` | `"POSTGRES"` | **Invoice Ninja requiert MySQL 8.0.** Ne modifiez pas — le pilote PDO d'Invoice Ninja est exclusivement compatible avec MySQL. |
| `application_database_name` | `"invoiceninja"` | `"gkeappdb"` | Nom de la base de données MySQL. **Immuable après le premier déploiement** — toute modification recrée la base de données et détruit toutes les données de facturation. |
| `application_database_user` | `"invoiceninja"` | `"gkeappuser"` | Utilisateur applicatif MySQL. **Immuable après le premier déploiement.** |
| `db_name` | `"invoiceninja"` | *(absent dans App GKE)* | Non utilisé. Définissez `application_database_name`. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"invoiceninja"` | *(absent dans App GKE)* | Non utilisé. Définissez `application_database_user`. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | `32` | Plage : 16 à 64 caractères. |

**Découverte d'instances Cloud SQL :**

| Variable | Valeur par défaut | Description |
|---|---|---|
| `sql_instance_name` | `""` | Nom d'une instance Cloud SQL existante. Laissez vide pour une découverte automatique. |
| `sql_instance_base_name` | `"app-sql"` | Nom de base pour l'instance Cloud SQL intégrée (inline). L'identifiant de déploiement y est ajouté. |

**Rotation automatique des mots de passe :**

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_auto_password_rotation` | `false` | Déploie un CronJob et un déclencheur Eventarc pour la rotation automatisée des mots de passe. |
| `rotation_propagation_delay_sec` | `90` | Secondes à attendre après la rotation avant de redémarrer les pods. |

---

## Groupe 19 : Domaine personnalisé et adresse IP statique {#group-19-custom-domain--static-ip}

Identique à `App_GKE`.

> **Remarque sur la configuration d'URL d'Invoice Ninja :** Invoice Ninja stocke l'URL de son application dans la base de données lors de la configuration initiale. Lors de l'utilisation d'un domaine personnalisé, la variable d'environnement `APP_URL` doit être définie sur l'URL du domaine avant le premier démarrage. Configurez-la via `environment_variables` :
>
> ```hcl
> environment_variables = {
>   APP_URL = "https://invoices.example.com"
> }
> ```
>
> Invoice Ninja utilise `APP_URL` pour générer des liens dans les factures envoyées et les e-mails du portail client. Une configuration d'URL incorrecte provoque des liens rompus dans les documents destinés aux clients.

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionne une ressource Ingress Kubernetes pour les noms d'hôtes de `application_domains`. Activé par défaut. |
| `application_domains` | `[]` | Noms de domaine personnalisés. Le DNS doit pointer vers l'IP de l'équilibreur de charge après le déploiement. |
| `reserve_static_ip` | `true` | Provisionne une IP externe statique globale pour un mappage DNS stable. |
| `static_ip_name` | `""` | Nom de l'IP réservée. Généré automatiquement lorsqu'il est laissé vide. |
| `network_tags` | `["nfsserver"]` | Tags réseau appliqués aux nœuds GKE. Le tag `nfsserver` est requis pour les règles de pare-feu NFS lorsque `enable_nfs = true`. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les tags de ses machines. |

## Groupe 20 : Identity-Aware Proxy (IAP) {#group-20-identity-aware-proxy-iap}

Lorsque `enable_iap = true`, IAP exige une authentification d'identité Google avant que les utilisateurs ne puissent accéder à Invoice Ninja. Utile pour restreindre le système de facturation aux employés authentifiés.

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Active IAP sur l'équilibreur de charge. |
| `iap_authorized_users` | `[]` | Utilisateurs individuels ou comptes de service. Format : `'user:email@example.com'`. |
| `iap_authorized_groups` | `[]` | Groupes Google. Format : `'group:name@example.com'`. |
| `iap_oauth_client_id` | `""` | ID client OAuth 2.0. Requis lorsque `enable_iap = true`. |
| `iap_oauth_client_secret` | `""` | Secret client OAuth 2.0. Sensible. |
| `iap_support_email` | `""` | E-mail de support affiché sur l'écran de consentement OAuth. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

> Une personne autorisée à accéder à une application avec IAP passe également la connexion Google des autres applications avec IAP dans le même projet :
> n'en prévoyez qu'une par projet, ou les mêmes personnes dans toutes. Plus de détails dans [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

---

## Group 21: Cloud Armor WAF & CDN {#group-21-cloud-armor-waf--cdn}

| Variable | Valeur par défaut | Notes |
|---|---|---|
| `enable_cloud_armor` | `false` | Attache une règle WAF Cloud Armor au backend de l'Ingress GKE. |
| `admin_ip_ranges` | `[]` | Plages CIDR autorisées par les règles WAF Cloud Armor. |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Nom de la règle de sécurité Cloud Armor à attacher. |
| `enable_cdn` | `false` | Achemine le trafic via l'API Gateway en vue de la préparation de Cloud CDN. Remarque : après le déploiement, le CDN doit être activé sur le service de backend hors bande via `gcloud compute backend-services update --enable-cdn`. Cloud CDN et IAP sont mutuellement exclusifs sur la même Gateway. Nécessite `enable_custom_domain = true`. |

---

## Cache Redis {#redis-cache}

Redis est **requis pour les déploiements de production d'Invoice Ninja** et est activé par défaut. Invoice Ninja utilise Redis pour trois rôles essentiels :

- **`QUEUE_CONNECTION=redis`** — Génération de PDF en arrière-plan, envoi d'e-mails et traitement des webhooks. Sans Redis, ces opérations bloquent le cycle des requêtes HTTP et provoquent des délais d'expiration (timeouts) sous une charge concurrente.
- **`CACHE_DRIVER=redis`** — Mise en cache au niveau de l'application pour les paramètres de l'entreprise, les données des clients et les calculs de taxes.
- **`SESSION_DRIVER=redis`** — Stockage des sessions. Combiné avec `session_affinity = "ClientIP"`, cela permet aux sessions administrateur de survivre aux redémarrages de pods (puisque les données de session résident dans Redis et non sur le pod).

> **Remarque :** Dans `InvoiceNinja GKE`, les variables Redis se trouvent dans le **groupe 15**.

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | Active Redis pour la file d'attente, le cache et la session. **Requis pour la production.** À désactiver uniquement dans les environnements de développement où le traitement des jobs en arrière-plan n'est pas nécessaire. |
| `redis_host` | `""` (par défaut, l'IP du serveur NFS) | Nom d'hôte ou adresse IP du serveur Redis. Laissez vide pour utiliser l'adresse IP du serveur NFS découverte automatiquement. Remplacez par une instance Memorystore pour Redis pour la fiabilité en production. Exemple : `"10.128.0.10"`. |
| `redis_port` | `"6379"` | Chaîne du port TCP Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification (AUTH) Redis. Masqué dans les plans et les journaux, mais une copie peut être stockée dans l'état Terraform. À définir pour les instances Memorystore avec AUTH activé. |

**Validation de la connectivité Redis :**

```bash
# List Memorystore Redis instances (if using dedicated Memorystore)
gcloud redis instances list \
  --region=REGION \
  --project=PROJECT_ID \
  --format="table(name,host,port,state,memorySizeGb,authEnabled)"

# Confirm Redis environment variables are set in the Invoice Ninja pod
kubectl exec -n NAMESPACE POD_NAME -- env | grep -iE "redis|queue|cache|session"

# Test Redis TCP connectivity from inside the pod
kubectl exec -n NAMESPACE POD_NAME -- \
  nc -zv REDIS_HOST 6379

# Check that Invoice Ninja queues are processing (look for queue worker logs)
kubectl logs -n NAMESPACE -l app=invoiceninja --tail=50 | grep -i queue
```

---

## Groupe 22 : VPC Service Controls {#group-22-vpc-service-controls}

Identique à `App_GKE`.

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Applique le périmètre VPC-SC autour des appels d'API GCP. Nécessite un périmètre existant. |
| `vpc_cidr_ranges` | `[]` | Plages CIDR des sous-réseaux VPC pour le niveau d'accès VPC-SC. Découvertes automatiquement si vides. |
| `vpc_sc_dry_run` | `true` | Enregistre les violations dans les journaux sans bloquer. Définissez `false` pour appliquer. |
| `organization_id` | `""` | ID de l'organisation GCP. Découvert automatiquement à partir du projet. Requis pour les projets imbriqués dans des dossiers. |
| `enable_audit_logging` | `false` | Active les journaux d'audit Cloud détaillés DATA_READ, DATA_WRITE et ADMIN_READ. |

---

## Group 23: Invoice Ninja Application Settings {#group-23-invoice-ninja-application-settings}

Ces variables sont spécifiques à Invoice Ninja et ne sont pas présentes dans `App_GKE`.

| Variable | Valeur par défaut | Description |
|---|---|---|
| `invoiceninja_admin_email` | `"admin@example.com"` | Adresse e-mail de l'administrateur. Utilisée pour la connexion et les notifications système. Remplacez-la par une vraie adresse avant la mise en service. |
| `mail_from_name` | `"Invoice Ninja"` | Nom d'affichage utilisé comme expéditeur sur les e-mails sortants d'Invoice Ninja (envoi de factures, confirmations de paiement, devis). |
| `mail_from_address` | `"ninja@example.com"` | Adresse e-mail utilisée comme expéditeur. Doit correspondre à un domaine d'envoi vérifié pour assurer la délivrabilité. |

---

## Charges de travail avec état {#stateful-workloads}

Pour les déploiements où un stockage persistant par pod est requis en plus du NFS (par exemple, chaque pod met en cache localement les PDF générés avant de les charger), Invoice Ninja GKE prend en charge le mode StatefulSet.

La définition de `stateful_pvc_enabled = true` résout automatiquement `workload_type` en `"StatefulSet"`. Ne définissez pas `workload_type = "Deployment"` en même temps que `stateful_pvc_enabled = true` — cela échouera lors de la phase de plan.

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` | Active les modèles de PVC dans le StatefulSet. Sélectionne automatiquement StatefulSet lorsque `true`. |
| `stateful_pvc_size` | `"10Gi"` | Stockage par réplica de pod. Le stockage temporaire des PDF d'Invoice Ninja peut croître rapidement ; prévoyez 20 à 50 Gio pour les déploiements actifs. La taille des PVC peut être augmentée mais pas réduite. |
| `stateful_pvc_mount_path` | `"/data"` | Chemin du conteneur pour le PVC par pod. |
| `stateful_pvc_storage_class` | `"standard-rwo"` | StorageClass Kubernetes. `"standard-rwo"` (Balanced PD, ReadWriteOnce) est la valeur par défaut de GKE Autopilot. |
| `stateful_headless_service` | `null` | Crée un Service sans tête (headless) pour un DNS de pod stable. À définir lorsque les pods Invoice Ninja nécessitent la découverte de pairs. |
| `stateful_pod_management_policy` | `null` | `"OrderedReady"` ou `"Parallel"`. Par défaut : `"OrderedReady"`. |
| `stateful_update_strategy` | `null` | `"RollingUpdate"` ou `"OnDelete"`. Par défaut : `"RollingUpdate"`. |

---

## Sorties du module {#module-outputs}

`InvoiceNinja GKE` expose les sorties suivantes :

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `service_url` | URL du service. |
| `service_external_ip` | Adresse IP externe de l'équilibreur de charge. |
| `project_id` | ID du projet GCP. |
| `deployment_id` | Suffixe d'ID de déploiement. |
| `namespace` | Espace de noms Kubernetes. |
| `database_instance_name` | Nom de l'instance Cloud SQL MySQL. |
| `database_name` | Nom de la base de données de l'application. |
| `database_user` | Nom de l'utilisateur de la base de données de l'application. |
| `database_password_secret` | Nom du secret Secret Manager pour le mot de passe de la base de données. |
| `storage_buckets` | Buckets de stockage GCS créés. |
| `container_image` | Image de conteneur utilisée pour le déploiement. |
| `cicd_enabled` | Indique si le pipeline CI/CD est activé. |
| `github_repository_url` | URL du dépôt GitHub connecté pour la CI/CD. |
| `kubernetes_ready` | `true` lorsque l'adresse de terminaison (endpoint) du cluster GKE est accessible et que toutes les ressources Kubernetes sont déployées. `false` lors du premier apply d'un nouveau cluster intégré (inline) — relancez apply pour terminer le déploiement. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (connectez-vous avec invoiceninja_admin_email, par défaut admin@example.com). |

---

## Explorer avec la console GCP {#exploring-with-the-gcp-console}

**GKE Workloads**
- Accédez à **Kubernetes Engine** → **Workloads** (Charges de travail).
- Filtrez par l'espace de noms Invoice Ninja (généré automatiquement sous le nom `invoiceninja-<deployment-id>` lorsque `namespace_name` est vide).
- Le déploiement (Deployment) ou StatefulSet pour `invoiceninja` indique le nombre actuel de pods en cours d'exécution, l'état du déploiement (rollout) et l'image du conteneur.
- Cliquez sur le nom de la charge de travail pour afficher les conditions des pods, les événements et l'utilisation des ressources. Surveillez les événements `OOMKilled` sous 2 Gio de mémoire — ils indiquent que la génération de PDF par Chromium atteint les limites de mémoire.

**GKE Services & Ingress**
- Accédez à **Kubernetes Engine** → **Services & Ingress**.
- Recherchez le service `invoiceninja` (de type `LoadBalancer` par défaut). Notez l'adresse IP externe — il s'agit du point de terminaison public d'Invoice Ninja.
- Si `enable_custom_domain = true`, recherchez la ressource Ingress et vérifiez que l'état du certificat SSL affiche `ACTIVE`.

**GKE Workload Pods**
- Accédez à **Kubernetes Engine** → **Workloads** → sélectionnez la charge de travail `invoiceninja` → **Managed pods**.
- Cliquez sur n'importe quel pod pour consulter ses journaux, ses variables d'environnement (non secrètes), ses montages de volumes et ses limites de ressources.
- L'onglet **Logs** diffuse les journaux d'accès PHP-FPM, les journaux de l'application Laravel et les journaux d'accès nginx. Recherchez les erreurs fatales PHP, les échecs de connexion aux files d'attente et les rapports de plantage de Chromium.

**Kubernetes Jobs (Initialisation)**
- Accédez à **Kubernetes Engine** → **Jobs** (ou **Workloads** filtré sur Jobs).
- Filtrez par l'espace de noms Invoice Ninja.
- Recherchez les jobs `db-init` et `artisan-migrate`. Leur statut indique `Complete` après un déploiement réussi ou `Failed` si l'initialisation a rencontré une erreur.
- Cliquez sur un job pour consulter son historique d'exécution, les journaux des pods et les codes de sortie. La sortie de migration Artisan est la plus utile pour déboguer les problèmes liés au schéma après des mises à niveau de version.

**Cloud SQL**
- Accédez à **SQL** → sélectionnez l'instance MySQL 8.0.
- **Vue d'ensemble** (Overview) : surveillez l'utilisation du processeur, de la mémoire et du stockage. Les fonctionnalités de reporting d'Invoice Ninja effectuent de nombreuses lectures — surveillez les IOPS en lecture sous la charge d'exportations par lots.
- **Onglet Connexions** (Connections tab) : affichez les connexions actives. Chaque pod GKE doté de `enable_cloudsql_volume = true` gère les connexions via le sidecar Auth Proxy.
- **Bases de données** (Databases) : vérifiez que la base de données `invoiceninja` existe.
- **Opérations** (Operations) : affichez les opérations CREATE, ALTER et DROP récentes provenant du job `artisan-migrate`.

**Secret Manager**
- Accédez à **Security** → **Secret Manager**.
- Recherchez les secrets Invoice Ninja (préfixés par le préfixe de ressource de déploiement) :
  - Secret du mot de passe de la base de données
  - Secret du mot de passe root de la base de données
  - Secret `APP_KEY` (clé de chiffrement Laravel)
- Vérifiez que tous les secrets possèdent une dernière version `ENABLED`. Une version `DISABLED` ou `DESTROYED` provoque l'échec du démarrage des pods Invoice Ninja avec une erreur Kubernetes `CreateContainerConfigError`.

**Monitoring**
- Accédez à **Monitoring** → **Metrics Explorer**.
- Sélectionnez la métrique `kubernetes.io/container/memory/used_bytes` filtrée sur l'espace de noms Invoice Ninja. Surveillez la pression sur la mémoire lors de la génération de PDF.
- Accédez à **Monitoring** → **Uptime checks** pour consulter l'état de disponibilité (si `uptime_check_config.enabled = true`).
- Accédez à **Monitoring** → **Alerting** pour les règles d'alerte configurées.

---

## Exploration avec gcloud {#exploring-with-gcloud}

Utilisez ces commandes pour inspecter et dépanner le déploiement GKE d'Invoice Ninja. Remplacez `PROJECT_ID`, `CLUSTER_NAME`, `REGION`, `NAMESPACE` et `SERVICE_NAME` par vos valeurs réelles (consultez [App_GKE](App_GKE.md#finding-your-sites-names)).

**Inspecter le cluster GKE et les charges de travail**
```bash
# List GKE clusters in the project
gcloud container clusters list \
  --project=PROJECT_ID \
  --format="table(name,location,status,currentMasterVersion,currentNodeVersion)"

# Get credentials for the cluster
gcloud container clusters get-credentials CLUSTER_NAME \
  --region=REGION \
  --project=PROJECT_ID

# List all pods in the Invoice Ninja namespace
kubectl get pods -n NAMESPACE \
  -o wide \
  --sort-by='.status.startTime'

# Describe the Invoice Ninja deployment
kubectl describe deployment SERVICE_NAME -n NAMESPACE

# View resource usage per pod
kubectl top pods -n NAMESPACE
```

**Afficher et filtrer les logs des pods**
```bash
# Stream Invoice Ninja application logs
kubectl logs -n NAMESPACE \
  -l app=invoiceninja \
  --tail=100 \
  --follow

# Filter for PHP errors
kubectl logs -n NAMESPACE \
  -l app=invoiceninja \
  --tail=200 | grep -iE "error|exception|fatal|warning"

# Filter for PDF generation events
kubectl logs -n NAMESPACE \
  -l app=invoiceninja \
  --tail=200 | grep -iE "pdf|snappdf|chromium|chrome"

# Filter for queue processing events
kubectl logs -n NAMESPACE \
  -l app=invoiceninja \
  --tail=200 | grep -iE "queue|job|dispatch"
```

**Inspecter les jobs d'initialisation**
```bash
# List all jobs in the namespace
kubectl get jobs -n NAMESPACE \
  -o wide \
  --sort-by='.metadata.creationTimestamp'

# Describe the artisan-migrate job
kubectl describe job SERVICE_NAME-artisan-migrate -n NAMESPACE

# Get logs from the artisan-migrate pod (useful for debugging migration errors)
MIGRATE_POD=$(kubectl get pods -n NAMESPACE \
  -l job-name=SERVICE_NAME-artisan-migrate \
  -o jsonpath='{.items[-1].metadata.name}')
kubectl logs -n NAMESPACE $MIGRATE_POD

# Get logs from db-init
DBINIT_POD=$(kubectl get pods -n NAMESPACE \
  -l job-name=SERVICE_NAME-db-init \
  -o jsonpath='{.items[-1].metadata.name}')
kubectl logs -n NAMESPACE $DBINIT_POD
```

**Inspecter les Services Kubernetes et l'Ingress**
```bash
# Get the external IP of the Invoice Ninja LoadBalancer service
kubectl get service -n NAMESPACE SERVICE_NAME \
  -o jsonpath='{.status.loadBalancer.ingress[0].ip}'

# List all services in the namespace
kubectl get services -n NAMESPACE \
  -o wide

# The Gateway and its routes (if custom domain is enabled)
kubectl get gateway,httproute -n NAMESPACE
kubectl describe gateway -n NAMESPACE
```

**Inspecter le Horizontal Pod Autoscaler**
```bash
# Get HPA status for Invoice Ninja
kubectl get hpa -n NAMESPACE

# Describe HPA with current metrics and scaling targets
kubectl describe hpa SERVICE_NAME -n NAMESPACE
```

**Inspecter Cloud SQL**
```bash
# List Cloud SQL instances
gcloud sql instances list \
  --project=PROJECT_ID \
  --format="table(name,databaseVersion,state,ipAddresses[0].ipAddress)"

# Check active connections
gcloud sql instances describe INSTANCE_NAME \
  --project=PROJECT_ID \
  --format="json(name,state,settings.ipConfiguration,serverCaCert)"

# List databases
gcloud sql databases list \
  --instance=INSTANCE_NAME \
  --project=PROJECT_ID

# List users
gcloud sql users list \
  --instance=INSTANCE_NAME \
  --project=PROJECT_ID \
  --format="table(name,host,passwordPolicy.status)"
```

**Inspecter Secret Manager**
```bash
# List Invoice Ninja secrets
gcloud secrets list \
  --project=PROJECT_ID \
  --filter="name~invoiceninja" \
  --format="table(name,replication.automatic,createTime)"

# Check APP_KEY secret versions
gcloud secrets versions list APP_KEY_SECRET_NAME \
  --project=PROJECT_ID \
  --format="table(name,state,createTime)"

# Verify the secret is accessible (tests IAM permissions)
gcloud secrets versions access latest \
  --secret=APP_KEY_SECRET_NAME \
  --project=PROJECT_ID \
  --format=json | head -c 20
```

**Inspecter Memorystore Redis (si vous utilisez une instance dédiée)**
```bash
# List Redis instances
gcloud redis instances list \
  --region=REGION \
  --project=PROJECT_ID \
  --format="table(name,host,port,state,memorySizeGb,authEnabled)"

# Describe the Redis instance
gcloud redis instances describe REDIS_INSTANCE_NAME \
  --region=REGION \
  --project=PROJECT_ID

# Test Redis connectivity from inside a running pod
kubectl exec -n NAMESPACE \
  $(kubectl get pods -n NAMESPACE -l app=invoiceninja -o jsonpath='{.items[0].metadata.name}') \
  -- nc -zv REDIS_HOST 6379
```

**Inspecter le stockage GCS**
```bash
# List storage buckets for this deployment
gcloud storage ls --project=PROJECT_ID | grep invoiceninja

# List objects in the data bucket
gcloud storage ls gs://BUCKET_NAME/

# Check bucket IAM
gcloud storage buckets get-iam-policy gs://BUCKET_NAME

# View lifecycle rules
gcloud storage buckets describe gs://BUCKET_NAME \
  --format="json(lifecycle)"
```

**Vérifier la surveillance et les alertes**
```bash
# List uptime checks
gcloud monitoring uptime list-configs \
  --project=PROJECT_ID \
  --format="table(displayName,monitoredResource.labels.host,period,timeout)"

# List alert policies
gcloud alpha monitoring policies list \
  --project=PROJECT_ID \
  --format="table(displayName,enabled,conditions[0].conditionThreshold.filter)"
```

---

## Pièges de configuration et valeurs par défaut judicieuses {#configuration-pitfalls--sensible-defaults}

> Niveaux de risque : **Critique** (perte de données, panne totale, faille de sécurité) — **Élevé** (service indisponible ou dégradation significative) — **Moyen** (fonctionnalité dégradée ou coût accru) — **Faible** (impact mineur).

| Variable | Valeur par défaut | Risque | Conséquence d'une valeur incorrecte |
|---|---|---|---|
| `project_id` | _(requis)_ | **Critique** | Aucune valeur par défaut — le déploiement échoue immédiatement. |
| `database_type` | `"MYSQL_8_0"` | **Critique** | Invoice Ninja exige exclusivement MySQL. Définir `POSTGRES` entraîne l'échec de l'application au démarrage avec une erreur de pilote PDO. Le module GKE configure automatiquement les identifiants MySQL — un type de base de données inadapté rompt toute l'injection d'identifiants. |
| `application_database_name` | `"invoiceninja"` | **Critique** | Immuable après le premier déploiement. Modifier cette valeur amène Terraform à recréer la base de données, détruisant toutes les données de factures, de clients et de paiements. |
| `application_database_user` | `"invoiceninja"` | **Critique** | Immuable après le premier déploiement. Modifier cette valeur recrée l'utilisateur MySQL, invalide les identifiants et rompt la connexion de l'application. |
| `enable_redis` | `true` | **Critique** | Invoice Ninja EXIGE Redis pour le traitement des files d'attente en arrière-plan. Sans Redis, la génération de PDF et l'envoi d'e-mails sont synchrones — ils bloquent les requêtes HTTP, provoquent des délais d'attente (timeouts) côté client et échouent en cas de charge simultanée. La livraison des factures devient aléatoire. |
| `redis_host` | `""` | **Élevé** | Résolution automatique vers l'IP du serveur NFS. Si NFS est désactivé et qu'aucun `redis_host` explicite n'est défini, Invoice Ninja ne peut pas se connecter à son backend de file d'attente au démarrage. Les pods démarrent mais les jobs de file d'attente échouent silencieusement. |
| `enable_nfs` | `true` | **Élevé** | Invoice Ninja écrit les documents importés, les logos clients et les données mises en cache sur le système de fichiers du conteneur. Sans NFS, le répertoire `/var/www/app/public/storage` est isolé par pod — le contenu importé sur un pod est invisible pour les autres et perdu lors du redémarrage du pod. |
| `session_affinity` | `"ClientIP"` | **Élevé** | Invoice Ninja utilise des sessions PHP côté serveur stockées dans Redis. Sans `"ClientIP"`, les requêtes d'administration peuvent être acheminées vers un pod sans le contexte de session actif, déconnectant les utilisateurs en plein milieu de leur session. Conservez toujours `"ClientIP"` pour tout déploiement à plusieurs réplicas. |
| `container_resources.memory_limit` | `"2Gi"` | **Élevé** | En deçà de 1 Gi, Chromium est arrêté par l'OOM Killer lors de la génération de PDF, renvoyant des PDF vides ou corrompus aux clients. Les environnements de facturation actifs avec des rendus PDF simultanés nécessitent 4 Gi. |
| `invoiceninja_admin_email` | `"admin@example.com"` | **Moyen** | Le paramètre fictif par défaut doit être remplacé par une vraie adresse. L'administrateur ne peut pas recevoir de notifications système ni effectuer de procédures de réinitialisation de mot de passe avec une adresse e-mail fictive. |
| `mail_from_address` | `"ninja@example.com"` | **Élevé** | Les e-mails de facturation provenant d'un domaine non vérifié sont rejetés par les serveurs de messagerie des clients ou marqués comme spam. Configurez un domaine d'expédition vérifié avant d'envoyer des factures aux clients. |
| `backup_retention_days` | `7` | **Moyen** | Gravement insuffisant pour les données de facturation. De nombreuses juridictions exigent une conservation de 5 à 7 ans des registres de facturation. Augmentez à 90 jours minimum ; prévoyez 365 jours ou plus pour la conformité. |
| `pdb_min_available` | `"1"` | **Moyen** | Avec le paramètre par défaut `max_instance_count = 1`, aucun PDB n'est créé et le réplica unique est redémarré lors des mises à niveau des nœuds. Avec 2 réplicas ou plus, le PDB permet une maintenance sans interruption (rolling maintenance), mais chaque conteneur exécute le planificateur (scheduler) d'Invoice Ninja, de sorte que les factures récurrentes et les rappels peuvent être traités plus d'une fois. |
| `startup_probe` initial_delay_seconds | `90` | **Élevé** | Invoice Ninja exécute l'amorçage PHP et d'éventuelles migrations au premier démarrage. Une réduction en deçà de 60 amène Kubernetes à redémarrer le pod avant qu'Invoice Ninja ne soit prêt, créant une boucle de redémarrage avec un backoff progressif. |
| `enable_cloud_armor` | `false` | **Moyen** | Sans Cloud Armor, le panneau d'administration d'Invoice Ninja (`/`) n'est protégé que par l'authentification au niveau de l'application. Le trafic des bots et les attaques par bourrage d'identifiants (credential stuffing) contre le formulaire de connexion sont fréquents. Activez cette option pour tout déploiement accessible au public. |
| `quota_memory_requests` / `quota_memory_limits` | `""` | **Critique** (spécifique à GKE) | Doit utiliser des suffixes binaires (`Gi`, `Mi`) lorsqu'ils sont définis. Les nombres entiers bruts sont traités comme des octets, empêchant la planification de tous les pods et provoquant une panne de déploiement totale. |
| `enable_topology_spread` | `false` | **Moyen** | Sans répartition par topologie, tous les réplicas risquent de se retrouver dans la même zone GKE. Une panne de zone met hors service l'ensemble du déploiement Invoice Ninja. S'applique uniquement avec `min_instance_count > 1`, qui exécute également plusieurs planificateurs. |
| `APP_URL env var` | _(non défini par défaut)_ | **Moyen** | Si Invoice Ninja s'initialise sans un `APP_URL` correct, tous les liens des factures envoyées et des e-mails du portail client font référence à `localhost` ou à une URL incorrecte. Définissez `APP_URL` dans `environment_variables` avant le premier démarrage. |

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : InvoiceNinja sur GKE Autopilot](../labs/InvoiceNinja_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Invoice Ninja sur Google Cloud Run](InvoiceNinja_CloudRun.md) — la même application sur Cloud Run, pour lorsque vous avez besoin de l'autre cible de déploiement.
- [Module de configuration partagée commune d'InvoiceNinja](InvoiceNinja_Common.md) — la configuration partagée par les deux cibles de déploiement.
