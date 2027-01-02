---
title: "Guide financier"
description: "Guide financier de la plateforme RAD — paramètres de tarification et de crédits, attributions de crédits et codes d'événements, revenus et versements, rapprochement des coûts Google Cloud et supervision des sessions de lab."
---

<!-- translated-from: docs/guides/finance-guide.md @ ce7fdd13 sha256:b2cb1c28231d -->

# Guide financier {#finance-guide}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/guides/Finance_Guide.png" alt="Guide financier" style={{maxWidth: "100%", borderRadius: "8px"}} />

Ce guide s'adresse aux personnes disposant du rôle **Finance**, qui gèrent la configuration de facturation de RAD, exécutent les rapports de revenus et de versements, et rapprochent les coûts cloud. Vous débutez sur RAD ? Commencez par [Utiliser RAD](using-rad.md).

Le rôle Finance est accordé par un administrateur en plus d'un compte ordinaire, ce qui vous permet de conserver toutes les fonctionnalités d'un utilisateur inscrit. Lorsque vous vous connectez en tant que Finance, vous arrivez sur la page **Billing** (Facturation). Votre barre de navigation affiche d'abord **Billing** (Facturation), **Labs** et **Audit Log** (Journal d'audit), puis les éléments du quotidien que votre compte possède également — **Credits** (Crédits), **Deployments** (Déploiements) et **Solutions** pour un compte utilisateur ordinaire —, et enfin **Pricing** (Tarifs) et **Help** (Aide). (**Labs** n'apparaît que lorsque les sessions de lab sont activées, et **Setup Requests** (Demandes de configuration) et **Support Tickets** (Tickets de support) sont des onglets situés dans la page Aide.)

## Ce que vous pouvez faire {#what-you-can-do}

- Créer et modifier des abonnements (forfaits) et leurs prix par fournisseur (**Subscription Tiers**).
- Configurer l'économie des crédits — crédits par unité, frais, remises et partages de revenus (**Credit Settings**).
- Ajuster le solde de crédits de tout autre utilisateur (**Credit Management**).
- Émettre des **Event Codes** (Codes d'événement) qui offrent des crédits gratuits aux participants d'événements.
- Approuver ou rejeter les demandes des clients pour que RAD prenne en charge leurs propres projets Google Cloud (**Linked Projects**), définir le taux de TVA de chaque client, ses détails fiscaux et son sous-compte de facturation (**Customer Billing**), et déclarer la TVA collectée (**VAT Report**).
- Créditer les paiements pris en charge par le fournisseur mais jamais crédités par RAD (**Missing Payments**).
- Établir des rapports sur **Module Revenue** (Revenus des modules), et examiner et payer les commissions des agents (**Agent Revenue**).
- Examiner les coûts des projets gérés par RAD pour chaque client (**Project Transactions**) et les coûts GCP à l'échelle de l'organisation (**Project Invoices**).
- Consulter les totaux des versements par bénéficiaire (**Payout Summary**).
- Superviser les sessions de lab de chaque formateur et en clôturer une pour stopper ses dépenses (**Labs**).
- Consulter chaque projet client sur la plateforme — qui l'exécute, pour quel client, son statut et son portefeuille —, en mode lecture seule, sous **Solutions → Managed Environments → Client projects → All client projects** (tant que les projets clients sont activés).
- Afficher tous les utilisateurs ainsi que les listes complètes des agents et des partenaires ; effectuer des modifications limitées sur les utilisateurs.
- Traiter les files d'attente de configuration gérée (managed setup) et de tickets de support (onglets de la page Aide).
- Examiner les entrées liées à l'argent dans l'**Audit Log** (Journal d'audit).

## La page Facturation {#the-billing-page}

Ouvrez **Billing** (Facturation) depuis la barre de navigation. Elle comporte treize onglets, dans cet ordre : **Subscription Tiers**, **Credit Settings**, **Credit Management**, **Event Codes**, **Linked Projects**, **Customer Billing**, **VAT Report**, **Missing Payments**, **Module Revenue**, **Agent Revenue**, **Project Transactions**, **Project Invoices** et **Payout Summary**. Chacun est décrit ci-dessous.

Les onglets affichés dépendent de deux interrupteurs de la plateforme. **Event Codes**, **Linked Projects**, **Customer Billing**, **VAT Report** et **Missing Payments** sont toujours affichés ; tous les autres onglets nécessitent que **Enable Subscription** soit activé, et **Project Transactions** et **Project Invoices** nécessitent également que **Enable Project Credits** soit activé. La page s'ouvre toujours sur le premier onglet que vous pouvez utiliser — lorsque les abonnements sont désactivés, il s'agit de **Event Codes**. **Linked Projects**, **Customer Billing**, **VAT Report** et **Missing Payments** sont réservés au rôle Finance : les administrateurs ne les voient pas.

### Paliers d'abonnement {#subscription-tiers}

Gérez les forfaits de crédits récurrents (paliers) auxquels les utilisateurs peuvent s'abonner. Chaque plan accorde un nombre défini de crédits par cycle de facturation.

1. Accédez à **Billing** > **Subscription Tiers**.
2. Cliquez pour **créer** un nouveau palier ou sélectionnez-en un existant pour le **modifier**.
3. Définissez le nom du forfait, son prix et les crédits qu'il accorde. Le formulaire indique ce que ce prix achèterait au taux de crédits par unité actuel, ce qui vous permet de voir si le palier est plus avantageux qu'une recharge directe. Ensuite, sur chaque onglet de fournisseur, collez l'identifiant du prix correspondant que vous avez **déjà créé dans le propre tableau de bord de ce fournisseur** — **Price ID** pour Stripe, **Plan ID** pour Flutterwave. Le prix et les crédits sont partagés par les deux fournisseurs ; seul l'identifiant diffère.
4. Enregistrez le palier. Mettez à jour ou supprimez des paliers au fur et à mesure que vos offres évoluent.

Au-dessus du tableau des paliers se trouve un panneau **Payment Providers** (Fournisseurs de paiement). Utilisez-le pour activer ou désactiver **Stripe** et **Flutterwave** — l'onglet d'un fournisseur dans le tableau des paliers reste désactivé tant que ce fournisseur est désactivé, et aucun des deux ne peut être activé tant que les crédits et les abonnements ne le sont pas tous les deux. **Flutterwave Subscriptions** (utilisable uniquement lorsque Flutterwave est activé) détermine si de nouveaux abonnements peuvent être démarrés avec Flutterwave ; lorsqu'il est désactivé, Flutterwave n'accepte que les recharges de crédits et les abonnés Flutterwave existants ne sont pas affectés. Le même panneau contient **Reset Subscription Credits** : laissez-le désactivé pour que les crédits d'abonnement inutilisés soient reportés sur le cycle de facturation suivant ; activez-le pour que l'allocation soit remplacée à chaque renouvellement au lieu d'y être ajoutée. Les crédits de recharge ne sont jamais affectés dans un sens ou dans l'autre.

Les abonnements n'accordent que des crédits — ils n'accordent pas le rôle de partenaire.

### Paramètres de crédits {#credit-settings}

Configurez les paramètres globaux de l'économie des crédits.

1. Accédez à **Billing** > **Credit Settings**.
2. Définissez la valeur **credits-per-unit** (comment les crédits correspondent à la devise).
3. Définissez les **partages de revenus** (revenue shares) — le pourcentage de revenus alloué aux **agents** parrains (Agent Revenue Share) et aux **partenaires** de modules (Partner Revenue Share). **Agent referral discount** et **Agent referral discount length** définissent ce qu'obtient un client qui s'inscrit via le lien d'un agent : un pourcentage de remise sur les frais de module (de 0 à 50 ; 0, la valeur par défaut, signifie aucune offre) pendant 1 à 24 mois à compter de l'inscription. Chaque client conserve l'offre avec laquelle il s'est inscrit : une modification ne s'applique donc qu'aux nouveaux parrainages. Elle ne s'applique jamais aux labs, aux projets clients ni au supplément de projet, et la commission est calculée sur les frais après remise. Si vous détenez aussi le rôle Agent, vous ne pouvez pas la modifier.
4. Configurez le reste de l'économie à partir du même onglet. Chaque paramètre dispose de son propre petit formulaire doté de son propre bouton Enregistrer, ce qui vous permet d'en modifier un sans toucher aux autres : les attributions de crédits gratuits (Inscription,Mensuel, Parrainage et la limite de parrainage ; un bonus de parrainage est versé, et décompté de la limite mensuelle, lorsque l'utilisateur parrainé effectue pour la première fois un déploiement ou une mise à jour réussi(e) d'un module d'application, ou achète des crédits, dans les 90 jours suivant son inscription, et les agents sont exemptés de cette limite), le montant de **Minimum Top-up** (le plus petit achat unique en dollars américains : 10 $ par défaut, entre 1 $ et 1 000 $), le déclencheur de crédit faible et **Low Credit Alerts per Top-up** (le nombre d'e-mails de crédit faible qu'un utilisateur reçoit chaque fois que son solde passe sous le déclencheur, au plus un par jour : 1 par défaut, entre 0 et 30, où 0 signifie aucune limite ; plus aucun n'est envoyé tant que l'utilisateur n'a pas rechargé jusqu'au déclencheur ou au-delà puis n'est pas repassé en dessous, tel que constaté par la vérification quotidienne de 00:20 UTC), les crédits par heure (utilisés uniquement pour les sessions de lab, les projets clients, les builds échoués au-delà de l'allocation journalière ci-dessous, et lorsque la facturation des builds à la minute est cochée), la taille du **starter pack** (150 crédits par défaut, soit 15 $ à raison de 10 crédits par dollar : le premier achat proposé aux utilisateurs, dimensionné pour franchir le plancher du bac à sable (sandbox) de 100 crédits avec une marge de manœuvre en cours d'exécution ; il n'est proposé que lorsque son achat franchit le plancher du palier dans lequel l'utilisateur déploie, faute de quoi le véritable manque à gagner est affiché à l'utilisateur), l'interrupteur **Monthly Credits Only for Active Users** et sa fenêtre d'activité **Monthly Credits Activity Window** (activé, 30 jours : l'attribution mensuelle est réservée uniquement aux utilisateurs ayant effectué un build réussi (un déploiement, une mise à jour ou une suppression) ou un achat au cours de cette fenêtre), l'avertissement d'expiration des crédits mensuels **Monthly Credits Lapse Warning** (activé par défaut : au cours des 5 derniers jours du mois, les utilisateurs qui risquent de rater les crédits mensuels reçoivent un e-mail indiquant qu'un build réussi ou un achat avant le 1er les leur conserve), les quatre frais de module (CR et GKE, frais et frais de configuration), la réduction pour module géré par RAD (RAD-Managed Module Discount), la réserve de crédits de déploiement (deploy credit buffer), les planchers d'admission Sandbox/Development/Production/Lab et les budgets de projets mensuels, la marge de crédit du projet, les trois paramètres de projets liés (**Linked Project Margin**, 10 % par défaut et entre 0 % et 100 %, ajoutés au tarif public de Google pour le propre projet lié d'un client ; **Linked Project Floor**, 2 500 crédits par défaut ; et **Linked Project Floor (days of spend)**, 7 par défaut — un client lié doit détenir le plus élevé entre le plancher fixe et ce nombre de jours de ses dépenses récentes), l'intervalle d'actualisation du déploiement, **Billing Reconciliation Alert** (en dollars américains, 1 par défaut, jusqu'à 10 000 : RAD alerte ses administrateurs lorsqu'un montant de coûts Google Cloud supérieur à celui-ci au cours d'une même fenêtre de facturation n'a pas pu être attribué à qui que ce soit), et les valeurs de départ pour le calculateur de ROI. La limite de parrainage (**Referral Rewards**) accepte trois types de valeurs : **-1** signifie illimité, **0** désactive le programme de parrainage (aucun crédit de parrainage, et la section **Parrainer et gagner** disparaît du profil, ainsi que son raccourci sur l'onglet Crédits), et un nombre positif correspond au nombre mensuel de parrainages pour lesquels chaque parrain gagne des crédits. Les agents sont exemptés de ce plafond mensuel. Les **remises sur les lots de solutions** (solution bundle discounts) ne disposent d'aucun contrôle sur cet onglet : les frais de module d'une solution bénéficient d'une remise de 15 % pour trois ou quatre membres, de 20 % pour cinq ou six et de 25 % pour sept ou plus (si le client annule des membres avant qu'ils ne déploient, les membres restant à facturer sont re tarifiés selon la remise du lot inférieur), et la modification de ces paliers relève d'une modification des paramètres par un administrateur (`solutionBundleDiscountTiers`), et non d'un formulaire présent ici.
5. Définissez la manière dont les déploiements paient les builds, sur les cartes **Build pricing** situées à côté de Credits per Hour :
   - **Charge build time per minute** — décoché par défaut, ce qui signifie que **les builds sont compris dans le prix** : un déploiement ne paie que ses frais de module ; les mises à jour sont gratuites jusqu'à **Updates Included per Month** (5) pour chaque déploiement, puis **Price of Each Further Update** (2 crédits) ; les destructions, purges et builds échoués sont gratuits, dans la limite des builds échoués ci-dessous ; Project_GCP et Services_GCP sont inclus sous une application et coûtent **Project_GCP on Its Own** (10) et **Services_GCP on Its Own** (20) lorsqu'ils sont déployés seuls. Cocher cette option rétablit la facturation à la minute au tarif des crédits par heure.
   - **Builds One User May Run at Once** — 3 par défaut (1 à 100). Un déploiement ou une mise à jour supplémentaire est refusé jusqu'à ce que l'un des builds de cet utilisateur se termine ; une suppression (teardown) ou une purge ne sont jamais refusées, et les applications d'une solution ne se bloquent jamais entre elles. Les administrateurs et le provisionnement des labs sont exemptés.
   - **Free Failed Builds per User per Day** — 10 par défaut (0 à 1 000), comptabilisés par jour UTC. Au-delà, un utilisateur qui détient des crédits achetés est facturé à la minute (au tarif des crédits par heure) pour chaque déploiement ou mise à jour échoué(e) supplémentaire, et un utilisateur n'en ayant aucun se voit refuser de nouveaux builds jusqu'au jour UTC suivant. Les échecs causés par RAD ou Google, ainsi que les suppressions échouées, ne comptent jamais. Les suppressions et purges sont toujours autorisées.
   - **Free Build Minutes per Day (No Purchased Credits)** — 120 par défaut (0 à 10 000), comptabilisés par jour UTC sur l'ensemble des builds d'un utilisateur qui ne détient aucun crédit acheté, qu'ils soient réussis ou non. Au-delà, les nouveaux déploiements et mises à jour de cet utilisateur attendent le jour UTC suivant, ou qu'il achète des crédits ; les suppressions et purges sont toujours autorisées. Cela limite ce qu'un compte gratuit peut coûter à RAD en temps de build. Les administrateurs et le provisionnement des labs sont exemptés.
   - **Désactiver une limite.** Définissez **Free Build Minutes per Day** sur **0** pour désactiver cette allocation. Les deux autres ne disposent pas d'interrupteur d'arrêt : définissez-les plutôt sur leur maximum (0 build échoué gratuit ne désactive pas cette limite — cela signifie qu'aucun build échoué n'est gratuit).
   - **First deployment free** — activé par défaut : le premier déploiement réussi d'un module par chaque utilisateur est exonéré de ses frais de module, quel que soit l'éditeur du module, une seule fois par utilisateur. **First Deployment Free: Fee Cap (0 = No Cap)** permet de limiter l'offre aux modules dont les frais ne dépassent pas le plafond ; il est défini sur 0 (pas de plafond) par défaut. Cela s'applique à un module d'application payé par les propres crédits de l'utilisateur (dans une solution, le premier membre à réussir), mais jamais à une session de lab ou à un projet client. Project_GCP et Services_GCP déployés seuls ne sont jamais gratuits : ils sont facturés à leur prix forfaitaire (10 et 20 crédits par défaut) et n'épuisent pas l'offre.
   - **Free Plan** — ce qu'obtient un compte sans acheter de crédits. **Standard** est la valeur par défaut et ne change rien. Une modification s'applique à ce qui est accepté à partir de ce moment : un déploiement déjà confirmé est facturé selon les conditions en vigueur lors de sa confirmation.

     | | Standard | Monthly free deployments (déploiements gratuits mensuels) | Awarded credits (crédits offerts) |
     | --- | --- | --- | --- |
     | Crédits d'inscription et mensuels | Selon les réglages | Aucun, quels que soient les montants ; ceux du mois précédent expirent le 1er | Selon les réglages |
     | Déploiements et mises à jour gratuits par mois | Aucun | 5 déploiements et 10 mises à jour par défaut | Aucun |
     | Premier déploiement gratuit | Selon les réglages | Ne s'applique pas | Ne s'applique pas |
     | Mise à jour qui ne change que la version (pas vers une version plus ancienne) | Facturée selon les réglages | Gratuite | Gratuite |
     | Fonctionnalités d'IA | Crédits achetés ou rôle interne | Aussi avec des crédits gratuits, ou s'il reste des déploiements gratuits ce mois-ci, une fois l'adresse e-mail vérifiée | Aussi avec des crédits gratuits, une fois l'adresse e-mail vérifiée |

     Avec **Monthly free deployments**, les réglages **Free Plan: Deployments per Month**, **Free Plan: Updates per Month** et **Free Plan: Most Apps in a Free Solution** fixent les chiffres. Ils sont comptés par compte et par projet, projets propres aux clients et projets gérés par RAD confondus, et se renouvellent le 1er (UTC). Une solution compte pour un seul déploiement, et un déploiement qui ne s'installe jamais est restitué. Si vous réglez les déploiements sur 0, les clients sans crédits ne peuvent rien déployer ni utiliser l'IA : choisissez plutôt **Awarded credits** pour leur donner des crédits.

     Sur un projet géré par RAD, seul le **module** peut être gratuit. Les **coûts de fonctionnement du projet** (ses frais de projet uniques, le solde acheté minimum, l'utilisation horaire et la TVA correspondante) proviennent toujours de crédits achetés, quel que soit le plan. Les **services partagés** que RAD met en place pour une application gratuite sont gratuits avec elle, là comme sur le propre projet d'un client, et n'utilisent aucun déploiement gratuit supplémentaire ; si l'application n'est pas gratuite, leurs frais sont facturés comme d'habitude. Les labs, les projets clients et les modules payants d'un partenaire externe ne sont jamais couverts. Un déploiement gratuit nécessite une adresse e-mail vérifiée.

     Le propre projet d'un client pour lequel RAD paie Google (**Linked Projects**) conserve les règles **Standard** avec tous les plans : aucun déploiement ni mise à jour gratuits, et « premier déploiement gratuit » selon les réglages.

     Avec **Awarded credits**, un client qui ne détient que des crédits offerts peut relancer un déploiement **en échec** avec **Update** lorsque ces crédits couvrent le coût de la relance : les frais de module s'ils n'ont jamais été facturés, et les éventuels frais de build ou de mise à jour. Les crédits sont bloqués pendant la relance et ne peuvent donc pas être dépensés deux fois. La TVA, un module vendu uniquement contre des crédits achetés et tout ce qui se trouve sur un projet géré par RAD nécessitent toujours des crédits achetés, de même que la modification des paramètres d'un déploiement qui fonctionne. Les limites quotidiennes sur les builds en échec et les minutes de build, ainsi que la limite de builds simultanés, s'appliquent comme d'habitude.

     Les services partagés installés gratuitement avec une application consomment ce déploiement gratuit même si l'application elle-même est ensuite annulée ou échoue ; relancer l'application est gratuit. Avec **Awarded credits**, si le montant des crédits mensuels est absent ou n'est pas un nombre, l'exécution du 1er n'attribue rien, efface tout de même les crédits offerts du mois précédent et consigne une erreur. Les comptes admis aux fonctionnalités d'IA par le plan gratuit reçoivent le plus petit chiffre quotidien indiqué sous **AI limits**. Les bonus de parrainage et les codes d'événement ne sont pas concernés par le plan.

   Les sessions de lab et les portefeuilles de projets clients continuent d'être facturés pour le temps de build à la minute au tarif des crédits par heure.
   - Modifier **Charge build time per minute** modifie une condition tarifaire publiée, de sorte que le formulaire vous demande de **Confirmer** avant d'enregistrer. Mettez à jour la page des tarifs, les conditions générales et les guides en conséquence.
6. Décidez de la facturation d'un **déploiement échoué** sur la carte **Failed Deployments**. Elle comporte deux interrupteurs indépendants, et chaque libellé indique son propre résultat (« Build cost charged » / « Build cost not charged » (Coût de build facturé / non facturé), « Module fee charged » / « Module fee not charged » (Frais de module facturés / non facturés)) :
   - **Build cost** — indique si le temps Cloud Build mesuré d'un nouveau déploiement qui échoue ou est annulé est facturé. Cela n'importe que lorsque la facturation des builds à la minute est cochée (ainsi que pour les portefeuilles de lab et de projets clients) ; lorsque les builds sont inclus, un build échoué est gratuit jusqu'à **Free Failed Builds per User per Day** ; au-delà, un nouveau déploiement ou une mise à jour qui échoue est facturé à la minute pour un utilisateur disposant de crédits achetés, quel que soit l'état de cet interrupteur.
   - **Module fee** — indique si les frais de module sont facturés pour ce déploiement même s'il n'a jamais abouti.

   **Dans la version actuelle, les deux sont désactivés : dans la limite de l'allocation journalière de builds échoués gratuits, aucun déploiement échoué n'est facturé.** Activer l'un ou l'autre s'applique aux déploiements qui échouent à partir de ce moment-là ; cela ne refacture jamais les échecs passés. Les interrupteurs couvrent uniquement l'échec de la *création* d'un déploiement. Une mise à jour échouée n'est facturée qu'au-delà de **Free Failed Builds per User per Day** (à la minute, pour un utilisateur disposant de crédits achetés), quelle que soit leur configuration ; les suppressions échouées ne sont jamais facturées, et les déploiements de lab sont facturés via la session du formateur à la place. Quoi que vous choisissiez, les frais engendrés par ces deux interrupteurs sont plafonnés par utilisateur (par défaut à trois échecs facturés sur une période glissante de 24 heures), afin qu'un module qui continue d'échouer ne puisse pas vider le solde d'un client. La facturation à la minute pour les échecs au-delà de **Free Failed Builds per User per Day** ne fait pas partie de ce plafond : elle est limitée par l'allocation journalière et par **Builds One User May Run at Once** à la place. Un déploiement **réussi** est toujours facturé en totalité, quelle que soit la configuration de ces options.

7. Enregistrez les **crédits promotionnels Google** propres à RAD, afin qu'une alerte se déclenche avant qu'ils ne soient épuisés : **Google Promotional Credits Left** (en USD) et **Google Promotional Credits Expiry**, tous deux copiés depuis la console de facturation Google Cloud (**Billing** > **Credits**), ainsi que **Promotional Credits Warning** (combien de jours à l'avance déclencher l'alerte, 30 par défaut). Une valeur vide ou 0 signifie non enregistré.
8. Listez **Internal Accounts** : les domaines et adresses e-mail, séparés par des virgules, qui appartiennent à RAD. Les rapports de revenus et le rapport de campagne de lab les excluent par défaut (un champ vide désigne les domaines TechEquity). Les versements, commissions, soldes et facturations ne sont jamais affectés.
9. Les cinq **interrupteurs de lab** désactivent chacun une fonctionnalité de lab sans arrêter l'ensemble des labs, et sont activés par défaut : **Lab Place-Price Check** (refuse les places payantes tarifées en dessous de leur propre coût ; à désactiver uniquement si une estimation erronée bloque l'ensemble des labs payants), **Lab Automatic Retry** (une nouvelle tentative automatique d'un environnement en échec), **Lab Scheduled Start**, **Lab Trainer Reminders** et **Lab Follow-Up Emails**.
10. Définissez les **limites d'IA**, qui encadrent l'utilisation des fonctionnalités d'IA de RAD (Ask AI, l'assistant conversationnel, Build Solution with AI, les correctifs suggérés et la réponse du formulaire de support). L'utilisation de l'IA n'est jamais facturée en crédits, ce sont donc les seuls contrôles régissant son coût pour RAD. Une modification enregistrée prend effet en quelques minutes :
   - **AI Calls per Day (per Paying Account)** — 100 par défaut (1 à 1 000), partagés par toutes les fonctionnalités d'IA. Un compte est considéré comme payant lorsqu'il a acheté des crédits au cours de la fenêtre ci-dessous, ou qu'il détient un rôle d'équipe (administrateur, partenaire, finance, support, agent ou formateur).
   - **AI Calls per Day (per Free Account)** — 20 par défaut (1 à 1 000), et jamais supérieur au chiffre des comptes payants. Un compte gratuit qui l'atteint est informé que l'achat de crédits ou la souscription d'un abonnement élève cette limite au niveau du compte payant.
   - **Paid AI Allowance Lasts (Days After a Purchase)** — 90 par défaut (30 à 90). Une recharge ou un paiement d'abonnement maintient un compte au niveau payant pendant ce nombre de jours ; le simple fait de détenir des crédits achetés provenant d'un achat plus ancien ne suffit pas. Un renouvellement d'abonnement compte comme un achat.
   - **AI Calls per Day (Platform)** — 1,000 par défaut (1 à 100 000) : le plafond pour l'ensemble de la plateforme au cours d'un jour UTC.
   - **AI Calls Kept for Paying Customers and Staff** — 50 % par défaut (0 % à 90 %) de ce plafond, de sorte que les comptes qui ne sont pas payants ne peuvent jamais en utiliser plus que le reste.
   - **Free AI-Advised Failed Builds** — 3 par défaut (0 à 10) : le nombre de leurs propres builds échoués pour lesquels un propriétaire ne disposant pas de crédits achetés peut solliciter **Suggest fixes**.

Cet onglet contient également **Adjust All Credits**, qui applique le montant que vous saisissez au solde de **chaque** utilisateur en même temps — positif pour attribuer, négatif pour déduire. Cochez **Free** pour déplacer des crédits offerts, ou laissez la case décochée pour déplacer des crédits achetés. Votre propre compte est toujours exclu, de même que, pour les crédits achetés, les comptes que vous avez parrainés. Une déduction ne fait jamais descendre un solde en dessous de zéro. Les ajustements importants (10 000 crédits ou plus) ne pourront pas être soumis tant que vous n'aurez pas fourni un motif et saisi la phrase de confirmation affichée. Si un ajustement ne va pas jusqu'à son terme, soumettez à nouveau le même montant et retapez la phrase : les comptes déjà ajustés ne le sont pas deux fois. Utilisez la gestion des crédits ci-dessous pour modifier une seule personne à la fois.

Remarque : les interrupteurs de la plateforme — **Enable Credits**, **Enable Subscription** et **Enable Project Credits** — se trouvent sur la page **Setup** de l'administrateur, que le rôle Finance ne peut pas ouvrir. **Enable Subscription** est l'interrupteur régissant tous les achats : lorsqu'il est désactivé, il n'y a plus de nouveaux abonnements ni de recharges uniques chez l'un ou l'autre des fournisseurs, les options d'achat et d'abonnement disparaissent, et les abonnés existants peuvent toujours résilier leur forfait depuis la page Crédits. En tant que Finance, vous visualisez et configurez l'interface utilisateur de facturation, mais vous ne les activez ou désactivez pas à partir d'elle.

### Gestion des crédits {#credit-management}

Ajustez les soldes de crédits d'un utilisateur individuel.

1. Accédez à **Billing** > **Credit Management**.
2. Recherchez l'utilisateur par son adresse e-mail.
3. Cliquez sur **Edit** et définissez les soldes. Il en existe trois, et ils se comportent différemment : **Awards** sont des crédits gratuits réinitialisés chaque mois, les crédits d'abonnement (**Subscription**) proviennent d'un forfait et sont remplacés au renouvellement là où la réinitialisation est activée, et les crédits de recharge (**Top-up**) ont été achetés directement et n'expirent jamais. Les dépenses prélèvent d'abord sur les attributions (awards), puis sur les crédits d'événement (réclamés à l'aide d'un code d'événement, ci-dessous, et non modifiables ici), puis sur l'abonnement, et enfin sur la recharge. **Monthly Partner** n'est pas un solde dépensable — il s'agit de l'allocation récurrente ajoutée chaque mois aux attributions d'un partenaire.
4. Enregistrez la modification.

Deux points à garder à l'esprit. Vous ne pouvez pas ajuster votre **propre** solde : l'enregistrement est rejeté et il vous est demandé de vous adresser à un autre utilisateur disposant du rôle finance ou admin, ce qui maintient deux identités sur chaque attribution. De plus, si quelqu'un d'autre a modifié le solde de cet utilisateur pendant que votre formulaire de modification était ouvert, votre enregistrement est rejeté, le formulaire se ferme et le tableau s'actualise — rouvrez-le et effectuez la modification à partir du chiffre actuel.

Seuls les soldes que vous modifiez effectivement sont enregistrés ; les autres sont laissés exactement tels quels, y compris un solde négatif ou partiellement crédité. Le formulaire de modification ne comporte aucun contrôle **Is Partner ?** pour vous : le statut de partenaire est un rôle, et seuls les administrateurs modifient les rôles.

### Codes d'événement {#event-codes}

Offrez aux participants d'un événement partenaire (un DevFest, un atelier) des crédits gratuits qu'ils réclament eux-mêmes en saisissant un code.

1. Accédez à **Billing** > **Event Codes** et cliquez sur **New event code**.
2. Saisissez un code ou cliquez sur **Generate**, puis nommez l'**Event** (Événement).
3. Définissez **Credits per claim** (Crédits par réclamation) et **Maximum claims** (Réclamations maximales). Le formulaire indique le montant maximal que le code peut distribuer (crédits × réclamations) avant que vous ne le créiez.
4. Définissez **Claim until** (Réclamer jusqu'au) et (optionnellement) **Claim from** (Réclamer à partir du), ainsi que la date d'expiration des crédits — soit un nombre de **jours après la réclamation** (**days after claiming**), soit une **date d'expiration fixe** (**fixed expiry date**).
5. Vous pouvez éventuellement restreindre le code à des **domaines d'e-mail** (**email domains**) ou à une liste de **participants** (**attendees** — un e-mail par ligne), puis cliquez sur **Create code**.

Chaque personne ne peut réclamer un code qu'une seule fois, et uniquement avec une adresse e-mail vérifiée — une fois par compte et une fois par adresse e-mail, de sorte qu'un alias d'adresse ou un compte supprimé puis réinscrit ne puisse pas le réclamer à nouveau. Les crédits atterrissent dans le solde de **crédits d'événement** (**Event credits**) de l'utilisateur : ils sont gratuits (jamais comptabilisés comme achetés), sont dépensés après les attributions mensuelles, ne paient pas pour l'utilisation de Google Cloud dans un projet géré par RAD, et expirent à leur propre date plutôt qu'au moment de la réinitialisation mensuelle. Une fois qu'un code existe, ses crédits et sa validité sont fixes ; vous pouvez toujours le désactiver (**Disable**) ou l'activer (**Enable**), déplacer sa date de clôture ou modifier son plafond. **Details** dresse la liste des personnes l'ayant réclamé, et **Export claims (CSV)** télécharge cette liste.

**Vous ne pouvez pas réclamer vous-même des codes d'événement.** Les comptes finance et admin — les comptes qui créent les codes — se voient opposer un refus, et personne ne peut réclamer un code qu'il a créé, même après avoir perdu le rôle. C'est la même règle qui vous empêche d'ajuster votre propre solde. L'encadré de code d'événement sur la page Crédits (la ligne **Claim credits**) ne vous est pas affiché pour cette raison ; tant que le programme de parrainage est actif, vous y voyez un lien **Get your referral link** à la place.

### Revenus des modules {#module-revenue}

Consultez les revenus générés par les déploiements, ainsi que la part allouée à chaque partenaire ou agent.

1. Accédez à **Billing** > **Module Revenue**. La page s'ouvre sur les 7 derniers jours et se charge immédiatement.
2. Pour modifier la période, choisissez une date de début et une date de fin — la plage ne peut excéder 366 jours — puis cliquez sur **Refresh**.
3. Si aucun partenaire ou agent n'est sélectionné, vous visualisez l'ensemble des revenus de la plateforme pour cette période. Sélectionnez un ou plusieurs partenaires (ou agents) pour restreindre l'affichage à leur part de revenus, calculée à partir du pourcentage défini dans les paramètres de crédits (Credit Settings). Vous pouvez également filtrer par module.
4. Chaque ligne indique la date, le nom du module, l'e-mail de l'utilisateur, le coût en crédits et le revenu. **Export to CSV** exporte l'ensemble filtré complet, et non seulement la page affichée à l'écran.
5. Les comptes propres de RAD (les **Internal Accounts** définis dans les paramètres de crédits) sont exclus, et une note indique le nombre de lignes que cela a supprimé. Cochez **Include RAD's own accounts** pour les afficher.

### Revenus des agents {#agent-revenue}

Les commissions des agents et les versements qui les règlent. Un agent gagne une part (le **Agent Revenue Share** défini dans les paramètres de crédits) des **frais de module** que leurs utilisateurs parrainés paient avec des crédits **achetés**. Le calcul est effectué en dollars américains et versé en espèces, en dehors de RAD. Les frais de build, l'utilisation des projets, les crédits attribués ou promotionnels, le surcoût de projet en libre-service et tout ce qui est dépensé dans un lab ne génèrent jamais de commissions. Le [Guide de l'agent](agent-guide.md#how-commission-works) détaille l'ensemble des règles.

L'onglet comporte deux parties.

**Le relevé de commissions.**

1. Accédez à **Billing** > **Agent Revenue** et choisissez un agent — actuel ou ancien, puisqu'un agent rétrogradé peut toujours se voir devoir des commissions. Vous visualisez son relevé exactement comme il le voit : les totaux (Gagné, Inversé, En attente, Payable, En cours de versement, Payé) et une ligne par commission. Au-dessus, **Rewarded referrals this month** (Parrainages récompensés ce mois-ci) et **All-time rewarded referrals** (Parrainages récompensés au total) indiquent — en nombre brut — combien de personnes l'agent a parrainées et qui lui ont valu des crédits de parrainage.
2. Chaque commission est **bloquée pendant 45 jours** avant de devenir payable, ce qui permet de traiter au préalable un éventuel remboursement ou contestation de frais.
3. Pour annuler une commission (par exemple parce que ses frais ont été remboursés), utilisez **Reverse** sur sa ligne et indiquez un motif. L'annulation est enregistrée comme une nouvelle entrée négative, jamais comme une modification. Si la commission n'a pas encore été payée, la paire s'annule à zéro — et si elle se trouve dans un lot de versements qui n'a pas encore été marqué comme payé, le total de ce lot diminue du même montant. Si elle a été payée, le montant est déduit du prochain versement de cet agent. Le motif est affiché à l'agent et consigné dans le journal d'audit.
4. Les remboursements et les rétrofacturations (chargebacks) sont pris en charge pour vous. Lorsqu'un paiement client est remboursé ou fait l'objet d'une rétrofacturation et que cela rend son solde de crédits achetés négatif, RAD annule les commissions de ce client encore **en attente** (en commençant par la plus récente) jusqu'à concurrence du manque à gagner. Une commission déjà versée n'est jamais récupérée automatiquement.

5. Chaque client rapporte sa commission à l'agent pendant **12 mois**, comptés à partir des premiers frais ayant généré une commission.

**Informations de paiement.** Sous les totaux, vous voyez qui est l'agent, afin de le payer. Un agent est exclu de tous les lots tant que ce qui suit n'est pas complet :

1. L'agent indique son nom, son adresse, son pays et son éventuel numéro de TVA sur sa propre page. Pour une personne qui a quitté le rôle, saisissez-les ici.
2. Vérifiez son identité, puis écrivez ce que vous avez vérifié et choisissez **Record identity check**. Un nouveau nom, pays ou numéro de TVA annule la vérification.
3. Pour un agent assujetti à la TVA, définissez **VAT to add**. Utilisez 0 lorsque RAD déclare lui-même la TVA (autoliquidation). En cas de doute, demandez au comptable.

**Hold payments** suspend les paiements d'un agent jusqu'à ce que vous choisissiez **Take off hold** ; l'agent peut lire le motif que vous indiquez. Personne ne peut vérifier, suspendre ou définir la TVA de ses propres paiements.

**Les versements aux agents.**

1. Choisissez une **Cut-off date** (Date limite) et cliquez sur **Create payout batch**. Le lot regroupe toutes les commissions payables à la date limite et déduit les éventuelles annulations.
2. Les agents à qui l'on doit un montant inférieur au **seuil minimum de 50 $** sont reportés sur un lot ultérieur ; rien n'est perdu. Il n'y a pas de minimum pour un agent qui a quitté le rôle : il est payé de ce qui reste, quel que soit le montant. Toute personne exclue est listée avec le motif.
3. **Un agent désactivé est exclu.** Sa commission reste enregistrée et en attente, et n'est versée dans un lot ultérieur que si le compte est réactivé. Un compte désactivé ne génère par ailleurs aucune nouvelle commission. Si un agent est désactivé **après** la création d'un lot, ce lot ne peut pas être marqué comme payé. Il en va de même pour un agent dont les paiements sont suspendus, ou dont les nouvelles informations ne sont pas encore vérifiées. Soit vous corrigez cela et marquez le lot comme payé (si vous avez déjà payé ces agents), soit vous utilisez **Remove these agents from this payout** — uniquement si vous ne les avez **pas** payés — ce qui remet leur commission en attente.
4. Payez à chaque agent, en dehors de RAD, le montant **To pay**, qui inclut l'éventuelle TVA. Saisissez ensuite la **Payment reference** (référence de paiement) et marquez le lot comme payé. RAD établit une facture numérotée par agent, la lui envoie par e-mail et affiche ces commissions comme **Paid** (payées). Si un e-mail n'a pas pu être envoyé, RAD vous indique qui contacter.
5. Pour le comptable, choisissez deux dates puis **Download tax list (CSV)** : une ligne par facture, avec le nom, l'adresse, le pays et le numéro de TVA de l'agent, les montants et la référence de paiement.

La création d'un lot, son marquage comme payé, l'annulation d'une commission et chaque modification des informations de paiement d'un agent écrivent chacun une entrée dans le journal d'audit.

### Projets liés, facturation client et TVA {#linked-projects-customer-billing-and-vat}

Un client peut demander à RAD de payer Google pour un projet Google Cloud qu'il possède déjà (**Credits → Linked Projects** de son côté — voir le [Guide de l'utilisateur](user-guide.md#linked-projects)). RAD débite alors ses crédits achetés heure par heure pour son utilisation, au tarif public de Google moins les éventuels crédits Google que vous lui rétrocédez, plus la marge de projet lié (**Linked Project Margin**), plus sa TVA. Ces trois onglets constituent l'endroit où vous gérez cela, et où la TVA de chaque client est définie.

**Customer Billing.** Recherchez un client par son adresse e-mail (les clients déjà configurés sont listés pour que vous puissiez les sélectionner) et définissez :

- **Taux de TVA (%)** — 0 à 50. **0** signifie pas de TVA et est considéré comme configuré ; laisser le champ vide l'efface, et un client sans taux ne peut pas être lié. Le taux s'applique à **tout** ce que ce client paie — les frais de module, les coûts de build et l'utilisation des projets gérés par RAD ainsi que l'utilisation d'un projet lié —, et pour une session de lab ou un projet client, il correspond au taux de celui qui le finance (le formateur ou l'abonné). Il s'applique à partir du prochain prélèvement et n'est jamais rétroactif : un déploiement conserve le taux auquel il a été confirmé.
- **Pays** (code à deux lettres) et **ID fiscal** (**Tax ID**).
- **ID du sous-compte de facturation** (**Billing sub-account ID**) — facultatif. Il doit être ouvert, être rattaché au compte de facturation revendeur de RAD et pouvoir être utilisé par les comptes de service de RAD ; RAD vérifie cela lorsque vous enregistrez et indique tout élément manquant, et **Re-check** relance la vérification. Laissez le champ vide pour utiliser le compte de facturation principal de RAD. Une modification s'applique aux projets liés ou créés par la suite, y compris les projets gérés par RAD que RAD crée pour ce client ; les projets existants ne sont jamais déplacés.
- **Crédits Google rétrocédés à ce client** — **Free tier**, **Sustained and committed use discounts** et **Promotions**, chacun étant désactivé par défaut (l'utilisation est facturée au tarif public). La marge revendeur de RAD et ses remises négociées avec Google ne sont jamais répercutées.
- **Dépassement du plancher de projet lié (crédits)** — facultatif. Remplace le plancher fixe de projet lié de la plateforme pour ce client ; le plancher en jours de dépenses continue de s'appliquer en plus, en retenant le plus élevé des deux. Laissez le champ vide pour utiliser la valeur par défaut de la plateforme.

Vous ne pouvez pas modifier les paramètres de facturation de votre propre compte, ni approuver, rejeter ou délier vos propres projets liés — un autre utilisateur Finance ou un administrateur doit le faire.

**Enregistrer les modifications** (**Save changes**) n'enregistre que les champs que vous avez modifiés. L'historique des modifications (**Change history**) ci-dessous liste chaque modification, son ancienne et sa nouvelle valeur, l'auteur et la date.

**Linked Projects.** Chaque demande client, celles en attente en premier, avec le client, le statut, le compte de facturation et les dates.

- **Approuver** (**Approve**) lie immédiatement la facturation du projet à RAD, sur le sous-compte de facturation du client ou sur le compte principal de RAD. La boîte de dialogue affiche le taux de TVA du client, ses crédits achetés par rapport au plancher, et son sous-compte, et vous devez cocher **Customer has capped Gemini API and GPU quotas** — vérifiez les quotas du projet avant de le faire. L'approbation est refusée (le motif est affiché dans la boîte de dialogue) tant que le client n'a pas défini de taux de TVA et ne détient pas au moins le montant du plancher en crédits achetés — le plus élevé entre le plancher fixe et le plancher en jours de dépenses calculé sur les dépenses récentes de leurs projets liés. Elle est également refusée si le client n'est plus le propriétaire vérifié du projet, si le projet est un projet créé ou exécuté par RAD (un projet géré par RAD, un projet de lab ou un projet client), ou si le client a retiré le rôle de facturation de RAD de l'un de ses projets liés (la boîte de dialogue l'indique).
- **Rejeter** (**Reject**) nécessite un motif, que le client verra.
- **Délier** (**Unlink**) détache le compte de facturation de RAD d'un projet lié ou suspendu. Si le client n'a pas lié le sien, ses services s'arrêtent (ses données sont conservées). L'utilisation enregistrée jusqu'à présent est tout de même facturée une fois que la mesure est actualisée.
- Un arrêt — initié par vous ou par le client — ne se termine que lorsque RAD a confirmé que son compte de facturation a été retiré du projet. Si le détachement échoue, le projet reste au statut **Unlinking** (En cours de détachement), son utilisation continue d'être facturée au client, et RAD réessaie toutes les 15 minutes ; **Retry detach** sur la ligne permet de relancer l'opération immédiatement. Si le client a supprimé le rôle de facturation de RAD, RAD alerte ses administrateurs et ne peut terminer l'arrêt tant que le rôle n'a pas été rétabli.

Vous ne suspendez pas les projets vous-même : RAD suspend un projet lié lorsque le solde acheté du client descend en dessous du plancher, après lui avoir envoyé un e-mail, et le rétablit lorsqu'il effectue une recharge — sauf si le client a retiré le rôle de facturation de RAD de l'un de ses projets liés, auquel cas aucun de ses projets n'est rétabli tant que le rôle n'est pas restitué.

**VAT Report.** La TVA collectée par client, par pays et par mois — la TVA facturée moins la TVA restituée sur les remboursements, y compris la TVA sur l'utilisation Google Cloud payée en retard par un client (une fois ces arriérés encaissés) —, exprimée en crédits, chaque charge étant assortie du taux instantané appliqué au moment de sa réalisation, accompagnée d'un montant en dollars américains. Choisissez une plage de dates (**This month** (Ce mois-ci) et **Last month** (Le mois dernier) sont des raccourcis) et un pays, basculez entre **By customer**, **By country** et **By month**, et utilisez **Export CSV**. Les mouvements entrants et sortants d'un compte séquestre de lab ou d'un portefeuille client sont exclus — la TVA est comptabilisée lorsque ces crédits sont dépensés.

### Paiements manquants {#missing-payments}

Les paiements signalés comme réussis par Stripe ou Flutterwave mais que RAD n'a pas crédités. Le rapprochement quotidien des paiements de RAD crédite la plupart d'entre eux de manière autonome, par défaut dès qu'il a constaté le même paiement manquant lors de deux exécutions quotidiennes ; cet onglet liste ceux qui attendent encore — **Seen N day(s)** tant que RAD surveille toujours un paiement, **Needs a person** une fois qu'il est sorti de la fenêtre de rapprochement sans avoir été crédité.

1. Accédez à **Billing** > **Missing Payments**. Chaque ligne indique la date du paiement, le fournisseur, l'ID du paiement, le client, le montant et les crédits qu'il achète.
2. Vérifiez dans le propre tableau de bord du fournisseur que le paiement a bien réussi et n'a pas été remboursé, puis cliquez sur **Credit** et **Credit payment**. Les crédits proviennent de l'enregistrement de ce paiement par RAD, et non de ce que vous saisissez.

**Créditez toujours un paiement manquant ici, et jamais en ajustant le solde du client.** Seule cette méthode enregistre le paiement comme étant crédité, de sorte que le webhook relancé du fournisseur ne puisse pas le créditer une deuxième fois. S'il avait déjà été crédité, rien n'est ajouté et un message vous en informe.

Les remboursements et les rétrofacturations ne nécessitent aucune action de votre part : RAD déduit les crédits qu'un paiement remboursé ou rétrofacturé a accordé (au prorata pour un remboursement partiel) du solde sur lequel ils ont été versés, même si cela le fait descendre en dessous de zéro, et les restitue si un litige est tranché en faveur de RAD. Un paiement remboursé avant d'avoir jamais été crédité ne l'est jamais par la suite.

### Transactions sur les projets {#project-transactions}

Les coûts des projets Google Cloud gérés par RAD pour chaque client, tels qu'ils ont été facturés.

1. Accédez à **Billing** > **Project Transactions**. La page s'ouvre sur les 7 derniers jours.
2. Recherchez par ID de projet ou par e-mail du propriétaire, ajustez les dates, puis cliquez sur **Search**.
3. Chaque ligne indique le nom et l'ID du projet, son propriétaire, les crédits débités ainsi que le coût total dans votre devise d'affichage, avec toute utilisation restant **due** (non encore encaissée) affichée à côté du débit. Chaque page de résultats est chargée, de sorte que la pagination couvre l'ensemble de la période. Cet onglet ne dispose pas d'export CSV.
4. L'utilisation signalée par Google après la session de lab ou le projet client qui a financé un projet apparaît sous la forme d'un chiffre distinct **billed after settlement** (facturé après règlement) sur la ligne de ce projet. Elle est facturée au financeur sous forme de montant dû et ne fait pas partie du total facturé.

### Factures des projets {#project-invoices}

Rapprochez les dépenses Google Cloud réelles.

1. Accédez à **Billing** > **Project Invoices**. La page s'ouvre sur le mois en cours et le charge.
2. Sélectionnez un autre mois pour modifier la période ; **Fetch Project Invoice** recharge les données.
3. Chaque ligne indique le nom et l'ID du projet, son propriétaire, le **coût public en crédits** (le coût au taux des crédits par unité, avant toute marge de projet — il ne s'agit donc pas du montant débité) ainsi que le coût total dans votre devise d'affichage. Les totaux situés sous le tableau couvrent la page affichée à l'écran et l'indiquent explicitement. **Export to CSV** exporte l'ensemble des projets pour ce mois-là.

Les **coûts des modules** par déploiement ne constituent pas un onglet de la facturation — ils se trouvent sur la page **Credits**.

### Résumé des versements {#payout-summary}

Consultez les totaux des versements par bénéficiaire pour les partenaires et les agents. Cet onglet est accessible **aux rôles finance et admin uniquement**.

1. Accédez à **Billing** > **Payout Summary**. La page s'ouvre sur les 7 derniers jours et se charge immédiatement.
2. Pour établir un rapport sur une autre période, choisissez une date de début et une date de fin — toutes deux obligatoires, 366 jours maximum —, puis cliquez sur **Calculate Payouts**.
3. Chaque ligne indique l'e-mail du bénéficiaire, s'il est payé en tant qu'agent, partenaire ou les deux, le nombre de transactions, les crédits achetés sous-jacents, les **Setup Revenue** (Revenus de configuration) qu'un partenaire a gagnés en tant qu'ingénieur sur des demandes de configuration terminées, ainsi que le montant dû (Amount Due) dans votre devise de facturation. Les chiffres des agents proviennent du grand livre des commissions (commission ledger), et le total de la base de commissions comptabilise chaque dépense une seule fois, même lorsqu'elle a rémunéré à la fois un agent et un partenaire. Les totaux de la période apparaissent sous le tableau, et **Export to CSV** vous fournit la même liste pour y travailler.

#### Enregistrement d'un versement à un partenaire {#recording-a-partner-payout}

RAD n'envoie pas d'argent — vous payez les partenaires en dehors de la plateforme —, mais une fois que c'est fait, enregistrez l'opération afin que vous et le partenaire disposiez d'un historique durable.

1. Sélectionnez la période couverte par le paiement. **La période doit être révolue** : **Mark paid** reste désactivé tant que la période inclut la journée d'aujourd'hui, car tout ce qui serait gagné après votre enregistrement ne pourrait jamais être payé.
2. Sur la ligne du partenaire, vous pouvez éventuellement saisir votre référence de paiement, puis cliquer sur **Mark paid**.
3. RAD recalcule le montant du partenaire pour cette période et **l'enregistre avec les tarifs en vigueur à ce moment précis**. Ce montant enregistré constitue le registre permanent : si le taux de partage des revenus est modifié ultérieurement, le chiffre en direct sur cette page bouge mais le paiement enregistré ne change pas, et la ligne affiche les deux lorsqu'ils diffèrent.

Une période ne peut être enregistrée qu'une seule fois par partenaire ; marquer la même période à nouveau ne change rien, et une période qui chevauche une autre déjà enregistrée pour ce partenaire est refusée. Chaque versement enregistré écrit une entrée d'audit, et le partenaire la visualise dans la section **Payouts** de son onglet **Module Revenue**. Les commissions des agents disposent de leur propre flux de versement sur l'onglet **Agent Revenue**.

## Viewing users, agents, and partners {#viewing-users-agents-and-partners}

En tant que profil Finance, vous pouvez voir tous les utilisateurs ainsi que les listes complètes des agents et des partenaires.

- Consultez et recherchez n'importe quel compte dans **Billing** > **Credit Management** (Gestion des crédits) — le tableau répertorie tous les utilisateurs et dispose d'une zone « Search by email » (Rechercher par e-mail). Il n'y a pas de page Utilisateurs distincte pour la Finance ; celle-ci est réservée aux administrateurs.
- Retrouvez les partenaires et les agents sur la plateforme via les sélecteurs situés dans **Module Revenue** (Revenus des modules), **Agent Revenue** (Revenus des agents) et le champ **Assigned Engineer** (Ingénieur assigné) des demandes de configuration.

### Limited user edits {#limited-user-edits}

La seule modification que vous pouvez apporter à un compte utilisateur concerne ses **soldes de crédits** (crédits offerts, abonnement, recharges et dotation mensuelle partenaire), et jamais sur votre propre compte.

Tous les **rôles** — y compris l'attribution ou la révocation du rôle de **partenaire** — ainsi que le statut **actif** d'un utilisateur sont **réservés aux administrateurs**. Par conséquent, l'écran de gestion des crédits ne vous affiche aucune commande de gestion des rôles. Vous pouvez tout de même définir la dotation **Monthly Partner** (Partenaire mensuel) pour une personne disposant déjà du rôle de partenaire.

## Labs {#labs}

La Finance supervise les sessions de lab, mais ne les exécute pas.

1. Cliquez sur **Labs** dans la barre de navigation (la même vue est accessible via **Solutions** → **Managed Environments** [Environnements gérés]). Vous y voyez les sessions de tous les formateurs, avec une plage de dates, un filtre de statut et une colonne **Trainer** (Formateur).
2. Ouvrez l'onglet **Participants** d'une session pour consulter son règlement — engagé, consommé, remboursable et tout montant pris en charge par RAD — ainsi que ses participants. Le bouton **Export CSV** (Exporter en CSV) permet de télécharger la liste.
3. L'environnement de chaque participant s'ouvre sur une page de déploiement en lecture seule : statut du build et logs, avec masquage des secrets. L'onglet **Outputs** (Sorties) ainsi que les mots de passe ou clés générés ne vous sont pas affichés ; ils appartiennent au participant et au formateur.
4. Le **Campaign report** (Rapport de campagne) situé sous les sessions permet de déterminer si les labs ont fonctionné comme une campagne : par session, places payées et conservées, environnements tentés et prêts, ce que la subvention de RAD a couvert ou ce que RAD a pris en charge, ainsi que le nombre de participants ayant acheté des crédits, déployé de manière autonome ou étant revenus dans les 30 jours. Choisissez des dates de début (**From**) et de fin (**To**) ; les propres comptes de RAD sont exclus, sauf si vous cochez **Include RAD's own accounts** (Inclure les propres comptes de RAD) ; **Export CSV** permet de télécharger le rapport.

La seule modification que vous pouvez effectuer est **End now** (Terminer maintenant), qui interrompt immédiatement les dépenses d'une session. Cela ne déplace aucun argent : le séquestre se dénoue ultérieurement, une fois l'utilisation de Google Cloud de la session mesurée. Tout le reste — créer ou dupliquer des sessions, lancer les chronomètres, prolonger, ajouter ou supprimer des participants, renvoyer des invitations, provisionner et recharger — relève du formateur de la session ou d'un administrateur, et ces commandes ne vous sont pas affichées.

## Setup Requests {#setup-requests}

Les demandes de configuration gérée émanant d'utilisateurs souhaitant que RAD prenne en charge un déploiement pour leur compte apparaissent ici.

1. Cliquez sur **Help** (Aide) dans la barre de navigation, puis ouvrez l'onglet **Setup Requests** (Demandes de configuration).
2. L'onglet s'ouvre sur les 7 derniers jours et se charge immédiatement. Pour modifier cette vue, choisissez un filtre de statut ainsi qu'une date de début et de fin, puis cliquez sur **Load Requests** (Charger les demandes).
3. Développez une demande pour la traiter : définissez son **statut** (new [nouvelle], in-progress [en cours], completed [terminée] ou cancelled [annulée]), choisissez un **ingénieur assigné** (**Assigned Engineer**, seuls les partenaires enregistrés sont acceptés), enregistrez le **revenu réalisé** (**Revenue Achieved**) et ajoutez des notes internes. Cliquez sur **Save** (Enregistrer) pour appliquer les changements.
4. L'enregistrement d'une demande au statut *completed* (terminée) déclenche le calcul de la répartition entre les revenus de la plateforme et ceux de l'ingénieur. Pensez donc à renseigner le montant des revenus avant de marquer la demande comme terminée. Par défaut, l'ingénieur conserve **75 %** et la plateforme **25 %** ; un administrateur peut définir une part différente pour la plateforme (**Platform revenue share (setup requests)** [Part des revenus de la plateforme (demandes de configuration)] dans les paramètres), et une part de 0 est acceptée. Le module **Partner Revenue Share** (Part des revenus des partenaires) n'affecte pas les demandes de configuration. Modifier le revenu d'une demande déjà terminée recalcule la répartition sans modifier sa date d'achèvement. **Export to CSV** (Exporter vers CSV) vous fournit l'ensemble chargé pour vos rapports.

## Audit Log {#audit-log}

Ouvrez **Audit Log** (Journal d'audit) depuis la barre de navigation pour consulter l'historique des modifications apportées aux flux financiers de la plateforme (qui a fait quoi et quand). Votre vue se limite aux actions financières : modifications du soldes de crédits et ajustements groupés, primes de parrainage, paiements crédités par rapprochement (y compris depuis **Missing Payments** [Paiements manquants]), crédits annulés ou restitués suite à un remboursement ou une contestation de paiement (chargeback), remboursements automatiques d'un abonnement en double, changements de palier d'abonnement, exonérations des frais de premier déploiement et révision de la tarification des solutions, inversions de commissions et versements aux agents, versements aux partenaires, répartitions des revenus des demandes de configuration, codes d'événement, frais de session de lab, subventions, remboursements et règlements — y compris lorsqu'un formateur a payé une place pour le compte d'un participant (avec la note du formateur concernant le paiement hors ligne, le cas échéant) —, modifications de la facturation client et demandes de projets liés, approbations, rejets, suspensions et dissociations, ainsi que le financement du portefeuille de projets clients, recharges, retraits, frais d'exécution et règlements. Les administrateurs voient toutes les actions.

- La page s'ouvre sur les 7 derniers jours. Modifiez les dates, sélectionnez une **Action**, ou saisissez une partie d'adresse e-mail dans **Performed by** (Exécuté par), puis sélectionnez **Load** (Charger). La période peut s'étendre jusqu'à un an.
- Sélectionnez **Show all** (Tout afficher) sur une ligne pour voir tous les détails enregistrés, tels que le solde avant et après une modification.
- Les résultats sont paginés sous le tableau ; choisissez 25, 50, 100 ou 200 lignes par page.
- Si une plage contient plus d'actions qu'un seul chargement ne peut en lire, seules les plus récentes s'affichent et une notification vous invite à restreindre la plage de dates.

Le journal est en lecture seule.

## Obtenir de l'aide {#getting-help}

Cliquez sur **Help** (Aide) dans la barre de navigation :

- L'onglet **Send Message** (Envoyer un message) — un formulaire de contact qui crée un ticket de support et envoie un e-mail à l'équipe de support. L'onglet **My Tickets** (Mes tickets) juste à côté répertorie les tickets que vous avez ouverts ainsi que leur statut. Le profil Finance étant un rôle de personnel, vous pouvez ouvrir un ticket sans avoir de crédits achetés sur votre compte (les utilisateurs ordinaires en ont besoin tant que les achats sont activés). Chaque compte peut ouvrir jusqu'à 5 tickets par période glissante de 24 heures.
- L'onglet **Setup Requests** (Demandes de configuration) — décrit ci-dessus.
- L'onglet **Support Tickets** (Tickets de support) — la file d'attente partagée des tickets. La facturation faisant partie des catégories, vous pouvez y effectuer du triage : les profils Finance et les administrateurs peuvent attribuer, réattribuer ou effacer l'attributaire d'un ticket au profit de n'importe qui, tandis que les agents du support ne peuvent que s'attribuer un ticket non assigné ou libérer un ticket qu'ils détiennent.

Le calculateur de ROI (**ROI**) ne se trouve pas dans l'aide, mais constitue le dernier onglet de la page **Credits** (Crédits), intitulé **Calculate ROI** (Calculer le ROI). L'élément Credits n'apparaît dans votre navigation que si votre compte détient également le rôle d'utilisateur ordinaire ; sinon, accédez directement à `/credits`. Sans le rôle utilisateur, vous ne disposez pas de votre propre registre de crédits, de sorte que la page ne propose pas l'option **Credit Transactions** (Transactions de crédits) et s'ouvre directement sur **Module Revenue** (Revenus des modules) ; les rubriques **Module Costs** (Coûts des modules) et **Project Invoices** (Factures de projets) y figurent comme d'habitude.

Un lien **Contact Us** (Nous contacter) situé dans le pied de page vous dirige également vers la page d'aide.
