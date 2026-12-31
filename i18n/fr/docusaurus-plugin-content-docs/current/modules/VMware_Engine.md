---
title: "Google Cloud VMware Engine"
description: "Configuration reference for the VMware Engine RAD module on Google Cloud — variables, architecture, networking, and day-2 operations."
---

<!-- translated-from: docs/modules/VMware_Engine.md @ ce7fdd13 sha256:cd76eeb8ca0c -->

# Google Cloud VMware Engine {#google-cloud-vmware-engine}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/VMware_Engine.png" alt="Google Cloud VMware Engine" style={{maxWidth: "100%", borderRadius: "8px"}} />

Google Cloud VMware Engine (GCVE) exécute la pile logicielle complète VMware Software-Defined Data Center (SDDC) — vSphere, vSAN, NSX-T et HCX — sur du matériel bare-metal dédié et géré par Google. C'est la solution idéale et éprouvée en entreprise pour transférer (lift-and-shift) des charges de travail VMware existantes vers Google Cloud sans refactoring : les mêmes outils vCenter, NSX-T et HCX que vous utilisez sur site fonctionnent sans modification, tout en bénéficiant d'un accès natif aux services Google Cloud.

Il s'agit d'un module **autonome** (standalone) — il ne repose pas sur un socle partagé. Il provisionne un environnement GCVE de bout en bout en un seul déploiement : un réseau VMware Engine, un cloud privé (le SDDC proprement dit), un peering VPC VMware Engine vers un VPC Google Cloud, une stratégie de réseau pour l'accès Internet et aux adresses IP externes, des règles de pare-feu par défaut et un jump host Windows Server 2022 pour accéder aux consoles vCenter, NSX-T et HCX. Il réinitialise et affiche également les identifiants de l'utilisateur de solution vCenter afin que vous puissiez immédiatement enregistrer des outils de migration ou vous connecter.

Ce guide se concentre sur les services cloud utilisés par le module ainsi que sur la manière de les explorer et de les exploiter depuis la Google Cloud Console et la ligne de commande.

---

## 1. Vue d'ensemble {#1-overview}

Le module assemble VMware Engine et quelques ressources Compute et IAM complémentaires :

| Capacité | Service Google Cloud | Remarques |
|---|---|---|
| SDDC VMware | Cloud privé VMware Engine | vCenter, vSAN, NSX-T et HCX sur des nœuds bare-metal ; `TIME_LIMITED` (évaluation 1 nœud) ou `STANDARD` (production 3 nœuds et plus) |
| Infrastructure réseau gérée | Réseau VMware Engine | Global, de type `STANDARD` ; prend en charge le cloud privé et achemine les routes de peering |
| Connectivité VPC | Peering VPC VMware Engine | Relie le réseau VMware Engine à un VPC Google Cloud, avec importation/exportation de routes personnalisées |
| Internet et IP externe | Stratégie de réseau VMware Engine | Contrôle l'accès Internet sortant et l'attribution d'IP publiques pour les VM de charge de travail via le CIDR des services de périphérie (edge services) |
| Poste de travail d'accès | Compute Engine (Windows Server 2022) | Jump host sur le VPC pair pour un accès par navigateur/RDP aux consoles de gestion |
| Réseau pair et pare-feu | VPC Compute Engine + règles de pare-feu | VPC en mode automatique plus règles allow-internal/ssh/rdp/icmp/http |
| Accès vCenter | Identifiants vCenter VMware Engine | Réinitialisation et récupération du mot de passe de l'utilisateur de solution après le provisioning |

**Points importants à connaître :**

