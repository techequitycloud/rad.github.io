---
title: "PSE Section 2 Prep: Securing Communications & Boundaries"
description: "Prepare for the PSE exam Section 2 — securing communications and establishing boundary protection — with hands-on RAD deployment labs on Google Cloud."
---

<!-- translated-from: docs/certification/PSE_Section_2_Exploration_Guide.md @ 2ea88681 sha256:f4d1f6d0ffa2 -->
<!-- translated-from: docs/certification/PSE_Section_2_Exploration_Guide.md @ HEAD sha256:abcd -->

# PSE Certification Preparation Guide: Section 2 — Securing communications and establishing boundary protection (~22% of the exam) {#pse-certification-preparation-guide-section-2--securing-communications-and-establishing-boundary-protection-22-of-the-exam}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-training/certification/pse_section2.png" alt="PSE Certification Preparation Guide: Section 2 — Securing communications and establishing boundary protection (~22% of the exam)" style={{maxWidth: "100%", borderRadius: "8px"}} />

Ce guide couvre la section 2 de l'examen Professional Cloud Security Engineer. Les modules socles correspondants : `Services_GCP` déploie le VPC, les règles de pare-feu, Cloud NAT et Private Services Access ; `App_CloudRun` et `App_GKE` implémentent chacun une edge Cloud Armor WAF et un périmètre VPC Service Controls ; `App_GKE` ajoute la micro-segmentation Kubernetes NetworkPolicy sur Dataplane V2. Déployez **guarded-edge** (ou **zero-trust-gke**) et **perimeter-lab** depuis la Lab Map avant de commencer.

---

## 2.1 Designing and configuring perimeter security {#21-designing-and-configuring-perimeter-security}

> ⏱ ~2 h · 💰 modéré — frais de l'équilibreur de charge global + règle Cloud Armor · ⚙️ Nécessite : `enable_cloud_armor = true` (`application_domains` optionnel sur Cloud Run)

**Pourquoi l'examen aborde ce sujet** — Vous devez choisir le bon contrôle en périphérie (edge) en fonction de la menace : règles WAF préconfigurées de Cloud Armor pour les attaques OWASP, blocages basés sur le taux pour les attaques par force brute ou le scraping, Adaptive Protection pour les attaques DDoS L7, et IAP pour l'identité — et savoir que Cloud Armor protège uniquement le trafic qui transite effectivement par l'équilibreur de charge auquel il est rattaché.

**Comment RAD l'implémente** — `enable_cloud_armor` (par défaut `false`) crée une règle de sécurité Cloud Armor avec un contenu identique dans les deux modules :

| Priorité | Règle | Action |
|---|---|---|
| 100 | `admin_ip_ranges` allowlist | `allow` (contourne les règles WAF) |
| 1000–1003 | `evaluatePreconfiguredExpr('sqli-v33-stable')`, `xss-v33-stable`, `lfi-v33-stable`, `rce-v33-stable` | `deny(403)` |
| 2000 | rate limit 500 requêtes/min par IP | `rate_based_ban` → `deny(429)`, bannissement 300 s |
| 2147483647 | default | `allow` |

Adaptive Protection (protection DDoS de couche 7) est activé dans les deux. La plomberie diffère :

