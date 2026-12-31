---
title: "Préparation PCNE Section 5 : Opérations réseau et dépannage"
description: "Préparez la section 5 de l'examen PCNE — gestion, surveillance et dépannage des opérations réseau — grâce à des labs de déploiement RAD pratiques sur Google Cloud."
---

<!-- translated-from: docs/certification/PCNE_Section_5_Exploration_Guide.md @ 2ea88681 sha256:6049f96a35bc -->

# Guide de préparation à la certification PCNE : Section 5 — Gestion, surveillance et dépannage des opérations réseau (~14 % de l'examen) {#pcne-certification-preparation-guide-section-5--managing-monitoring-and-troubleshooting-network-operations-14-of-the-exam}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-training/certification/pcne_section5.png" alt="Guide de préparation à la certification PCNE : Section 5 — Gestion, surveillance et dépannage des opérations réseau (~14 % de l'examen)" style={{maxWidth: "100%", borderRadius: "8px"}} />

> 📚 **Guide d'examen officiel :** [Certification Professional Cloud Network Engineer](https://cloud.google.com/learn/certification/cloud-network-engineer) — vérifiez toujours la pondération des sections par rapport au guide d'examen Google Cloud actuel.

Cette section évalue l'exploitation d'un réseau : quels logs existent et où les activer, quelles métriques comptent pour le VPN, l'Interconnect, le LB et le NAT, et comment utiliser Network Intelligence Center pour diagnostiquer la joignabilité et les performances. RAD vous fournit un réseau en direct à instrumenter — un ALB externe global avec la journalisation des requêtes déjà activée, des groupes d'instances gérés vérifiés par sonde de santé et des mécanismes d'alerte —, mais désactive délibérément par défaut les VPC Flow Logs, les logs NAT et les logs de pare-feu, ce qui fait de leur activation votre exercice de lab. Déployez les profils **VPC Foundation** et **Global Edge**. Modules mis en œuvre : `Services_GCP` et `App_CloudRun`.

---

## 5.1 Journalisation et surveillance avec Google Cloud Observability {#51-logging-and-monitoring-with-google-cloud-observability}

> ⏱ ~60 min · 💰 Frais liés au volume de logs si vous activez les logs de flux à un taux d'échantillonnage élevé · ⚙️ Prérequis : profils VPC Foundation + Global Edge

**Pourquoi l'examen aborde ce sujet** — Vous devez savoir quels logs réseau sont *optionnels* (VPC Flow Logs par sous-réseau, journalisation des règles de pare-feu par règle, Cloud NAT par NAT, Cloud DNS par règle/zone) par rapport à ceux activés par défaut, où chacun atterrit dans Logs Explorer, ainsi que les métriques clés pour les tunnels VPN, les rattachements Interconnect, les Cloud Routers, les équilibreurs de charge et les passerelles NAT.

**Comment RAD l'implémente** — État vérifié du patrimoine déployé :

| Télémétrie | État RAD |
|---|---|
| Logs de requêtes LB | **Activé** — journalisation des requêtes du service backend au taux d'échantillonnage maximal |
| VPC Flow Logs | Non activé (aucun journal de flux sur aucun sous-réseau) |
| Journalisation des règles de pare-feu | Non activé (aucune journalisation sur aucune règle de pare-feu) |
| Logs Cloud NAT | Non activé |
| Cloud Audit Logs | `enable_audit_logging` (par défaut `false`) → allServices ADMIN_READ/DATA_READ/DATA_WRITE |
| Logs/surveillance GKE | `SYSTEM_COMPONENTS` + `WORKLOADS` logging, Prometheus géré |
| Alertes | `support_users` → canaux de messagerie ; liste `alert_policies` (métrique, comparaison, seuil). `uptime_check_config` (par défaut `{ enabled = false, path = "/" }`) crée une politique d'alerte `<service>-uptime-check` +, une fois activée, lorsque le point de terminaison est accessible publiquement ; les déploiements internes n'en ont aucune |

**Essayez par vous-même**