- **Le provisioning est lent par conception.** Google doit allouer et configurer les serveurs bare-metal avant d'installer le logiciel SDDC. Un cloud privé à un seul nœud `TIME_LIMITED` prend généralement entre **30 et 90 minutes** pour atteindre l'état `ACTIVE` ; les clouds privés `STANDARD` (3 nœuds ou plus) prennent plus de temps, jusqu'à environ **2 heures**. La ressource de cloud privé dispose de délais d'attente (timeouts) de 180 minutes pour la création, la mise à jour et la suppression. Par conséquent, un provisioning dépassant trois heures échoue lors de l'apply par expiration du délai (timeout) plutôt que de continuer à attendre. Le déploiement semble « se figer » pendant cette fenêtre, ce qui est normal ; ne l'interrompez pas.
- **Un nœud VMware Engine coûte cher.** GCVE facture par nœud bare-metal et un seul nœud représente un coût horaire substantiel. Utilisez `TIME_LIMITED` (un seul nœud) pour les labs et les démonstrations, et supprimez rapidement l'environnement une fois votre travail terminé.
- **Les consoles de gestion sont privées.** vCenter, NSX-T et HCX ne sont accessibles que depuis l'intérieur du réseau VMware Engine ou d'un VPC pair — jamais directement depuis l'Internet public. Le jump host existe précisément pour combler cet écart.
- **Les identifiants vCenter sont réinitialisés, mais pas stockés.** Une fois le cloud privé `ACTIVE`, le module réinitialise le mot de passe de l'utilisateur de solution vCenter et affiche les nouveaux identifiants dans les journaux de déploiement. Ils ne sont **pas** exposés en tant que sortie (output) Terraform ; récupérez-les dans les journaux ou réexécutez la commande describe (voir la section §2.E).
- **Le CIDR de gestion est immuable.** `management_cidr` ne peut plus être modifié une fois le cloud privé créé. Choisissez-le avec soin afin qu'il ne chevauche pas le VPC pair ou le CIDR des services de périphérie.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT`, `REGION` et `ZONE` sont définies et que vous êtes authentifié avec une identité disposant de `roles/owner` (ou des rôles d'administrateur VMware Engine et Compute). Les noms de ressources suivent le modèle `altostrat-<deployment-id>-*` ; les ID exacts s'affichent dans les [Sorties](#5-outputs).

### A. VMware Engine private cloud {#a-vmware-engine-private-cloud}

Le cloud privé correspond au SDDC lui-même — vCenter, vSAN, NSX-T et HCX s'exécutant sur les nœuds bare-metal du cluster de gestion. Il est créé dans une **zone** (`ZONE`), utilise le CIDR immuable `management_cidr` pour les appliances de gestion et exécute le type et le nombre de nœuds sélectionnés.

- **Console :** VMware Engine → Resources → Private clouds → sélectionnez le cloud pour consulter l'état, le récapitulatif de vCenter/NSX-T/HCX, les clusters et les sous-réseaux.
- **CLI :**
  ```bash
  gcloud vmware private-clouds list --location "$ZONE" --project "$PROJECT"
  gcloud vmware private-clouds describe <private-cloud-name> \
    --location "$ZONE" --project "$PROJECT" \
    --format="yaml(state, vcenter, nsx, hcx, managementCluster)"
  # Wait for ACTIVE — provisioning can take 30 min to several hours:
  gcloud vmware private-clouds describe <private-cloud-name> \
    --location "$ZONE" --project "$PROJECT" --format="value(state)"
  ```

### B. VMware Engine network & VPC peering {#b-vmware-engine-network--vpc-peering}

Le **réseau VMware Engine** est une infrastructure mondiale gérée par Google (distincte d'un VPC normal — elle n'apparaît pas dans la console VPC) qui soutient le cloud privé. Le module l'associe par peering à un **VPC pair** Google Cloud afin que le jump host puisse joindre les appliances de gestion et que les segments de charge de travail NSX-T soient annoncés à Google Cloud. L'importation et l'exportation de routes personnalisées sont activées, de sorte que les segments créés dans NSX-T se propagent automatiquement.

- **Console :** VMware Engine → Network → VMware Engine networks ; VMware Engine → Network → Peering. Le VPC pair et ses routes apparaissent sous VPC network.
- **CLI :**
  ```bash
  gcloud vmware networks list --location global --project "$PROJECT"
  gcloud vmware network-peerings list --location global --project "$PROJECT" \
    --format="table(name, state)"
  # Routes exported from GCVE into the peer VPC:
  gcloud compute routes list --project "$PROJECT" \
    --format="table(name, network, destRange, priority)"
  ```

Le peering n'atteint l'état `ACTIVE` qu'une fois le cloud privé entièrement provisionné — l'état `CREATING`/`INACTIVE` pendant la fenêtre de provisioning est normal.