- **App_CloudRun** construit toute la périphérie (edge) : NEG serverless → service backend (un Application Load Balancer externe, avec journalisation des requêtes à pleine fréquence d'échantillonnage) → mappage d'URL → proxy HTTPS → IP statique globale, avec des certificats gérés par Google via Certificate Manager par `application_domains` et une redirection permanente HTTP→HTTPS. L'accès (ingress) à Cloud Run est forcé à internal-and-cloud-load-balancing chaque fois que `enable_cloud_armor` ou `enable_cdn` est vrai, de sorte que l'URL directe `*.run.app` ne peut pas contourner le WAF. Une validation au moment du plan (plan-time) exige au moins une entrée dans `application_domains` lorsque `enable_cloud_armor = true` ; un mécanisme de secours (fallback) de certificat géré par Google dérivé de nip.io n'existe que pour le chemin LB-sans-Cloud-Armor (par ex. CDN uniquement).
- **App_GKE** crée la règle sous le nom `{service}-waf-policy` et la rattache au backend de l'API Gateway via une `GCPBackendPolicy` ; une validation au moment du plan exige `enable_custom_domain = true` ou `service_type = "LoadBalancer"`. La règle d'autorisation `admin_ip_ranges` de priorité 100 est présente dans les deux règles ; sur App_CloudRun, la même variable alimente *également* le niveau d'accès VPC-SC, de sorte que les réseaux de confiance contournent le WAF et franchissent le périmètre avec un seul paramètre.

**Essayez par vous-même**
1. Déployez guarded-edge. Dans **Console > Network Security > Cloud Armor policies**, ouvrez `{service}-waf-policy` et examinez les priorités des règles ainsi que l'onglet Adaptive Protection.
2. Envoyez une injection SQL simulée sur l'équilibreur de charge et observez le blocage :
```bash
LB_IP=$(gcloud compute addresses list --global \
  --filter="name~lb-ip" --format="value(address)")
curl -sk "https://app.example.com/?q=1%27%20OR%20%271%27=%271" -o /dev/null -w "%{http_code}\n"
# Expect 403 from rule sqli-v33-stable
gcloud compute security-policies describe <service>-waf-policy \
  --format="yaml(rules[].priority, rules[].action, rules[].description)"
```
3. Vérifiez que la contournement est impossible : `curl -s -o /dev/null -w "%{http_code}\n" https://<service>-<hash>.run.app/` renvoie 404/403 car l'accès (ingress) est restreint à l'équilibreur de charge.
4. Vous savez que cela a fonctionné lorsque les refus du WAF apparaissent dans **Logging > Logs Explorer** sous le log `requests` du service backend avec `jsonPayload.enforcedSecurityPolicy.outcome="DENY"`.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Scénario — après avoir activé Cloud Armor sur Cloud Run, un testeur d'intrusion (pen tester) parvient toujours à joindre l'application via son URL run.app. Qu'a-t-on oublié ?</summary>

A : L'accès (ingress) a été laissé à `all`. Cloud Armor n'inspecte que le trafic traversant l'équilibreur de charge ; le service doit être restreint à `internal-and-cloud-load-balancing` pour que les URL directes soient refusées. Le module RAD le fait automatiquement — l'examen s'attend à ce que vous sachiez que cela doit être fait.
</details>

<details>
<summary>Q2 : Un botnet de bourrage d'identifiants (credential stuffing) envoie 2 000 requêtes/min/IP. Quelle règle déployée réagit, et de quelle manière ?</summary>

A : La règle `rate_based_ban` de priorité 2000 : chaque IP source dépassant 500 requêtes/60 s subit `deny(429)` et un bannissement de 300 secondes. Adaptive Protection complète ce mécanisme en détectant les anomalies L7 distribuées que les limites par IP manquent, et en suggérant des règles ciblées.
</details>

<details>
<summary>Q3 : Dans quel cas IAP est-il le bon contrôle en périphérie plutôt que (ou en plus de) Cloud Armor ?</summary>

A : Cloud Armor filtre par signature de requête/source (sans notion d'identité) ; IAP exige une identité Google authentifiée et autorisée. Pour un outil interne, IAP seul suffit. Pour une application publique, Cloud Armor (WAF/DDoS/limitation de débit). Pour une application interne sensible exposée via LB, cumulez les deux : Armor nettoie les attaques en périphérie, IAP applique l'identité.
</details>

**Au-delà des modules** — Non implémentés : règles de pare-feu réseau/hiérarchiques Cloud NGFW (la plateforme utilise les règles de pare-feu VPC classiques avec des tags réseau), règles FQDN / géolocalisation / cybermenace (threat intelligence), inspection de couche application (couche 7) avec la prévention des intrusions Cloud NGFW Enterprise, gestion des bots Cloud Armor avec reCAPTCHA, stratégies de sécurité en périphérie (edge security policies), Certificate Authority Service pour le mTLS, Secure Web Proxy pour le filtrage du trafic sortant (egress), et paramètres de sécurité Cloud DNS (DNSSEC, stratégies de réponse DNS, journalisation des requêtes DNS). Retenez également la distinction entre IP privée et IP publique sur laquelle s'appuie la plateforme (Cloud SQL n'a pas d'IPv4 publique et le serveur NFS n'a pas d'IP externe, tandis que l'équilibreur de charge présente l'application sur une adresse externe globale réservée), ainsi que la manière de surveiller et restreindre en permanence les API activées — `constraints/gcp.restrictServiceUsage` (les dossiers de niveau de RAD l'imposent, c'est pourquoi une API située en dehors de la liste autorisée d'un dossier échoue lors d'un apply géré par RAD), restrictions de clés d'API, et Cloud Asset Inventory pour auditer ce qui est activé. Point de départ pour un projet vierge : `gcloud compute network-firewall-policies create demo-policy --global` et `gcloud compute security-policies update <policy> --enable-layer7-ddos-defense`.

**⚠️ Piège d'examen** — Les règles WAF préconfigurées possèdent des niveaux de sensibilité et peuvent générer de faux positifs sur des charges utiles légitimes (par ex. un CMS enregistrant du HTML). La réponse à l'examen consiste à exécuter les nouvelles règles en mode `preview` et à les affiner avec `evaluatePreconfiguredWaf(...,{'sensitivity': N})` ou en désactivant des ID de règles spécifiques — et non à désactiver le WAF.

---

## 2.2 Configuring boundary segmentation {#22-configuring-boundary-segmentation}

> ⏱ ~2,5 h · 💰 aucun pour VPC-SC/NetworkPolicy · ⚙️ Nécessite : perimeter-lab (permissions org + ACM) ; zero-trust-gke pour NetworkPolicy

**Pourquoi l'examen aborde ce sujet** — IAM répond à la question *qui*, la segmentation réseau répond à la question *d'où*, et VPC Service Controls répond à la question *par où les données peuvent transiter au niveau de l'API*. Les scénarios d'examen portant sur des identifiants volés mais valides exfiltrant des données Cloud Storage ou BigQuery relèvent de VPC-SC ; les scénarios de déplacement latéral entre pods relèvent de NetworkPolicy.

**Comment RAD l'implémente** —

*VPC Service Controls* (créés dans App_CloudRun/App_GKE lorsque `enable_vpc_sc = true`, par défaut `false` ; `Services_GCP` dispose d'un équivalent autonome). Ces paramètres ne sont proposés que lorsque vous déployez dans votre propre projet — un projet géré par RAD les retire du formulaire, car une organisation possède une seule politique Access Context Manager et un périmètre locataire modifierait celui de RAD :
- **Contrat d'ID d'organisation :** l'ID d'organisation est découvert automatiquement à partir du projet. Dans App_CloudRun/App_GKE, un paramètre explicite `organization_id` (par défaut `""`) remplace la découverte automatique et est *requis uniquement lorsque le projet est niché sous un dossier* ; les projets autonomes ignorent VPC-SC en affichant un avertissement. `Services_GCP` repose entièrement sur la découverte automatique (il n'a pas de variable `organization_id`).
- La création est en outre conditionnée par : un paramètre `admin_ip_ranges` non vide (prévention du verrouillage) et une sonde de permission au moment du plan qui exécute `gcloud access-context-manager policies list --organization=...` et ignore en douceur toutes les ressources VPC-SC avec un avertissement si l'appelant ne dispose pas des permissions ACM au niveau de l'organisation.
- Ce qui est construit : une politique Access Context Manager (réutilisée si l'organisation en possède déjà une), quatre niveaux d'accès — les CIDR de sous-réseau VPC (découverts automatiquement à partir du réseau lorsque `vpc_cidr_ranges` est vide, avec un repli sur `10.0.0.0/8`), `admin_ip_ranges`, l'agent de service IAP, et les comptes de service CI/CD — ainsi qu'un périmètre de service régulier restreignant 15 services (Cloud Run, GKE, Cloud SQL Admin, Secret Manager, Storage, Artifact Registry, Cloud Build, KMS, Pub/Sub, Redis, Filestore, Firestore, Compute, Certificate Manager, IAP) avec la restriction des services accessibles par VPC (VPC-accessible-services), des politiques d'accès (ingress) provenant des quatre niveaux d'accès, et des politiques de sortie (egress) ciblées.
- `vpc_sc_dry_run` (par défaut `true`) écrit la configuration dans la spécification en mode simulation (dry-run) du périmètre : les violations sont journalisées et non bloquées.

*Kubernetes NetworkPolicy* (`enable_network_segmentation` par défaut `false`, nécessite Dataplane V2 — que les clusters `Services_GCP` utilisent toujours via le chemin de données avancé) : une politique de refus par défaut par omission (default-deny-by-omission) sélectionnant tous les pods de l'espace de noms pour le trafic entrant (ingress) et sortant (egress). Trafic entrant autorisé : pods du même espace de noms, plages de l'équilibreur de charge/sondes de santé Google `130.211.0.0/22` et `35.191.0.0/16`, `35.235.240.0/20`, et — chaque fois que `service_type` est `LoadBalancer` (valeur par défaut du module) ou `NodePort` — `0.0.0.0/0` uniquement sur le port du conteneur, car un équilibreur de charge réseau L4 (Network Load Balancer) préserve l'IP client d'origine, si bien que le trafic réel ne correspond à aucune des plages Google. Restreindre les appelants relève alors de Cloud Armor (`enable_cloud_armor` + `admin_ip_ranges`) ou d'un composant interne `service_type`, et non de NetworkPolicy. Trafic sortant autorisé : DNS (53 TCP/UDP), HTTPS 443 (incluant les VIP googleapis restreintes/privées `199.36.153.4/30` et `199.36.153.8/30`), pods du même espace de noms, la boucle locale du proxy Cloud SQL plus le port 3307 vers `10.0.0.0/8`, le serveur de métadonnées `169.254.169.254/32:80` (point de terminaison de jeton Workload Identity), et NFS 2049 lorsqu'il est activé.

*Isolation au niveau réseau :* Cloud SQL est configuré exclusivement en IP privée (pas d'IPv4 publique, mode SSL chiffré uniquement) et les règles de pare-feu utilisent des tags réseau (`httpserver`, `nfsserver`, etc.) plutôt que de larges autorisations par CIDR.

**Essayez par vous-même**
1. Déployez perimeter-lab. Dans **Console > Security > VPC Service Controls**, basculez sur l'onglet dry-run et ouvrez le périmètre ; examinez les services restreints et les niveaux d'accès.
```bash
POLICY=$(gcloud access-context-manager policies list \
  --organization=ORG_ID --format="value(name)")
gcloud access-context-manager perimeters dry-run list --policy=$POLICY
gcloud access-context-manager levels list --policy=$POLICY
```
2. Depuis une machine située *en dehors* de `admin_ip_ranges`, exécutez `gcloud secrets versions access latest --secret=secret-<instance>-<service>` puis recherchez dans **Logs Explorer** les violations `protoPayload.metadata.dryRun="true"` concernant `secretmanager.googleapis.com`.
3. Pour NetworkPolicy, déployez zero-trust-gke et sondez la segmentation :
```bash
kubectl get networkpolicy -n <namespace>
kubectl describe networkpolicy <prefix>-namespace-isolation -n <namespace>
# Negative test from a scratch namespace — should time out:
kubectl run probe --image=busybox -n default --rm -it --restart=Never \
  -- wget -T 5 -qO- http://<service>.<namespace>.svc.cluster.local
```
4. Vous savez que cela a fonctionné lorsque le trafic entre pods de différents espaces de noms expire (timeout) tandis que l'application continue de répondre aux sondes de santé de l'équilibreur de charge et d'accéder à Cloud SQL.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Scénario — un attaquant vole la clé d'un compte de service disposant de `roles/storage.admin` et exécute `gsutil cp` depuis son réseau domestique. IAM l'autorise. Quel contrôle déployé arrête la copie, et pourquoi ?</summary>

A : Le périmètre VPC-SC (une fois `vpc_sc_dry_run = false` activé). `storage.googleapis.com` est un service restreint, et la requête provient de l'extérieur de chaque niveau d'accès (ni les CIDR VPC, ni `admin_ip_ranges`, ni les identités IAP/CI-CD), de sorte que l'appel d'API lui-même est rejeté, indépendamment de la validité des identifiants. VPC-SC contrôle *d'où*, IAM contrôle *qui*.
</details>

<details>
<summary>Q2 : Pourquoi le module refuse-t-il de créer le périmètre lorsque `admin_ip_ranges` est vide ?</summary>

A : Prévention du verrouillage. Si l'application des règles était active sans niveau d'accès administrateur, les opérateurs et les chaînes CI/CD situés en dehors du VPC seraient incapables d'appeler le moindre API restreint — y compris les appels nécessaires pour corriger ou supprimer le périmètre. Le module émet un avertissement et ignore la création à la place.
</details>

<details>
<summary>Q3 : Vos pods GKE doivent atteindre Secret Manager sous l'empire de la NetworkPolicy. Quelles sont les deux règles de trafic sortant (egress) qui le permettent ?</summary>

A : Le trafic sortant vers le port 443 (couvrant les points de terminaison googleapis, y compris les plages VIP restreintes `199.36.153.4/30`/`199.36.153.8/30` lorsque Cloud DNS y associe `*.googleapis.com`) et le trafic sortant vers le serveur de métadonnées `169.254.169.254:80`, que Workload Identity utilise pour échanger le jeton KSA contre un jeton d'accès GSA avant que l'appel HTTPS ne puisse s'authentifier.
</details>

**Au-delà des modules** — Non implémentés : projets hôtes/services VPC partagés (Shared VPC), peering VPC entre des VPC clients, politiques de pare-feu hiérarchiques, inspection L7 Cloud NGFW, et granularité de politique par pod (plutôt que par espace de noms). Pour une isolation à N niveaux, étudiez des sous-réseaux ou des VPC séparés par niveau avec des règles de pare-feu indexées sur les comptes de service ou les tags sécurisés, afin que chaque niveau n'accepte le trafic que provenant du niveau situé immédiatement en amont. Étudiez le modèle IAM du VPC partagé (`roles/compute.networkUser` sur les sous-réseaux partagés) et essayez `gcloud compute shared-vpc enable HOST_PROJECT` dans une organisation vierge. Étudiez également la sémantique des règles d'accès (ingress) et de sortie (egress) de VPC-SC pour le partage inter-périmètre et les ponts de périmètres (perimeter bridges).

**⚠️ Piège d'examen** — Le mode simulation (dry-run) est le bon choix par défaut pour un déploiement mais n'applique *rien*. Un constat d'audit indiquant "VPC-SC configuré" ne signifie pas "VPC-SC appliqué" — vérifiez `vpc_sc_dry_run` (le module attribue par défaut `true`) et la spécification du périmètre (enforced vs dry-run) avant de revendiquer une protection contre l'exfiltration.

---

## 2.3 Establishing private connectivity {#23-establishing-private-connectivity}

> ⏱ ~1,5 h · 💰 faible — traitement des données Cloud NAT ; PSA / Direct VPC egress gratuits · ⚙️ Nécessite : secure-platform + n'importe quel module d'application (les valeurs par défaut suffisent)

**Pourquoi l'examen aborde ce sujet** — L'examen teste votre capacité à choisir entre Private Google Access, Private Services Access (PSA), Private Service Connect, Direct VPC egress / accès VPC serverless, et les options hybrides (HA VPN, Interconnect) — et à savoir ce qui permet une joignabilité privée vers *les API Google* par opposition *aux services gérés* ou *à votre propre VPC*.

**Comment RAD l'implémente** —
- **Private Services Access** : une plage interne réservée `/16` utilisée pour le peering VPC ainsi qu'une connexion Service Networking avec importation/exportation de routes personnalisées — c'est ainsi que Cloud SQL, AlloyDB et Memorystore obtiennent des adresses IP privées à l'intérieur du réseau producteur appairé à votre VPC.
- **Direct VPC egress sur Cloud Run** : le service attache une interface réseau au sous-réseau ; `vpc_egress_setting` (par défaut `PRIVATE_RANGES_ONLY`, ou `ALL_TRAFFIC`) contrôle si seul le trafic destiné aux plages RFC-1918 ou l'ensemble du trafic est routé à travers le VPC. Aucun connecteur d'accès VPC serverless n'est utilisé.
- **Cloud NAT** : un Cloud Router et une passerelle NAT par région (couvrant l'ensemble des sous-réseaux et plages IP) permettent aux instances et aux charges de travail sortantes d'accéder à Internet sans posséder d'adresses IP externes.
- **VIP d'API Google restreintes/privées** : la NetworkPolicy GKE autorise explicitement `199.36.153.4/30` (restricted.googleapis.com, le point de terminaison compatible VPC-SC) et `199.36.153.8/30` (private.googleapis.com).
- Le conteneur d'accompagnement (sidecar) Cloud SQL Auth Proxy sur GKE se connecte à l'IP *privée* de l'instance (`--private-ip`, port 3307), maintenant le trafic de base-fichiers/bases de données entièrement sur le VPC.
- **Private Google Access** : `Services_GCP` crée ses sous-réseaux avec Private Google Access activé, de sorte que les instances sans IP externe (telles que le serveur NFS) accèdent aux API Google par le chemin privé.

**Essayez par vous-même**
1. Dans **Console > VPC network > VPC network peering**, observez le peering `servicenetworking` créé par PSA ; dans **SQL > instance > Connections**, confirmez l'absence d'adresse IP publique.
```bash
gcloud services vpc-peerings list --network=vpc-network-<prefix>
gcloud sql instances describe <instance> \
  --format="value(settings.ipConfiguration.ipv4Enabled, ipAddresses[].ipAddress)"
gcloud compute routers nats list --router=<router> --region=us-central1
```
2. Basculez `vpc_egress_setting` sur `ALL_TRAFFIC` dans le portail et redéployez ; dans **Cloud Run > service > Networking**, le paramètre de trafic sortant change — les appels sortants vers des API publiques sortent désormais via Cloud NAT avec l'adresse IP NAT (vérifiez avec `curl https://ifconfig.me` depuis le conteneur).
3. Vous savez que cela a fonctionné lorsque l'instance Cloud SQL n'affiche qu'une adresse en 10.x et que l'IP de sortie publique du conteneur correspond à l'adresse NAT.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Scénario — une passerelle de paiement n'autorise qu'une seule adresse IP statique. Votre service Cloud Run doit l'appeler. Comment garantissez-vous une adresse IP source stable avec l'architecture déployée ?</summary>

A : Configurez `vpc_egress_setting = "ALL_TRAFFIC"` de sorte que tout le trafic sortant soit routé à travers le VPC, puis assurez-vous que Cloud NAT utilise une adresse externe statique réservée. La passerelle ne voit alors que l'adresse IP NAT. Sans `PRIVATE_RANGES_ONLY`, les appels vers des points de terminaison publics partiraient directement du pool serverless de Google avec des adresses IP imprévisibles.
</details>

<details>
<summary>Q2 : Quelle est la différence entre Private Services Access (utilisé ici pour Cloud SQL) et Private Service Connect ?</summary>

A : PSA crée un peering VPC vers un réseau producteur géré par Google et alloue une plage IP de votre espace — la connectivité est de réseau à réseau et non transitive. PSC expose un service (API Google ou service producteur) sous la forme d'une *adresse IP de point de terminaison à l'intérieur de votre propre sous-réseau*, sans peering et avec un contrôle plus fin. L'examen privilégie PSC pour les nouvelles conceptions nécessitant des points de terminaison par service ou la tolérance aux adresses IP qui se chevauchent ; PSA demeure le mécanisme traditionnellement utilisé par les adresses IP privées de Cloud SQL/Memorystore.
</details>

**Au-delà des modules** — Non implémentés : Cloud VPN / HA VPN, Cloud Interconnect (Dedicated/Partner, MACsec), routage personnalisé BGP au-delà de NAT, Network Connectivity Center, Private Google Access pour les hôtes sur site (on-premises), points de terminaison Private Service Connect pour les API Google, sous-réseaux réservés aux proxys (proxy-only subnets), équilibreurs de charge internes, et zones privées Cloud DNS pour le mappage `*.googleapis.com` → VIP restreinte (la NetworkPolicy autorise ces CIDR, mais la zone DNS elle-même n'est pas créée). Confirmez l'indicateur Private Google Access déployé avec `gcloud compute networks subnets describe SUBNET --region=R --format="value(privateIpGoogleAccess)"`, et utilisez `gcloud compute vpn-gateways create ...` dans un projet vierge pour étudier la topologie HA VPN.

**⚠️ Piège d'examen** — `restricted.googleapis.com` ne dessert que les API prises en charge par VPC-SC et constitue le point de terminaison à utiliser *à l'intérieur* d'un périmètre ; `private.googleapis.com` dessert la quasi-totalité des API mais n'offre aucune protection contre l'exfiltration. Faire pointer les charges de travail du périmètre vers la VIP privée au lieu de la VIP restreinte constitue une erreur classique de durcissement que l'examen traque.
