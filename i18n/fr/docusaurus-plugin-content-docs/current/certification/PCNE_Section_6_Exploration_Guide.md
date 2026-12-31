---
title: "Préparation PCNE Section 6 : Sécurité des réseaux cloud"
description: "Préparez-vous à la section 6 de l'examen Professional Cloud Network Engineer (PCNE) — sécurité des réseaux cloud — grâce aux labs pratiques RAD sur Google Cloud."
---

<!-- translated-from: docs/certification/PCNE_Section_6_Exploration_Guide.md @ 2ea88681 sha256:c42be07c3199 -->

# Guide de préparation à la certification PCNE : Section 6 — Configuration, mise en œuvre et gestion d'une solution de sécurité réseau cloud (~13 % de l'examen) {#pcne-certification-preparation-guide-section-6--configuring-implementing-and-managing-a-cloud-network-security-solution-13-of-the-exam}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-training/certification/pcne_section6.png" alt="PCNE Certification Preparation Guide: Section 6 — Configuring, implementing and managing a cloud network security solution (~13% of the exam)" style={{maxWidth: "100%", borderRadius: "8px"}} />

La sécurité réseau est le point fort de RAD dans cet examen, juste après le réseau GKE. Les deux moteurs de déploiement construisent une stratégie de type production avec une règle **Cloud Armor** (règles OWASP préconfigurées, Adaptive Protection, bannissement basé sur le débit), le VPC de la plateforme met en œuvre une **micro-segmentation pare-feu basée sur des tags**, et **Cloud NAT** gère tout le trafic de sortie vers Internet pour les charges de travail privées. Les politiques Cloud NGFW, Secure Web Proxy, les NVA, le mirroring de paquets (packet mirroring) et l'intégration de la sécurité réseau sont uniquement à étudier. Déployez le profil **Global Edge** pour la section 6.1 et le profil **VPC Foundation** pour les sections 6.2 à 6.4. Modules exercés : `App_CloudRun`, `App_GKE`, `Services_GCP`.

---

## 6.1 Configuration des politiques Google Cloud Armor {#61-configuring-google-cloud-armor-policies}

> ⏱ ~60 min · 💰 Politique Cloud Armor + frais par requête · ⚙️ Prérequis : profil Global Edge (`enable_cloud_armor = true`)

**Pourquoi l'examen aborde ce sujet** — Les questions sur Cloud Armor testent la logique des règles (priorité, expressions WAF préconfigurées, CEL personnalisé), la distinction entre politique de périphérie (edge policy) et politique de backend (backend policy), la limitation du débit (`throttle` vs `rate_based_ban`), Adaptive Protection contre les attaques DDoS de couche 7, la protection avancée contre les DDoS réseau, la gestion des bots et Google Threat Intelligence.

**Comment RAD l'implémente** — Les deux moteurs créent la même structure de politique Cloud Armor vérifiée :

| Priorité | Règle | Action |
|---|---|---|
| 100 | Liste blanche `admin_ip_ranges` | `allow` (ignore les règles WAF) |
| 1000–1003 | `evaluatePreconfiguredExpr('sqli-v33-stable')`, `xss-v33-stable`, `lfi-v33-stable`, `rce-v33-stable` | `deny(403)` |
| 2000 | Bannissement basé sur le débit : 500 requêtes/60 s par IP, dépassement → `deny(429)`, bannissement de 300 s | Bannissement basé sur le débit |
| 2147483647 | `*` par défaut | `allow` |

Ainsi qu'Adaptive Protection avec la défense DDoS de couche 7 activée. Le rattachement diffère selon le moteur : App_CloudRun applique la politique de sécurité sur le service de backend et **force le trafic entrant sur `internal-and-cloud-load-balancing`** afin qu'un accès direct à `*.run.app` ne puisse pas contourner le WAF ; App_GKE se rattache via la politique de sécurité par défaut du `GCPBackendPolicy` et accepte également une politique gérée en externe via `cloud_armor_policy_name` (par défaut `default-waf-policy`) lorsque `enable_cloud_armor = false`. La règle d'autorisation `admin_ip_ranges` (priorité 100) est désormais présente dans les **deux** politiques ; sur Cloud Run, cette même variable alimente *en outre* les niveaux d'accès VPC-SC. Les deux moteurs se comportent désormais de la même manière sur ce point : aucun ne requiert de domaine pour Cloud Armor — App_CloudRun dérive un certificat `<ip-dashed>.nip.io` et la Gateway d'App_GKE en dérive un `<ip>.nip.io`.