### C. VMware Engine network policy {#c-vmware-engine-network-policy}

La stratégie de réseau (network policy) détermine, au niveau du réseau, si les VM de charge de travail du cloud privé peuvent accéder à Internet et si NSX-T peut allouer des adresses IP externes (publiques) pour la traduction d'adresses réseau (NAT). Ces deux aspects sont contrôlés via le **CIDR des services de périphérie** et sont activés par défaut. La politique s'applique au niveau de la **région** (`REGION`).

> GCVE n'autorise qu'**une seule** stratégie de réseau par réseau VMware Engine. Une politique résiduelle issue d'une exécution en échec bloque toute nouvelle création avec l'erreur `Resource for the given network already exists` — répertoriez et supprimez l'élément orphelin, puis relancez le déploiement.

- **Console :** VMware Engine → Network → Network policies.
- **CLI :**
  ```bash
  gcloud vmware network-policies list --location "$REGION" --project "$PROJECT" \
    --format="table(name, internetAccess.enabled, externalIp.enabled, edgeServicesCidr)"
  # Remove an orphaned policy from a prior failed deploy:
  gcloud vmware network-policies delete <policy-name> \
    --location "$REGION" --project "$PROJECT" --quiet
  ```

### D. Jump host (Compute Engine) {#d-jump-host-compute-engine}

Une instance Windows Server 2022 sur le VPC pair sert de poste de travail pour l'accès à toutes les consoles. Elle est dotée de la balise `jump-host`, reçoit une adresse IP externe éphémère pour le RDP et se voit attribuer la portée `cloud-platform` afin que `gcloud` fonctionne depuis la session. Le RDP (3389), le SSH (22), HTTP/HTTPS (ports 80/443 vers les instances portant la balise `jump-host`), l'ICMP et le trafic interne sont ouverts par les règles de pare-feu par défaut.

- **Console :** Compute Engine → VM instances → sélectionnez le jump host. Utilisez **Set Windows password** pour générer des identifiants Windows (le module ne les définit pas).
- **CLI :**
  ```bash
  gcloud compute instances list --filter="name~jump-host" --project "$PROJECT" \
    --format="table(name, zone, status, networkInterfaces[0].accessConfigs[0].natIP)"
  # Generate a Windows password for RDP:
  gcloud compute reset-windows-password <jump-host-name> \
    --zone "$ZONE" --project "$PROJECT"
  ```

Connectez-vous ensuite en RDP à l'adresse `<external-ip>:3389` avec le nom d'utilisateur et le mot de passe générés. Sur macOS, utilisez **Windows App** (`brew install --cask windows-app`) ; sur Linux, utilisez `xfreerdp /u:<user> /p:<pass> /v:<ip>:3389 /dynamic-resolution`.

### E. vCenter access {#e-vcenter-access}