1. Lisez les logs de requêtes ALB qui transitent déjà (générez d'abord du trafic) :

   ```bash
   gcloud logging read 'resource.type="http_load_balancer"' --limit=5 \
     --format="table(timestamp,httpRequest.status,httpRequest.requestUrl)"
   ```

2. Activez les VPC Flow Logs sur le sous-réseau principal — l'exemple type de journalisation optionnelle à l'examen :

   ```bash
   gcloud compute networks subnets update vpc-network-<prefix>-subnet-us-central1 \
     --region=us-central1 --enable-flow-logs \
     --logging-aggregation-interval=interval-5-sec --logging-flow-sampling=0.5
   gcloud logging read 'logName:"compute.googleapis.com%2Fvpc_flows"' --limit=3
   ```

3. Activez la journalisation NAT sur le NAT de la plateforme (le mode « erreurs uniquement » est le choix économique et riche en informations) :

   ```bash
   gcloud compute routers nats update vpc-network-<prefix>-nat-gw-us-central1 \
     --router=vpc-network-<prefix>-nat-gw-us-central1 --region=us-central1 \
     --enable-logging --log-filter=ERRORS_ONLY
   ```

4. Dans **Console > Monitoring > Metrics explorer**, tracez le graphique de `loadbalancing.googleapis.com/https/backend_latencies` pour votre LB et de `router.googleapis.com/nat/dropped_sent_packets_count` pour le NAT.
5. Vous saurez que cela a fonctionné lorsque les entrées des logs de flux affichent des enregistrements à 5 tuples avec les annotations `src_instance`/`dest_instance` et que le flux de logs NAT reste vide tant que vous n'épuisez pas les ports (voir 6.3).

**Vérifiez vos connaissances**
<details>
<summary>Q1 : L'équipe de sécurité demande un enregistrement de toutes les connexions autorisées et refusées vers la VM NFS. Qu'activez-vous et quelle est la contrepartie ?</summary>

A : La journalisation des règles de pare-feu sur les règles concernées (`gcloud compute firewall-rules update vpc-network-<prefix>-fw-allow-nfs-tcp --enable-logging`). Contrepartie : la journalisation s'effectue par *règle*, seules les règles TCP/UDP peuvent consigner des journaux, et il n'y a pas de log pour le trafic rejeté par le refus implicite — vous devez créer une règle de refus explicite à basse priorité avec journalisation pour capturer les rejets. Les VPC Flow Logs complètent cela mais échantillonnent les flux et n'enregistrent pas la décision de la règle.
</details>

<details>
<summary>Q2 : Quelle métrique indique qu'un rattachement VLAN Interconnect approche de sa capacité, et laquelle indique le plafond de bande passante d'un tunnel VPN ?</summary>

A : Rattachement : `interconnect.googleapis.com/network/attachment/sent_bytes_count` (par rapport à la capacité configurée). VPN : `vpn.googleapis.com/network/sent_bytes_count` par tunnel par rapport au plafond d'environ 3 Gbps par tunnel — la réponse standard pour un « VPN lent en charge » est l'ajout de tunnels (ECMP) et non le redimensionnement d'un tunnel.
</details>

**Au-delà des modules** — Étudiez les pages de journalisation par produit : « VPC Flow Logs » (échantillonnage, agrégation, annotations de métadonnées, leviers de coûts), « Firewall Rules Logging », « Cloud NAT logging » (TRANSLATIONS_ONLY vs ERRORS_ONLY), « Cloud DNS logging » (logs de requêtes via les stratégies de serveur pour les zones privées ; journalisation des requêtes de zone publique sur la zone), les logs d'audit VPC-SC (les refus apparaissent dans le log d'audit de la politique *au niveau de l'organisation*), les logs **Cloud NGFW** (journalisation des règles de politique de pare-feu et menaces NGFW Enterprise) ainsi que les logs NCC / Cloud Router (statut `bgp_routes` via `get-status`, logs de tâches du routeur). Pour les métriques, ajoutez Cloud Armor (compteurs de requêtes de politique `networksecurity.googleapis.com`, autorisées vs bloquées) à la liste VPN / Interconnect / Routeur / LB / NAT. Consultez également Firewall Insights et Flow Analyzer (5.3).

**⚠️ Piège d'examen** — Les VPC Flow Logs capturent uniquement les flux attachés aux VM dans le sous-réseau (y compris les nœuds GKE) ; ils ne capturent pas le trafic vers les frontends de LB *globaux* (utilisez les logs de LB) ni les flux côté producteur PSA. Choisir « activer les flux de logs » pour déboguer une erreur 502 de LB est incorrect — les logs du service backend et les sondes de santé sont les outils appropriés.

---

## 5.2 Maintien et dépannage des problèmes de connectivité {#52-maintaining-and-troubleshooting-connectivity-issues}

> ⏱ ~45 min · 💰 Aucun coût supplémentaire · ⚙️ Prérequis : profil VPC Foundation (VM NFS activée par défaut)

**Pourquoi l'examen aborde ce sujet** — Triangulation de scénarios : drainage de LB et redirection du trafic pendant la maintenance, tunnels VPN refusant de s'établir (incompatibilité IKE, sélecteurs se chevauchant), sessions Interconnect/BGP inactives, et utilisation des logs de flux, des logs de pare-feu et du mode Mirroring de paquets pour localiser une panne.

**Comment RAD l'implémente** — Le chemin de données d'autoguérison de la plateforme constitue le meilleur support en direct : la VM NFS/Redis s'exécute dans un groupe d'instances géré doté de **sondes de santé TCP sur les ports 2049 et 6379** et d'une autoguérison — tuez le processus et observez la détection, la recréation et la récupération, soit la même boucle observer-diagnostiquer-récupérer évaluée à l'examen. Le concept de drainage des connexions apparaît du côté de Cloud Run sous forme de basculement de révision `traffic_split` et de nettoyage des anciennes révisions, et le service backend Cloud Run (délai d'attente de 30 s) est l'objet que vous draineriez dans un scénario de maintenance ALB classique. Il n'y a pas de VPN/Interconnect à dépanner — construisez le lab brouillon de la section 4.2 pour les pratiquer.

**Essayez par vous-même**

1. Observez l'autoguérison détecter une défaillance sur la VM NFS :

   ```bash
   gcloud compute health-checks list --format="table(name,type,tcpHealthCheck.port)"
   # SSH via IAP (allowed by the fw-allow-iap-ssh rule) and stop the NFS service
   gcloud compute ssh <nfs-instance-name> --zone=us-central1-a --tunnel-through-iap \
     --command="sudo systemctl stop nfs-kernel-server"
   watch -n 10 "gcloud compute instance-groups managed list-instances <nfs-mig-name> \
     --zone=us-central1-a --format='table(name,instanceStatus,currentAction)'"
   ```

2. Observez l'état `currentAction: RECREATING` (ou VERIFYING) à mesure que la sonde de santé échoue, puis la restauration du service.
3. Diagnosez une rupture de pare-feu délibérée : supprimez temporairement la règle d'autorisation de la sonde de santé et observez l'instabilité du MIG, puis restaurez-la :

   ```bash
   gcloud compute firewall-rules describe vpc-network-<prefix>-fw-allow-lb-hc
   ```

4. Vous saurez que cela a fonctionné lorsque vous pourrez corréler l'événement de recréation du MIG dans **Console > Compute Engine > Instance groups** avec le changement d'état de la sonde de santé.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Vous devez retirer un MIG backend d'ALB du service pour maintenance sans aucune perte de requêtes. Quelles sont les étapes ?</summary>

A : Configurez le drainage des connexions sur le service backend (`--connection-draining-timeout`), puis supprimez ou abandonnez le backend (ou définissez son scale-up/capacité sur 0) : les requêtes en cours se terminent pendant la fenêtre de drainage tandis que les nouvelles requêtes sont acheminées vers les backends restants. Pour le NEG sans serveur de RAD, l'équivalent consiste à faire basculer `traffic_split` vers une autre révision avant de supprimer l'ancienne.
</details>

<details>
<summary>Q2 : Le tunnel HA VPN indique ESTABLISHED mais la session BGP reste inactive. Quelles sont les causes principales ?</summary>

A : Incompatibilité entre les adresses IP d'interface/pair de liaison locale entre la configuration du Cloud Router et celle du pair ; mauvais ASN de pair ; pare-feu sur site bloquant TCP/179 sur le tunnel ; ou incompatibilité d'authentification MD5. `gcloud compute routers get-status <router> --region=...` affiche l'état de la session BGP et constitue le premier diagnostic attendu par l'examen. (Si le tunnel n'est pas du tout ESTABLISHED → problèmes de version IKE / de secret partagé / d'IP de pair.)
</details>

**Au-delà des modules** — Exercez-vous aux flux de triage classiques : « Troubleshoot Cloud VPN » (échecs de phase IKE, échecs de renouvellement de clé, clamping MTU/MSS — VPN MTU ~1460 moins l'en-tête ESP, clamping MSS à ~1360), « Troubleshoot Cloud Interconnect » (LACP, niveaux optiques, état du rattachement), diagnostic des instabilités BGP avec les compteurs BFD, et le mode Packet Mirroring comme outil d'inspection approfondie lorsque les logs ne suffisent pas (voir 6.4).

**⚠️ Piège d'examen** — Une sonde de santé d'un ALB qui échoue relève plus souvent d'une question de *pare-feu* que d'une question applicative : les backends doivent autoriser `35.191.0.0/16` et `130.211.0.0/22` (ou `35.235.240.0/20` pour certains chemins régionaux). RAD code cela deux fois — règle VPC `fw-allow-lb-hc` et blocs ingress NetworkPolicy GKE — car ces deux couches peuvent rompre indépendamment la vérification de santé.

---

## 5.3 Utilisation de Network Intelligence Center pour surveiller et dépanner les problèmes de réseau courants {#53-using-network-intelligence-center-to-monitor-and-troubleshoot-common-networking-issues}

> ⏱ ~40 min · 💰 Les tests de connectivité sont gratuits en utilisation modérée · ⚙️ Prérequis : profil VPC Foundation (n'importe quel déploiement fournit des cibles de test)

**Pourquoi l'examen aborde ce sujet** — Les cinq outils de Network Intelligence Center répondent chacun à une question spécifique : **Network Topology** (qui communique avec qui, avec le débit), **Connectivity Tests** (un 5-tuple atteint-il ou atteindrait-il sa destination, et quelle règle/route en décide), **Performance Dashboard** (latence et perte de paquets, dans une vue globale Google et une vue ciblée sur le projet), **Firewall Insights** (règles masquées/trop permissives/inutilisées), **Network Analyzer** (vérifications de configuration continues — épuisement des adresses IP, conflits de routage, PSA mal configuré), ainsi que **Flow Analyzer** basé sur les VPC Flow Logs.

**Comment RAD l'implémente** — Non implémenté sous forme de ressources (rien à configurer), mais chaque outil peut être pointé *vers* le patrimoine déployé, ce qui correspond à la compétence pratique attendue à l'examen. Le VPC RAD propose des cas de test prêts à l'emploi : VM → IP privée Cloud SQL via PSA, VM → VM sous les règles intra-VPC, Internet → frontend LB, et chemins de plages de pods vers le système NFS.

**Essayez par vous-même**

1. Exécutez un test de connectivité (Connectivity Test) depuis la VM NFS vers l'IP privée Cloud SQL — il traverse le peering PSA et affiche la trace de routage complète :

   ```bash
   gcloud network-management connectivity-tests create nfs-to-sql \
     --source-instance=projects/<project>/zones/us-central1-a/instances/<nfs-instance> \
     --destination-ip-address=<cloudsql-private-ip> \
     --destination-port=5432 --protocol=TCP
   gcloud network-management connectivity-tests describe nfs-to-sql \
     --format="yaml(reachabilityDetails.result,reachabilityDetails.traces[0].steps[].description)"
   ```

2. Créez un test bloqué délibérément (par exemple, port de destination 25 vers une IP externe) et lisez quelle étape le refuse.
3. Ouvrez **Console > Network Intelligence > Network Topology** et recherchez le flux LB → Cloud Run généré par votre trafic de test ; puis allez dans **Network Analyzer** pour examiner les anomalies par rapport aux plages secondaires GKE (des alertes d'utilisation IP apparaissent à mesure que les plages se remplissent).
4. Vous saurez que cela a fonctionné lorsque le premier test renverra `result: REACHABLE` avec une étape de trace indiquant le saut de peering, et que le test bloqué nommera explicitement la règle de refus.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Des utilisateurs à Francfort signalent un accès lent aux backends us-central1, mais les métriques de l'application semblent saines. Quel outil NIC utiliser en premier ?</summary>

A : Performance Dashboard — il affiche la latence inter-région et la perte de paquets mesurées par Google pour le trafic de votre projet par rapport à la référence mondiale, permettant de dissocier « le réseau est lent » de « l'application est lente ». Si le réseau est propre, passez à LB `backend_latencies` vs `total_latencies` pour séparer le temps d'origine du temps de périphérie (edge).
</details>

<details>
<summary>Q2 : Une nouvelle règle de refus a été ajoutée et une application est tombée en panne, mais il existe des dizaines de règles candidates. Quel est le chemin le plus rapide pour identifier le coupable ?</summary>

A : Un test de connectivité (Connectivity Test) pour le 5-tuple exact — sa trace nomme la règle correspondante (autorisation ou refus) à chaque étape, y compris les règles implicites. Firewall Insights complète cet outil pour l'hygiène de configuration (détection des règles masquées : une règle qui n'est jamais activée car une règle de priorité supérieure la supplante).
</details>

**Au-delà des modules** — Étudiez la section « Network Analyzer insights reference » (elle signale exactement les éléments que la conception de RAD prévient : allocations PSA qui se chevauchent, épuisement des plages de pods GKE, prochains sauts (next hops) invalides), « Flow Analyzer » (analyse des VPC Flow Logs prise en charge par BigQuery — nécessite d'avoir activé les flux de logs, comme au point 5.1), ainsi que l'analyse du plan de données en direct (live data plane analysis) des tests de connectivité (envoie de vrais paquets de sonde pour les chemins pris en charge, par opposition à l'analyse de configuration toujours disponible).

**⚠️ Piège d'examen** — L'analyse de configuration des tests de connectivité peut renvoyer REACHABLE (joignable) alors que la charge de travail échoue toujours : elle modélise la configuration du VPC (routes, pare-feux, appariement), mais pas les pare-feux au niveau de la VM (iptables), les écouteurs applicatifs ou les NetworkPolicy Kubernetes. Les politiques `enable_network_segmentation` de RAD lui sont invisibles — une connexion de pod refusée avec un test de connectivité au vert est un comportement attendu et non contradictoire.