**Essayer par vous-même**

1. Lisez la politique déployée et associez-la au tableau :

   ```bash
   gcloud compute security-policies describe <service>-waf-policy \
     --format="yaml(rules[].priority,rules[].action,rules[].match,adaptiveProtectionConfig)"
   ```

2. Déclenchez le WAF et le limiteur de débit :

   ```bash
   # SQLi probe → expect 403
   curl -s -o /dev/null -w "%{http_code}\n" "https://<domain>/?q=1%27%20OR%20%271%27=%271"
   # Burst past 500 req/min → expect 429s, then a 300 s ban
   for i in $(seq 1 600); do curl -s -o /dev/null -w "%{http_code} " "https://<domain>/"; done | tr ' ' '\n' | sort | uniq -c
   ```

3. Inspectez l'application dans **Console > Network Security > Cloud Armor policies > (policy) > Logs**, ou :

   ```bash
   gcloud logging read 'resource.type="http_load_balancer" AND jsonPayload.enforcedSecurityPolicy.name!=""' \
     --limit=5 --format="table(httpRequest.status,jsonPayload.enforcedSecurityPolicy.outcome,jsonPayload.enforcedSecurityPolicy.priority)"
   ```

4. Vous savez que cela a fonctionné lorsque les logs de la sonde SQLi affichent `outcome: DENY, priority: 1000` et que le pic de trafic passe de requêtes réussies à des codes 429.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Le trafic administrateur légitime provenant du bureau déclenche continuellement la règle XSS sur l'application GKE. Comment corriger cela sans affaiblir la protection pour tout le monde ?</summary>

A : Renseignez `admin_ip_ranges` — le module insère une règle `allow` avec la priorité 100, qui est évaluée *avant* les règles WAF (un nombre plus petit indique une priorité plus haute). C'est également la réponse standard pour Cloud Armor : une règle d'autorisation ciblée placée au-dessus de la règle de blocage. Les deux moteurs insèrent désormais cette règle ; sur Cloud Run, la même variable alimente également les niveaux d'accès VPC-SC. L'équivalent manuel est `gcloud compute security-policies rules create 100 --security-policy=<service>-waf-policy --src-ip-ranges=<office-cidr> --action=allow`.
</details>

<details>
<summary>Q2 : Dans quel cas avez-vous besoin d'une politique de sécurité de *périphérie* (edge) plutôt que de la politique de backend utilisée par RAD ?</summary>

A : Les politiques de périphérie sont évaluées à la périphérie du réseau Google avant le cache, ce qui leur permet de filtrer les requêtes servies depuis le cache de Cloud CDN et de protéger les buckets de backend (GCS). Les politiques de backend (le type utilisé par RAD) sont évaluées uniquement en cas de non-correspondance (cache miss) ou pour le trafic n'utilisant pas CDN. « Bloquer le pays X pour le contenu mis en cache » → politique de périphérie.
</details>

<details>
<summary>Q3 : Pourquoi l'activation de Cloud Armor sur App_CloudRun modifie-t-elle le paramètre d'entrée (ingress) du service ?</summary>

A : Cloud Armor s'applique uniquement au trafic qui traverse l'équilibreur de charge. L'URL Cloud Run par défaut (`*.run.app`) permettrait de le contourner, c'est pourquoi le module force les connexions entrantes sur `internal-and-cloud-load-balancing` — le contrôle complémentaire standard exigé à l'examen. La même logique apparaît sous la forme « utiliser `internal-and-cloud-load-balancing` + LB » chaque fois que le WAF, le CDN ou IAP sur un LB ne doit pas pouvoir être contourné.
</details>