vCenter, NSX-T et HCX exposent chacun un nom de domaine complet (FQDN) interne (indiqué dans les [Sorties](#5-outputs)) accessible uniquement depuis le jump host ou un autre hôte du VPC pair. Pour vous connecter, vous avez besoin des identifiants de l'utilisateur de solution, que le module réinitialise et affiche dans les journaux de déploiement une fois le cloud privé à l'état `ACTIVE`.

- **Console :** VMware Engine → Private clouds → sélectionnez le cloud → liens de gestion vSphere / NSX-T / HCX et affichage des identifiants.
- **CLI :**
  ```bash
  # Retrieve current vCenter solution-user credentials:
  gcloud vmware private-clouds vcenter credentials describe \
    --private-cloud=<private-cloud-name> --username=<solution-user> \
    --location "$ZONE" --project "$PROJECT"
  # Reset them (re-run if they have expired):
  gcloud vmware private-clouds vcenter credentials reset \
    --private-cloud=<private-cloud-name> --username=<solution-user> \
    --location "$ZONE" --project "$PROJECT" --no-async
  # NSX-T credentials:
  gcloud vmware private-clouds nsx credentials describe \
    --private-cloud=<private-cloud-name> \
    --location "$ZONE" --project "$PROJECT"
  ```

Depuis le navigateur du jump host, ouvrez `https://<vcenter-fqdn>` (ou le FQDN NSX-T / HCX), acceptez le certificat auto-signé et connectez-vous.

---

## 3. Comportement {#3-behaviour}

**Ce qui est provisionné lors de l'apply.** Par ordre de dépendance : les API requises sont activées (`vmwareengine`, `vmmigration`, `compute`, `cloudresourcemanager`, `iam`, `iamcredentials`) ; l'agent du service de migration de VM se voit attribuer `roles/iam.serviceAccountUser` (afin que Migrate to Virtual Machines puisse agir en tant que comptes de service de projet) ; le réseau mondial VMware Engine est créé ; le cloud privé est provisionné (l'étape la plus longue) ; le VPC pair et ses règles de pare-feu sont créés ; le peering VPC est établi entre le réseau VMware Engine et le VPC pair ; la stratégie de réseau est appliquée ; le jump host Windows est déployé ; et enfin, les identifiants vCenter sont réinitialisés et récupérés.

**Accès à vCenter.** Générez un mot de passe Windows pour le jump host, connectez-vous en RDP, puis accédez aux FQDN vCenter/NSX-T/HCX indiqués dans les [Sorties](#5-outputs). Utilisez les identifiants de l'utilisateur de solution trouvés dans les journaux de déploiement (ou réexécutez la commande describe de la section §2.E). Les consoles ne sont pas accessibles depuis l'extérieur du VPC pair.

**Configuration du peering.** Le peering est créé avec l'importation et l'exportation de routes personnalisées activées, de sorte que les segments NSX-T définis à l'intérieur du cloud privé sont automatiquement annoncés au VPC pair et vice versa. Le peering dépend du cloud privé et n'atteint l'état `ACTIVE` qu'une fois le cloud actif.

**La réinitialisation des identifiants est conditionnelle et idempotente.** La réinitialisation ne s'exécute qu'une fois que le cloud privé signale l'état `ACTIVE` ; s'il est encore en cours de provisioning, l'étape est ignorée avec des instructions pour exécuter la réinitialisation manuellement plus tard. La réinitialisation ne se relance que lorsque le cloud privé est recréé. Les identifiants sont affichés dans les journaux de déploiement, et non stockés en tant que sortie.

**Comportement lors du nettoyage (teardown).** La suppression supprime les ressources gérées dans le bon ordre — la stratégie de réseau et le peering sont supprimés avant le réseau VMware Engine, et le cloud privé est supprimé en respectant son délai d'expiration de 180 minutes. **La suppression du cloud privé est irréversible et détruit toutes les VM ainsi que l'ensemble des données qu'il contient** ; effectuez d'abord une migration ou une sauvegarde des charges de travail. La suppression est également lente (la libération du matériel bare-metal prend du temps). L'activation des API est conservée lors de la suppression (`disable_on_destroy = false`), de sorte que les API VMware Engine et Compute du projet ne sont pas désactivées.

**Remarques sur l'exécution.** Les clouds privés `TIME_LIMITED` sont des environnements d'évaluation à un seul nœud — Google les récupère après la période d'évaluation, emportant toutes les VM avec eux ; utilisez `STANDARD` pour tout ce qui doit persister. La disponibilité des types de nœuds dépend de la zone. Le paramètre `management_cidr` est fixe à la création ; le modifier nécessite de détruire et de recréer le cloud.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement de la même manière que sur la plateforme de déploiement.

### Group 1 — Project & Location {#group-1--project--location}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible ; il doit déjà exister et l'identité effectuant le déploiement doit détenir les rôles que le script de préparation de RAD accorde, ou Owner. |
| `tenant_id` | `demo` | Identifiant de locataire (tenant) (1 à 20 lettres minuscules, chiffres, tirets). Déclaré uniquement pour la cohérence de la plateforme — ce module n'y fait référence dans aucun nom de ressource. |
| `region` | `us-west2` | Région du cloud privé et de la stratégie de réseau. |
| `zone` | `us-west2-a` | Zone du cloud privé et du jump host. Doit se situer au sein de `region`. |

### Group 4 — Private Cloud {#group-4--private-cloud}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `management_cidr` | `172.20.1.0/24` | CIDR du cluster de gestion (vCenter, NSX-T, HCX, ESXi). **Immuable après la création.** Ne doit pas chevaucher le VPC pair ou `edge_services_cidr`. |
| `private_cloud_type` | `TIME_LIMITED` | `TIME_LIMITED` (évaluation à un seul nœud, pour les labs/démos) ou `STANDARD` (production, minimum 3 nœuds). |
| `node_type_id` | `standard-72` | Type de nœud VMware Engine. Utilisez le format d'API abrégé (`standard-72`), et non le libellé de l'interface utilisateur (`ve1-standard-72`). La disponibilité dépend de la zone. |
| `node_count` | `1` | Nombre de nœuds dans le cluster de gestion. Utilisez `1` pour `TIME_LIMITED` ; `STANDARD` requiert au moins `3`. |

### Group 5 — Network Peering {#group-5--network-peering}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_vpc` | `true` | Crée le VPC pair. Définissez `false` pour réutiliser un VPC existant portant le nom attendu. |

### Group 6 — Network Policy {#group-6--network-policy}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `edge_services_cidr` | `10.11.3.0/26` | CIDR `/26` pour les services de périphérie VMware Engine (trafic entrant/sortant Internet). Ne doit pas chevaucher `management_cidr` ni les sous-réseaux du VPC pair. |
| `enable_internet_access` | `true` | Autorise le trafic Internet sortant depuis les VM de charge de travail via le CIDR des services de périphérie. |
| `enable_external_ip` | `true` | Autorise l'attribution d'adresses IP externes (publiques) pour les VM de charge de travail. |

### Group 7 — Firewall Rules {#group-7--firewall-rules}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_default_firewall_rules` | `true` | Crée les quatre règles par défaut (allow-internal, allow-ssh, allow-rdp, allow-icmp) sur le VPC pair. Définissez `false` si elles existent déjà. |
| `internal_traffic_cidr` | `10.128.0.0/9` | Plage source pour la règle allow-internal. Correspond à la plage de sous-réseau par défaut en mode automatique ; à modifier pour les VPC en mode personnalisé. |

### Group 8 — Jump Host {#group-8--jump-host}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_jump_host` | `true` | Déploie le jump host Windows Server 2022 pour un accès RDP à vCenter/NSX-T/HCX. |
| `jump_host_machine_type` | `e2-medium` | Type de machine pour le jump host. |
| `jump_host_boot_disk_size_gb` | `50` | Taille du disque de démarrage en Go (50 Go minimum recommandés pour Windows Server 2022). |
| `jump_host_subnetwork` | `""` | Lien complet (self-link) ou nom du sous-réseau pour la carte réseau (NIC) du jump host. Requis pour les VPC en mode personnalisé ; laissez vide pour effectuer une sélection automatique par région. |

### Group 9 — vCenter Credentials {#group-9--vcenter-credentials}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `reset_vcenter_credentials` | `true` | Réinitialise et récupère les identifiants de l'utilisateur de solution vCenter après le provisioning. Nécessite `gcloud` dans l'exécuteur de déploiement. |
| `vcenter_solution_user` | `solution-user-01@gve.local` | Compte de l'utilisateur de solution dont le mot de passe est réinitialisé. Utilisé pour accéder à vCenter et enregistrer les outils de migration. |

---

## 5. Sorties {#5-outputs}

| Sortie | Description |
|---|---|
| `deployment_id` | Suffixe de déploiement utilisé dans tous les noms de ressources `altostrat-<id>-*`. |
| `project_id` | Projet GCP dans lequel résideront les ressources. |
| `vmware_engine_network_id` | ID de ressource complet du réseau VMware Engine. |
| `private_cloud_id` | ID de ressource complet du cloud privé. |
| `vcenter_fqdn` | FQDN du serveur vCenter — à ouvrir depuis le navigateur du jump host pour accéder à vSphere Client. |
| `nsx_fqdn` | FQDN du gestionnaire NSX-T — à ouvrir depuis le navigateur du jump host pour accéder à la console NSX-T. |
| `hcx_fqdn` | FQDN du gestionnaire HCX. |
| `network_peering_state` | État actuel du peering VPC (`ACTIVE` une fois le cloud privé entièrement provisionné). |
| `network_policy_id` | ID de ressource complet de la stratégie de réseau VMware Engine. |

> Les identifiants de l'utilisateur de solution vCenter ne constituent **pas** une sortie. Récupérez-les dans les journaux de déploiement ou à l'aide de `gcloud vmware private-clouds vcenter credentials describe` (voir la section §2.E).

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `private_cloud_type` + `node_count` | `TIME_LIMITED`+`1` ou `STANDARD`+`3` | Critique | Les paires non concordantes sont rejetées par l'API : `TIME_LIMITED` requiert exactement 1 nœud, et `STANDARD` au moins 3. L'apply échoue après une longue tentative de provisioning. |
| `private_cloud_type` | `TIME_LIMITED` pour les labs | Élevé (coût) | Chaque nœud bare-metal est facturé à un taux horaire élevé. `STANDARD` avec 3 nœuds multiplie ce coût ; à n'utiliser que pour les charges de travail qui doivent persister. |
| `management_cidr` | défini une fois, sans chevauchement | Critique | Immuable après la création. Un CIDR erroné ou en chevauchement impose une destruction/recréation complète (plusieurs heures) et entraîne la perte de toutes les VM. |
| `edge_services_cidr` | non chevauchant avec `/26` | Élevé | Un chevauchement avec `management_cidr` ou les sous-réseaux du VPC pair est rejeté à la création ; la stratégie de réseau ne peut pas s'appliquer. |
| `node_type_id` | `standard-72` (format API) | Élevé | L'utilisation du libellé de l'interface utilisateur `ve1-standard-72`, ou d'un type de nœud indisponible dans la zone cible, provoque une erreur d'API critique lors de la création du cloud privé. |
| `region` / `zone` | zone au sein de la région | Élevé | Le cloud privé est créé dans `zone` et la stratégie de réseau dans `region` ; une paire incohérente entraîne l'échec de la création de la politique. |
| `deployment_id` | défini une fois | Critique | Le modifier après le déploiement renomme chaque ressource, ce qui force la recréation du cloud privé (plusieurs heures) et détruit toutes les VM. |
| `reset_vcenter_credentials` | `true` (avec gcloud disponible) | Moyen | Sans `gcloud` dans l'exécuteur, la réinitialisation est ignorée ; vous devez réinitialiser les identifiants manuellement avant de vous connecter à vCenter. |
| Identifiants vCenter | récupérer rapidement depuis les journaux | Moyen | Ils sont affichés dans les journaux mais ne sont pas stockés en tant que sortie, et le mot de passe de l'utilisateur de solution expire ; réexécutez la réinitialisation pour le renouveler. |
| Accès à la console | uniquement via le jump host | Moyen | Les FQDN vCenter/NSX-T/HCX se résolvent en des adresses IP privées accessibles uniquement depuis le VPC pair. Un accès direct depuis un poste de travail expire (timeout). |
| `create_vpc = false` | uniquement avec un VPC existant correspondant | Élevé | Les règles de pare-feu et le peering font référence au nom de VPC calculé `altostrat-<id>-vpc` ; si aucun VPC de ce type n'existe, ces ressources échouent. |
| `enable_internet_access` / `enable_external_ip` | `false` pour les clouds isolés | Moyen | Les deux ont pour valeur par défaut `true`, de sorte que les VM de charge de travail peuvent accéder à Internet et recevoir des adresses IP publiques par défaut ; à désactiver pour un environnement totalement isolé. |
| Calendrier de nettoyage | laisser le temps nécessaire, sauvegarder d'abord | Critique | La suppression du cloud privé est irréversible et détruit toutes les VM/données, et la libération du matériel bare-metal est lente — ne l'interrompez pas. |

---

Pour en savoir plus sur les concepts de services et approfondir les opérations, consultez la [documentation GCVE](https://cloud.google.com/vmware-engine/docs/overview) ainsi que le guide pratique [VMware Engine Lab Guide](https://docs.radmodules.dev/docs/labs/VMware_Engine).
