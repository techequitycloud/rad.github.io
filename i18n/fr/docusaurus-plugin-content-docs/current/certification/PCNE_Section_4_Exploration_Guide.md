---
title: "Préparation PCNE, section 4 : Connectivité hybride et multicloud"
description: "Préparez la section 4 de l'examen PCNE (Connectivité hybride et multicloud) avec des labs de déploiement RAD pratiques sur Google Cloud."
---

<!-- translated-from: docs/certification/PCNE_Section_4_Exploration_Guide.md @ ab01ef0f sha256:4a927129ca26 -->

# Guide de préparation à la certification PCNE : Section 4 — Configurer et implémenter l'interconnectivité réseau hybride et multicloud (~16 % de l'examen) {#pcne-certification-preparation-guide-section-4--configuring-and-implementing-hybrid-and-multicloud-network-interconnectivity-16-of-the-exam}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-training/certification/pcne_section4.png" alt="Guide de préparation à la certification PCNE : Section 4 — Configurer et implémenter l'interconnectivité réseau hybride et multicloud (~16 % de l'examen)" style={{maxWidth: "100%", borderRadius: "8px"}} />

> 📚 **Guide d'examen officiel :** [Certification Professional Cloud Network Engineer](https://cloud.google.com/learn/certification/cloud-network-engineer) — vérifiez toujours la pondération des sections par rapport au guide d'examen Google Cloud actuel.

Présentation honnête d'emblée : les modules du socle RAD n'implémentent **aucun** de ces éléments. Il n'y a ni Interconnect, ni VPN, ni session BGP, ni concentrateur NCC nulle part dans `Services_GCP`, `App_CloudRun`, `App_GKE` ou `App_Common`. Ce que la plateforme vous offre, c'est un point d'ancrage réaliste côté cloud (un VPC personnalisé (`vpc-network-{prefix}`), un Cloud Router (ASN `64514`) et un peering PSA avec exportation de routes personnalisées) sur lequel chaque modèle hybride de cette section peut être pratiqué dans un projet bac à sable. Déployez le profil **VPC Foundation** (socle VPC) pour que ces ancrages existent, puis considérez ce guide comme un programme d'étude structuré. Attendez-vous à ce qu'environ 16 % de l'examen proviennent de sujets que vous ne verrez pas s'exécuter dans RAD.

---

## 4.1 Configurer Cloud Interconnect {#41-configuring-cloud-interconnect}

> ⏱ ~60 min d'étude · 💰 aucun (Interconnect ne peut pas être testé de manière significative sans circuit) · ⚙️ Nécessite : le profil VPC Foundation (socle VPC) pour le VPC cible uniquement

**Pourquoi l'examen s'y intéresse** — Choix entre Dedicated et Partner Interconnect (capacité, présence en colocation, modèles Partenaire de niveau 2 ou niveau 3), configuration des attachements de VLAN, topologies SLA 99,9 % vs 99,99 %, Cross-Cloud Interconnect vers d'autres clouds, et chiffrement d'Interconnect avec HA VPN sur Interconnect ou MACsec.

**Comment RAD l'implémente** — Non implémenté par les modules du socle.

**Essayez par vous-même**

1. Vous pouvez répéter les objets *côté cloud* sans circuit physique (les attachements dans un projet bac à sable restent non provisionnés mais montrent le workflow) :

   ```bash
   gcloud compute interconnects locations list --format="table(name,city,availabilityZone)"
   gcloud compute interconnects attachments partner create my-attachment \
     --region=us-central1 \
     --router=vpc-network-<prefix>-nat-gw-us-central1 \
     --edge-availability-domain=availability-domain-1
   gcloud compute interconnects attachments describe my-attachment \
     --region=us-central1 --format="yaml(pairingKey,state)"
   ```