**Au-delà des modules** — Étudiez : la règle d'inclusion de fichiers distants (`rfi-v33-stable`) — l'examen liste les attaques SQLi, XSS et RFI, et la politique de RAD couvre SQLi, XSS, LFI et RCE mais pas RFI ; la **protection avancée contre les DDoS réseau** (politiques de sécurité de périphérie réseau pour les équilibreurs de charge réseau en mode transparent (passthrough), le transfert de protocoles (protocol forwarding) et les VM dotées d'IP publiques — Cloud Armor Enterprise) ; les variantes de limitation de débit (étranglement [throttle] vs bannissement basé sur le débit de RAD ; options d'application sur une clé autres que l'IP — en-tête HTTP, cookie, XFF-IP), les *niveaux de sensibilité* des règles préconfigurées et les champs d'exclusion (`evaluatePreconfiguredWaf('sqli-v33-stable', {'sensitivity': 1})`), la gestion des bots avec les jetons d'action reCAPTCHA et les actions de redirection, les expressions Google Threat Intelligence (`evaluateThreatIntelligence('iplist-known-malicious-ips')`), ainsi que les *modèles granulaires* d'Adaptive Protection + le déploiement automatique de règles (RAD active la détection ; le tri des règles suggérées est manuel).

**⚠️ Piège d'examen** — La priorité de règle 0 est la *plus élevée* ; la règle par défaut se trouve à 2147483647. Une conception de type « tout interdire puis autoriser » qui place le refus à un numéro faible bloque tout — placez vos autorisations au-dessus (numériquement en dessous) du refus.

---

## 6.2 Configuration et gestion des politiques NGFW et des règles de pare-feu VPC {#62-configuring-and-managing-ngfw-policies-and-vpc-firewall-rules}

> ⏱ ~45 min · 💰 Aucun coût supplémentaire (les points de terminaison NGFW Enterprise auraient un coût, mais ne sont pas créés) · ⚙️ Prérequis : profil VPC Foundation ; lab réseau GKE pour la couche NetworkPolicy

**Pourquoi l'examen aborde ce sujet** — L'examen distingue désormais les *règles* de pare-feu VPC classiques des *politiques* NGFW (Cloud Firewall) — hiérarchiques, globales et régionales — ainsi que l'utilisation de tags par rapport aux comptes de service comme cibles, l'inspection de couche 7 dans NGFW Enterprise, la journalisation des règles et la stratégie de micro-segmentation.

**Comment RAD l'implémente** — Uniquement des règles de pare-feu VPC classiques par réseau, mais avec un schéma de micro-segmentation exemplaire dans le réseau Services_GCP :

- **Accès aux services ciblés par tags** : les règles ciblent le tag `nfsserver` (TCP 111/2049/6379, UDP 2049), le tag `redisserver` (TCP 6379), et les tags `httpserver`/`webserver` (TCP 80/443/8080/8443). Le modèle de VM NFS porte les tags `nfsserver` et `redisserver`.
- **Stratégie de plages sources** : les autorisations intra-VPC sont limitées aux ensembles de CIDR internes calculés (sous-réseaux + plages de base GKE lorsque GKE est activé), et non à 0.0.0.0/0 ; les règles NFS autonomes utilisent les trois super-plages RFC 1918.
- **Affinement des tags sources** : le parcours intégré va plus loin — les autorisations d'entrée pour NFS/Redis sont limitées au tag source `app-nfs-client-<suffix>`, le tag porté par les interfaces d'accès VPC direct de Cloud Run, de sorte que seule cette charge de travail accède au serveur de fichiers.
- **Autorisations de plages spéciales** : `35.235.240.0/20` (transfert TCP IAP) pour SSH, `130.211.0.0/22` + `35.191.0.0/16` pour les sondes de santé.
- **Couche supérieure** : micro-segmentation Kubernetes NetworkPolicy via `enable_network_segmentation` (section 2.4) et règles Est-Ouest d'Istio multicluster (TCP 15012/15017/15443) lorsque `gke_cluster_count > 1`.

App_GKE ne crée intentionnellement aucune règle de pare-feu — les contrôleurs de Gateway et d'équilibreur de charge (LoadBalancer) approvisionnent automatiquement leurs propres règles de pare-feu LB, et les nœuds Autopilot ne peuvent pas porter de tags personnalisés (une règle HTTP basée sur des tags y serait donc inutile). Pas de politiques hiérarchiques, pas de politiques de pare-feu réseau, pas de journalisation des règles.

**Essayer par vous-même**

1. Associez chaque règle à son rôle de segmentation :

   ```bash
   gcloud compute firewall-rules list --filter="network~vpc-network" \
     --format="table(name,sourceRanges.list(),sourceTags.list(),targetTags.list(),allowed[].map().firewall_rule().list())"
   ```

2. Prouvez l'application basée sur les tags : supprimez le tag `nfsserver` de l'instance NFS et observez l'échec des montages NFS ; rajoutez-le.

   ```bash
   gcloud compute instances remove-tags <nfs-instance> --zone=us-central1-a --tags=nfsserver
   gcloud compute instances add-tags <nfs-instance> --zone=us-central1-a --tags=nfsserver
   ```

3. Recréez une règle sous forme de règle de *politique de pare-feu réseau* dans un VPC vierge pour ressentir la différence (les politiques s'attachent aux réseaux ; les règles utilisent des tags sécurisés ou des comptes de service) :

   ```bash
   gcloud compute network-firewall-policies create pcne-policy --global
   gcloud compute network-firewall-policies rules create 1000 \
     --firewall-policy=pcne-policy --global-firewall-policy \
     --direction=INGRESS --action=allow --layer4-configs=tcp:2049 \
     --src-ip-ranges=10.0.0.0/24 --enable-logging
   gcloud compute network-firewall-policies associations create \
     --firewall-policy=pcne-policy --network=<scratch-vpc> --global-firewall-policy
   ```

4. Vous savez que cela a fonctionné lorsque l'instance dont le tag a été retiré cesse d'accepter les connexions sur le port 2049 en quelques secondes — les modifications de tags s'appliquent en direct, sans redémarrage.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Faut-il utiliser des tags ou des comptes de service comme cibles de pare-feu pour une charge de travail à haute sécurité ?</summary>

A : Des comptes de service (ou des *tags sécurisés* gérés par IAM dans les politiques NGFW). Les tags de réseau classiques sont modifiables par toute personne disposant de `instanceAdmin` sur la VM — un attaquant qui peut modifier les tags peut redéfinir la portée des règles de pare-feu, exactement la manipulation que vous avez effectuée dans la section précédente. Les cibles basées sur un compte de service ne changent qu'en cas de modification de l'identité de la VM, et les tags sécurisés nécessitent une autorisation IAM `tagUser`. RAD utilise des tags classiques par souci de simplicité opérationnelle ; connaissez la réponse plus exigeante.
</details>

<details>
<summary>Q2 : Une organisation doit garantir la règle « refuser tcp/22 depuis Internet » sur 200 projets, sans que les équipes projet ne puissent y déroger. Quel est le mécanisme ?</summary>

A : Une politique de pare-feu hiérarchique au niveau du nœud d'organisation ou de dossier dotée d'une règle de refus — les règles hiérarchiques sont évaluées *avant* les politiques réseau et les règles VPC, et la distinction entre `goto_next` et `allow`/`deny` contrôle la délégation. Les règles VPC propres à chaque projet (le mécanisme de RAD) ne peuvent pas imposer cela de manière centralisée.
</details>

**Au-delà des modules** — Étudiez : la stratégie de pare-feu (règles VPC vs politiques Cloud NGFW vs politiques hiérarchiques vs NVA tierces), l'ordre d'évaluation (hiérarchique → politique de réseau globale → politique de réseau régionale → règles VPC, modulé par le paramètre `firewall_policy_enforcement_order` du réseau) et la lecture du résultat *effectif* (`gcloud compute networks get-effective-firewalls`), les outils de migration des règles VPC vers les politiques réseau, les niveaux de NGFW (Essentials = politiques/tags sécurisés ; Standard ajoute les objets FQDN/géolocalisation/Threat Intelligence ; Enterprise ajoute l'inspection TLS de niveau 7 via des points de terminaison de pare-feu), ainsi que NGFW avec le trafic GKE / Cloud LB. Documentation : « Vue d'ensemble de Cloud NGFW », « Politiques de pare-feu hiérarchiques », « Migrer les règles de pare-feu VPC ».

**⚠️ Piège d'examen** — Les règles implicites : chaque VPC possède des règles implicites d'autorisation de sortie (egress-allow) et de refus d'entrée (ingress-deny) à la priorité 65535. Penser « nous n'avons écrit aucune règle de sortie, donc le trafic sortant est bloqué » est erroné — et la couche NetworkPolicy de RAD existe en partie parce que les pare-feu VPC laisseraient le trafic de *sortie* grand ouvert sans cela.

---

## 6.3 Configuration et sécurisation du trafic de sortie vers Internet à l'aide de Public Cloud NAT et de Secure Web Proxy {#63-configuring-and-securing-internet-egress-traffic-using-public-cloud-nat-and-secure-web-proxy}

> ⏱ ~30 min · 💰 Passerelle NAT horaire + par Go · ⚙️ Prérequis : profil VPC Foundation

**Pourquoi l'examen aborde ce sujet** — L'adressage IP de Cloud NAT (automatique vs manuel, et pourquoi la mise en liste blanche nécessite des IP statiques manuelles), l'allocation de ports statique vs dynamique et le calcul de l'épuisement des ports, ainsi que les cas où Secure Web Proxy (politique de sortie consciente des URL/FQDN) remplace ou complète NAT.

**Comment RAD l'implémente** — Deux déploiements NAT, tous deux réels : la plateforme crée `{net}-nat-gw-{region}` appliqué à tous les sous-réseaux et à toutes les plages d'adresses IP ; le parcours intégré crée un Cloud NAT avec allocation d'IP automatique et la même portée pour tous les sous-réseaux. C'est ce qui permet à la VM NFS (dotée uniquement d'une IP privée), aux nœuds/pods GKE et à Cloud Run (via une sortie `ALL_TRAFFIC`) d'atteindre Internet sans aucune IP publique nulle part. Les paramètres d'allocation de ports sont laissés aux valeurs par défaut (allocation dynamique selon les valeurs par défaut actuelles de GCP ; pas de fixation d'un nombre minimal de ports par VM). Secure Web Proxy n'est pas implémenté.

**Essayer par vous-même**

1. Vérifiez la passerelle et observez l'identité de sortie de la VM NFS :

   ```bash
   gcloud compute routers nats list --router=vpc-network-<prefix>-nat-gw-us-central1 \
     --region=us-central1
   gcloud compute routers nats describe vpc-network-<prefix>-nat-gw-us-central1 \
     --router=vpc-network-<prefix>-nat-gw-us-central1 --region=us-central1 \
     --format="yaml(natIpAllocateOption,sourceSubnetworkIpRangesToNat,minPortsPerVm,enableDynamicPortAllocation)"
   gcloud compute ssh <nfs-instance> --zone=us-central1-a --tunnel-through-iap \
     --command="curl -s ifconfig.me"
   ```

2. Convertissez vers des adresses IP NAT statiques manuelles — le modèle de liste blanche :

   ```bash
   gcloud compute addresses create nat-egress-ip --region=us-central1
   gcloud compute routers nats update vpc-network-<prefix>-nat-gw-us-central1 \
     --router=vpc-network-<prefix>-nat-gw-us-central1 --region=us-central1 \
     --nat-external-ip-pool=nat-egress-ip
   ```

3. Relancez la commande `curl ifconfig.me` — elle renvoie désormais votre adresse réservée.
4. Vous savez que cela a fonctionné lorsque l'IP de sortie signalée est égale à `nat-egress-ip` et reste stable lors de la recréation de la VM. (Rétablissez la configuration après coup ; sinon, le module Terraform affichera une dérive [drift].)

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Un partenaire met en liste blanche votre IP de sortie, mais après une augmentation du trafic, certaines connexions échouent avec des délais d'attente (timeouts) et les logs NAT indiquent des échecs d'allocation. Diagnostic et corrections ?</summary>

A : Épuisement des ports : chaque IP NAT fournit environ 64 000 ports partagés entre les VM ; avec une allocation statique, chaque VM détient un bloc fixe (`min_ports_per_vm`). Correctifs : activer l'allocation dynamique des ports (les ports par VM augmentent à la demande entre un minimum et un maximum), augmenter `min_ports_per_vm` ou ajouter des IP NAT. Les signaux dans les métriques et les logs sont `dropped_sent_packets_count` avec la raison OUT_OF_RESOURCES et des logs NAT ERRORS_ONLY.
</details>

<details>
<summary>Q2 : La conformité exige que les charges de travail ne puissent atteindre que `*.github.com` et `pypi.org`. Faut-il utiliser NAT ou Secure Web Proxy ?</summary>

A : Secure Web Proxy — NAT fonctionne aux couches 3/4 et ne peut pas filtrer par nom d'hôte ou URL. SWP est un proxy explicite (ou routé par politique) doté de règles portant sur le FQDN, l'URL ou le chemin, ainsi que sur l'identité source (compte de service ou tag sécurisé), déployé par région avec son propre certificat et sa propre ressource Gateway. NAT et SWP coexistent généralement : SWP pour la politique HTTP(S), NAT pour tout le reste.
</details>

**Au-delà des modules** — Étudiez « Réservation de ports Cloud NAT » (les calculs), les règles NAT (adresses IP différentes selon la destination), Private NAT (cas de chevauchement NCC/inter-VPC) et « Vue d'ensemble de Secure Web Proxy » (`gcloud network-services gateways create --type=SECURE_WEB_GATEWAY`, objets `SecurityPolicy`/`UrlList`, option d'inspection TLS).

**⚠️ Piège d'examen** — Cloud NAT ne gère jamais les connexions *entrantes* — il ne sert qu'au trafic sortant (à l'exception des réponses aux flux établis). L'affirmation « Utiliser Cloud NAT pour exposer la VM privée » est toujours fausse ; pour le trafic entrant, on utilise les équilibreurs de charge, le transfert TCP IAP (`35.235.240.0/20`, que RAD autorise pour SSH) ou le transfert de protocole.

---

## 6.4 Configuration d'une appliance virtuelle réseau (NVA) gérée par vos soins et du mirroring de paquets (Packet Mirroring) {#64-configuring-self-managed-network-virtual-appliance-and-packet-mirroring}

> ⏱ ~30 min d'étude · 💰 Aucun, sauf si vous construisez le lab vierge · ⚙️ Prérequis : profil VPC Foundation pour l'analogie uniquement

**Pourquoi l'examen aborde ce sujet** — L'insertion de pare-feu ou d'IDS tiers dans le chemin d'un VPC : NVA multi-NIC s'étendant sur plusieurs VPC, équilibreur de charge interne en mode transparent (internal passthrough LB) agissant comme saut suivant (next hop) pour la haute disponibilité (HA), routes basées sur des politiques (policy-based routes) dirigeant un trafic sélectionné à travers l'appliance, et le mirroring de paquets (Packet Mirroring) pour une inspection hors bande (le seul moyen de capturer des charges utiles complètes sans agent).

**Comment RAD l'implémente** — Non implémenté. La seule analogie réaliste la plus proche est la VM NFS/Redis autogérée : une VM d'appliance à une seule NIC exécutée dans un MIG avec des sondes de santé TCP, une auto-réparation (auto-healing), une IP interne statique et des règles de pare-feu ciblées par des tags — soit la moitié *opérationnelle* d'un modèle NVA (appliance vérifiée par une sonde de santé derrière une adresse stable) sans la moitié routage (pas de seconde NIC, pas d'ILB comme saut suivant, pas de routes personnalisées pointant vers elle). Aucune ressource de mirroring de paquets n'existe.

**Essayer par vous-même**

1. Étudiez les composants de l'analogie, puis construisez la moitié manquante liée au routage dans un projet vierge :

   ```bash
   gcloud compute instance-templates describe <nfs-template> \
     --format="yaml(properties.networkInterfaces,properties.tags)"
   # Scratch lab: route selected traffic through an appliance via ILB next hop
   gcloud compute forwarding-rules create nva-ilb --load-balancing-scheme=INTERNAL \
     --backend-service=<nva-backend-service> --ip-protocol=TCP --ports=ALL \
     --network=<scratch-vpc> --subnet=<scratch-subnet> --region=us-central1
   gcloud compute routes create via-nva --network=<scratch-vpc> \
     --destination-range=0.0.0.0/0 --priority=800 \
     --next-hop-ilb=nva-ilb
   ```

2. Pour une inspection hors bande, dupliquez (mirror) le sous-réseau RAD vers un ILB collecteur dans une configuration vierge :

   ```bash
   gcloud compute packet-mirrorings create rad-mirror --region=us-central1 \
     --network=vpc-network-<prefix> \
     --collector-ilb=<collector-forwarding-rule> \
     --mirrored-subnets=vpc-network-<prefix>-subnet-us-central1
   ```

3. Vous savez que cela a fonctionné lorsque la commande tcpdump sur la VM collectrice affiche des paquets clonés (dans les deux directions) provenant du sous-réseau mis en miroir.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Une NVA doit inspecter le trafic entre un VPC « de confiance » et un VPC « non sécurisé ». Pourquoi utiliser plusieurs cartes réseau (multi-NIC), et quelle est la règle de routage ?</summary>

A : Chaque carte réseau (NIC) est attachée à un VPC différent (les NIC sont fixes lors de la création de la VM), ce qui fait de l'appliance le seul chemin de couche 3 entre eux ; chaque VPC reçoit une route personnalisée dont le saut suivant est l'IP de la NIC de l'appliance — ou, pour la haute disponibilité, un équilibreur de charge interne en mode transparent (internal passthrough LB) par VPC placé devant un MIG de NVA doté de `--next-hop-ilb`. Le routage symétrique est primordial : les réponses doivent traverser la même appliance, ce qui justifie l'utilisation de routes basées sur des politiques (qui peuvent également orienter le trafic selon la source) pour les conceptions HA multi-NIC.
</details>

<details>
<summary>Q2 : La sécurité souhaite une capture complète des paquets du trafic Est-Ouest pour un IDS sans toucher aux charges travail. Faut-il utiliser les journaux de flux (flow logs), les journaux de pare-feu ou le mirroring de paquets (Packet Mirroring) ?</summary>

A : Le mirroring de paquets (Packet Mirroring) — il clone des paquets entiers (en-têtes + charge utile) vers un ILB collecteur alimenté par des instances IDS. Les journaux de flux sont des métadonnées de tuples à 5 éléments échantillonnées ; les journaux de pare-feu enregistrent les décisions prises par les règles. Les filtres de mirroring (CIDR, protocole, direction) permettent de maintenir un volume gérable pour le collecteur ; le trafic mis en miroir est facturé comme du trafic sortant.
</details>

**Au-delà des modules** — Étudiez « Vue d'ensemble du mirroring de paquets » (portée des politiques par sous-réseau/tag/instance, le collecteur doit être un équilibreur de charge interne en mode transparent avec `--is-mirroring-collector` sur la règle de transmission, dans la même région), « Équilibreur de charge TCP/UDP interne comme saut suivant » (hachage symétrique, pas de basculement basé sur les sondes de santé vers une autre région), les routes basées sur des politiques pour l'insertion de NVA avec `--next-hop-ilb` et les règles d'exclusion (skip-rules) pour le sous-réseau de l'appliance elle-même, une stratégie d'**intégration de la sécurité réseau hors bande** (mirroring géré par Google qui livre des copies du trafic sélectionné à une appliance de sécurité tierce, un modèle producteur/consommateur basé sur des groupes de déploiement de mirroring et des groupes de points de terminaison, par opposition au mirroring de paquets autogéré vers votre propre collecteur), ainsi que le positionnement de l'alternative gérée : Cloud IDS / NGFW Enterprise par rapport aux NVA autogérées.

**⚠️ Piège d'examen** — L'instance constituant le saut suivant (next hop) d'une route statique personnalisée doit avoir le transfert IP activé (`--can-ip-forward`, configuré à la création), sans quoi les paquets sont abandonnés silencieusement. C'est la cause la plus fréquente d'un « routage NVA qui ne fonctionne pas » — avant de rejeter la faute sur les routes ou les pare-feu, vérifiez `canIpForward` sur l'appliance.