2. Notez l'objet `pairingKey` — le jeton (token) que vous transmettez à un fournisseur Partner Interconnect — et l'état `PENDING_PARTNER`.
3. Vous savez que vous avez compris lorsque vous pouvez expliquer pourquoi l'attachement fait référence au *Cloud Router* (terminaison BGP) et ce qui change pour un attachement Dedicated (vous spécifiez l'objet `--interconnect` au lieu d'obtenir une clé de jumelage). Supprimez l'attachement par la suite pour éviter les frais.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : 5 Gbit/s nécessaires, aucune présence dans un centre de colocation et le trafic doit être chiffré. Quelle est votre conception ?</summary>

A : Partner Interconnect (l'absence de présence en colocation exclut Dedicated, qui commence à des circuits physiques de 10 Gbit/s) avec HA VPN sur Interconnect pour le chiffrement — Interconnect en soi n'est pas chiffré, et la disponibilité de MACsec dépend du type de connexion et de l'emplacement. Pour un partenaire de niveau 3 (L3), le routeur du partenaire établit un peering avec le Cloud Router en votre nom ; pour le niveau 2 (L2), vous exécutez BGP vous-même vers le Cloud Router.
</details>

<details>
<summary>Q2 : Qu'est-ce qui permet exactement d'obtenir le SLA Interconnect de 99,99 % ?</summary>

A : Quatre attachements de VLAN sur au moins deux connexions Dedicated ou Partner dans **deux zones métropolitaines** (metros), des attachements répartis sur les deux domaines de disponibilité en périphérie de chaque zone métropolitaine, des Cloud Routers dans au moins deux régions, et le mode de routage dynamique **global** — en plus de la redondance sur site. Deux attachements dans une seule zone métropolitaine répartis sur les deux domaines de disponibilité n'atteignent que 99,9 %.
</details>

**Au-delà des modules** — Étudiez la "Vue d'ensemble de Cloud Interconnect", le "Provisionnement de Partner Interconnect", "Cross-Cloud Interconnect" (liens dédiés gérés par Google vers AWS/Azure, même modèle d'attachement de VLAN + Cloud Router), "HA VPN sur Cloud Interconnect" (passerelles VPN sur les attachements, sert également de réponse pour le chiffrement) et MACsec pour Cloud Interconnect. Mémorisez : Dedicated = physique 10/100/400 Gbit/s, votre colocation ; Partner = 50 Mbit/s à 50 Gbit/s via un fournisseur ; les attachements sont régionaux et se lient à un Cloud Router.

**⚠️ Piège d'examen** — Plan de données : une *connexion* Interconnect est physique et limitée à une zone métropolitaine ; l'*attachement de VLAN* est l'objet régional routé. Une connexion à Chicago peut desservir des attachements vers des routeurs de n'importe quelle région (les coûts de trafic sortant diffèrent), mais le calcul du SLA prend en compte les zones métropolitaines et les domaines de disponibilité, pas seulement les régions.

---

## 4.2 Configurer un VPN IPsec de site à site {#42-configuring-a-site-to-site-ipsec-vpn}

> ⏱ ~60 min de pratique possible dans un projet bac à sable · 💰 ~$0,05/h par tunnel + trafic sortant · ⚙️ Nécessite : le profil VPC Foundation (socle VPC) comme premier côté

**Pourquoi l'examen s'y intéresse** — HA VPN (deux interfaces, 99,99 % avec une topologie de tunnel correcte, BGP uniquement) vs Classic VPN (interface unique, 99,9 %, prend en charge les tunnels statiques basés sur des stratégies ou des routes), VPN entre deux VPC et interaction avec le mode de routage dynamique.

**Comment RAD l'implémente** — Non implémenté par les modules du socle. Le Cloud Router déployé (`{net}-nat-gw-{region}`, ASN 64514) est techniquement capable d'héberger des sessions BGP VPN, et les sous-réseaux du VPC ainsi que la plage PSA (exportation de routes personnalisées déjà activée sur le peering) correspondent exactement à ce que vous annonceriez à un site distant.

**Essayez par vous-même**

1. Celui-ci peut être entièrement testé en lab : créez un deuxième VPC dans un projet bac à sable et configurez HA VPN entre celui-ci et le VPC RAD :

   ```bash
   # One HA VPN gateway per side (note: two interfaces each, automatically)
   gcloud compute vpn-gateways create rad-side-gw --network=vpc-network-<prefix> --region=us-central1
   gcloud compute vpn-gateways create remote-side-gw --network=scratch-vpc --region=us-central1

   gcloud compute routers create remote-router --network=scratch-vpc --region=us-central1 --asn=65010

   # Tunnels (repeat with interface 1 / peer counterpart for full HA)
   gcloud compute vpn-tunnels create rad-to-remote-0 \
     --region=us-central1 --vpn-gateway=rad-side-gw --interface=0 \
     --peer-gcp-gateway=remote-side-gw --shared-secret=SECRET \
     --router=vpc-network-<prefix>-nat-gw-us-central1 --ike-version=2

   gcloud compute routers add-interface vpc-network-<prefix>-nat-gw-us-central1 \
     --interface-name=if-tun0 --vpn-tunnel=rad-to-remote-0 \
     --ip-address=169.254.0.1 --mask-length=30 --region=us-central1
   gcloud compute routers add-bgp-peer vpc-network-<prefix>-nat-gw-us-central1 \
     --peer-name=remote-peer-0 --interface=if-tun0 \
     --peer-ip-address=169.254.0.2 --peer-asn=65010 --region=us-central1
   ```

2. Vérifiez : `gcloud compute vpn-tunnels describe rad-to-remote-0 --region=us-central1 --format="value(status)"` → `ESTABLISHED`, puis vérifiez les routes apprises avec `gcloud compute routers get-status`.
3. Vous savez que cela a fonctionné lorsqu'une VM (ou la VM du serveur NFS, tag `nfsserver`) dans le VPC RAD peut envoyer un ping à une VM du VPC bac à sable à travers le tunnel — n'oubliez pas que les règles de pare-feu intra-VPC n'autorisent que les blocs CIDR internes, ajoutez donc d'abord une règle d'autorisation entrante pour le bloc CIDR distant.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Un équipement sur site ne prend en charge que les VPN basés sur des stratégies avec routage statique. HA VPN ou Classic ?</summary>

A : Classic VPN — HA VPN nécessite BGP. Les tunnels statiques basés sur des stratégies ou des routes n'existent que sur Classic VPN (SLA de 99,9 %, obsolète pour les nouveaux déploiements dynamiques). La meilleure réponse à l'examen lorsque l'équipement *peut* utiliser BGP est toujours HA VPN avec deux tunnels pour 99,99 %.
</details>

<details>
<summary>Q2 : HA VPN est actif mais le site sur site ne peut pas atteindre l'adresse IP privée de Cloud SQL, contrairement aux VMs. Pourquoi ?</summary>

A : L'instance Cloud SQL réside dans le VPC *producteur* derrière le peering PSA. Les routes de peering ne sont pas annoncées via BGP à moins que le consommateur ne les exporte : activez l'exportation de routes personnalisées sur le peering PSA (RAD le fait déjà) **et** ajoutez le bloc /16 PSA aux routes personnalisées annoncées du Cloud Router — la plage PSA n'est pas un sous-réseau du VPC consommateur, l'annonce par défaut la manque donc.
</details>

**Au-delà des modules** — Étudiez les "Topologies HA VPN" (GCP↔GCP, GCP↔sur site avec 2 ou 4 tunnels, actif/actif vs actif/passif et l'inconvénient de la réduction de moitié de la bande passante), les chiffres IKE et le dépannage des tunnels (Section 5.2). Maîtrisez l'adressage BGP lien par lien (169.254.x.x/30 par interface de tunnel, comme dans les commandes ci-dessus).

**⚠️ Piège d'examen** — Créer deux tunnels à partir d'une *seule* interface de passerelle HA VPN vers le pair n'accorde pas le SLA de 99,99 % — celui-ci exige des tunnels provenant des **deux** interfaces de la passerelle HA VPN, reliés à des points de terminaison redondants chez le pair.

---

## 4.3 Configurer Cloud Router {#43-configuring-cloud-router}

> ⏱ ~30 min · 💰 aucun · ⚙️ Nécessite : le profil VPC Foundation (socle VPC)

**Pourquoi l'examen s'y intéresse** — Cloud Router est l'entité BGP derrière chaque topologie hybride dynamique : choix de l'ASN, MED (priorité des routes annoncées), routes personnalisées annoncées, priorité des routes apprises (`--advertised-route-priority`, ajustement de la priorité de base), BFD pour un basculement rapide, authentification MD5 et mode de sélection du meilleur chemin.

**Comment RAD l'implémente** — Partiellement. La plateforme crée un véritable Cloud Router nommé `{net}-nat-gw-{region}` avec l'ASN 64514 et aucun groupe annoncé, dont le seul consommateur est la passerelle Cloud NAT (NAT appliqué à tous les sous-réseaux et à toutes les plages IP). Le chemin intégré (inline) crée un Cloud Router simple sans aucune configuration BGP. Il n'y a pas de pairs BGP, pas d'annonces personnalisées et pas de BFD nulle part.

**Essayez par vous-même**

1. Inspectez le routeur en direct et ajoutez une annonce personnalisée (sans effet en l'absence de pairs — cela modifie ce qui *serait* annoncé) :

   ```bash
   gcloud compute routers describe vpc-network-<prefix>-nat-gw-us-central1 \
     --region=us-central1 --format="yaml(bgp,nats[].name)"
   gcloud compute routers update vpc-network-<prefix>-nat-gw-us-central1 \
     --region=us-central1 \
     --advertisement-mode=CUSTOM \
     --set-advertisement-groups=ALL_SUBNETS \
     --set-advertisement-ranges=<psa-range-cidr>=PSA-range
   gcloud compute routers get-status vpc-network-<prefix>-nat-gw-us-central1 \
     --region=us-central1
   ```

2. Vous savez que cela a fonctionné lorsque `describe` affiche `advertiseMode: CUSTOM` avec votre plage. Rétablissez l'état `--advertisement-mode=DEFAULT` par la suite pour éviter une dérive Terraform lors du prochain apply sur la plateforme.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Deux attachements Interconnect ; vous souhaitez que l'un soit privilégié pour le trafic *vers* le site sur site et que le site sur site privilégie un chemin *de retour*. Quels paramètres utiliser ?</summary>

A : Trafic entrant vers Google : le site sur site influence le choix de Google via le MED qu'il envoie ; la préférence du côté de Google pour des préfixes identiques appris suit la priorité de la route (dérivée du MED + coût inter-régional). Trafic sortant de Google : définissez l'objet `--advertised-route-priority` (MED envoyé par Google) par pair BGP — un MED inférieur = plus privilégié par le site sur site. Les questions d'asymétrie se résolvent presque toujours par "le MED dans chaque direction".
</details>

<details>
<summary>Q2 : Le basculement entre deux tunnels VPN prend environ 60 s. Comment le rendre inférieur à une seconde ?</summary>

A : Activez BFD sur les deux pairs BGP (`gcloud compute routers update-bgp-peer --bfd-session-initialization-mode=ACTIVE --bfd-min-transmit-interval=...`). Les temporisateurs de maintien BGP seuls prennent des dizaines de secondes ; BFD détecte une défaillance du plan de données en quelques centaines de millisecondes et supprime immédiatement la route.
</details>

**Au-delà des modules** — Étudiez la "Vue d'ensemble de Cloud Router" : règles d'ASN (plages privées 64512–65534 / 4200000000+ ; côté Google pour le peering de type PSA vs votre objet `--asn`), routage dynamique régional vs global et son impact sur les sous-réseaux annoncés par le routeur, authentification MD5 sur les sessions BGP, adressage BGP lien par lien, **routes personnalisées apprises** (`gcloud compute routers update-bgp-peer --set-custom-learned-route-ranges`, routes appliquées comme si elles étaient apprises du pair) et modes de sélection du meilleur chemin (hérité vs standard). Notez également que chaque routeur dédié au NAT (cas de RAD) compte tout de même dans les quotas de routeurs.

**⚠️ Piège d'examen** — Cloud Router annonce les routes de *sous-réseau* (selon le mode de routage) par défaut ; **les routes personnalisées, les plages de peering (comme le /16 PSA de RAD) et les plages secondaires en dehors de la portée du mode nécessitent le mode d'annonce CUSTOM**. "C'est dans le VPC, donc c'est annoncé" ne fonctionne pas pour les plages PSA.

---

## 4.4 Configurer Network Connectivity Center {#44-configuring-network-connectivity-center}

> ⏱ ~30 min d'étude · 💰 aucun · ⚙️ Nécessite : rien — conceptuel uniquement

**Pourquoi l'examen s'y intéresse** — L'angle NCC de la section 4 est l'angle *hybride* (par opposition à l'angle des spokes VPC de la section 2.3) : les attachements VPN/Interconnect en tant que spokes hybrides, le transfert de données de site à site à travers le backbone de Google, les appliances de routage (intégration SD-WAN) en tant que spokes établissant un peering BGP avec le Cloud Router, et les règles de transitivité.

**Comment RAD l'implémente** — Non implémenté par les modules du socle.

**Essayez par vous-même**

1. Si vous avez construit le lab HA VPN de la section 4.2, transformez-le en une topologie NCC dans le projet bac à sable :

   ```bash
   gcloud network-connectivity hubs create hybrid-hub
   gcloud network-connectivity spokes linked-vpn-tunnels create vpn-spoke \
     --hub=hybrid-hub --region=us-central1 \
     --vpn-tunnels=rad-to-remote-0,rad-to-remote-1 \
     --site-to-site-data-transfer
   gcloud network-connectivity spokes list --hub=hybrid-hub
   ```

2. Vous savez que cela a fonctionné lorsque le spoke affiche `ACTIVE` et que la table de routage du hub inclut les préfixes appris des tunnels.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Deux succursales, chacune connectée à GCP via VPN, ont besoin d'un trafic de succursale à succursale sans nouveaux circuits. Quelle est la solution ?</summary>

A : Un hub NCC avec les deux ensembles de tunnels VPN en tant que spokes hybrides et le transfert de données de site à site activé — le trafic des succursales transite par le backbone de Google entre les spokes. Sans NCC, deux tunnels VPN connectés à un même VPC ne transfèrent **pas** le trafic entre eux (un VPC n'est pas un routeur de transit pour les flux externes vers externes).
</details>

<details>
<summary>Q2 : Où s'intègrent les appliances de routage ?</summary>

A : Un spoke d'appliance de routage est une VM (généralement une appliance SD-WAN tierce) dans le VPC qui établit un peering BGP avec le Cloud Router ; NCC traite ensuite ses préfixes appris comme n'importe quel spoke hybride. C'est le modèle de réponse pour "intégrer notre infrastructure SD-WAN avec Google Cloud".
</details>

**Au-delà des modules** — Étudiez le "Transfert de données de site à site NCC" (régions prises en charge, facturation), la configuration BGP des appliances de routage, la combinaison de spokes VPC et de spokes hybrides (le hub fournit la transitivité que le peering n'a pas — mais les spokes VPC et hybrides interagissent selon des règles documentées, et non de manière inconditionnelle), et Private NAT sur le hub pour les plages de sites qui se chevauchent.

**⚠️ Piège d'examen** — "Peering VPC + VPN = le site sur site atteint le VPC appairé" est faux (non transitif). Les deux solutions prises en charge sont : exporter/importer des routes personnalisées à travers le peering avec le Cloud Router qui les annonce, ou restructurer avec des spokes NCC. Reconnaissez celle que le scénario permet.
