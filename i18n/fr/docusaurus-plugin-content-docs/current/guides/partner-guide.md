---
title: "Guide du partenaire"
description: "Guide des partenaires de la plateforme RAD : connexion de votre dépôt GitHub, publication et synchronisation de vos propres modules, et perception d'une part de revenus lorsque d'autres utilisateurs les déploient."
---

<!-- translated-from: docs/guides/partner-guide.md @ 2ea88681 sha256:bd603ee90516 -->

# Guide du partenaire {#partner-guide}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/guides/Partner_Guide.png" alt="Guide du partenaire" style={{maxWidth: "100%", borderRadius: "8px"}} />

Destiné aux auteurs de modules qui publient leurs propres modules sur RAD et perçoivent une part de revenus lorsque d'autres les déploient. Vous débutez sur RAD ? Commencez par [Utiliser RAD](using-rad.md).

Un partenaire est également un utilisateur ; par conséquent, tout ce qui est décrit dans [Utiliser RAD](using-rad.md) — connexion, navigation, déploiement, gestion des déploiements et crédits — s'applique aussi à vous. Ce guide couvre les fonctionnalités supplémentaires réservées aux partenaires.

> Le rôle de partenaire est attribué manuellement par un administrateur. L'abonnement à une formule octroie des crédits, mais ne fait **pas** de vous un partenaire. Si vous avez besoin d'un accès partenaire, contactez un administrateur.

## Ce que vous pouvez faire {#what-you-can-do}

- Connecter votre propre dépôt GitHub pour permettre à RAD de lire vos modules.
- **Synchroniser** vos modules dans le catalogue à partir de votre dépôt.
- Déployer vos propres modules gratuitement, aux côtés des modules de la plateforme et des modules publics des autres partenaires.
- Percevoir une part des revenus partenaires lorsque d'autres déploient vos modules, et consulter chaque versement enregistré par le service financier.

Après votre connexion, vous arrivez sur **Solutions**, puis sur **Build Solution avec l'IA**, quel que soit votre solde. Votre barre de navigation supérieure affiche : **Crédits**, **Synchro**, **Déploiements**, **Solutions**, **Tarifs**, **Aide**. Le catalogue des modules se trouve dans **Solutions → Catalogue de solutions → Modules RAD** ; il ne dispose plus d'une entrée de menu dédiée. **Synchro** n'apparaît qu'une fois que vous avez sélectionné un dépôt de modules dans votre profil ; d'ici là, cette option est masquée dans le menu.

## Connexion de votre dépôt GitHub {#connecting-your-github-repository}

Avant de pouvoir effectuer une synchronisation, connectez le dépôt qui contient vos modules. Ouvrez le menu déroulant du profil (en haut à droite) et accédez à **Profil**. Il y a deux étapes, la seconde étant facile à oublier :

1. Sous **Application de synchronisation des modules RAD**, cliquez sur **Installer l'application** et installez l'application GitHub **RAD Module Sync** sur le dépôt (ou l'organisation) qui contient vos modules. L'application accorde à RAD un accès en lecture, aucun jeton d'accès personnel n'est nécessaire.
2. Sous **Paramètres du partenaire**, choisissez ce dépôt dans le menu déroulant **Dépôt GitHub** et cliquez sur **Mettre à jour le dépôt**.

Tant que la seconde étape n'est pas réalisée, RAD ne sait pas quel est votre dépôt : **Synchro** reste masqué dans votre navigation et **Solutions → Catalogue de solutions → Modules RAD** n'affiche aucun onglet Partenaire. Notez que si vous laissez le menu déroulant sur **Utiliser la valeur par défaut de la plateforme** et enregistrez, vous *effacez* votre dépôt au lieu d'en définir un.

> **Votre dépôt doit appartenir à un propriétaire GitHub approuvé.** Pour des raisons de sécurité, RAD n'accepte un dépôt de modules partenaires que s'il provient d'un propriétaire GitHub approuvé. Le choix d'un dépôt appartenant à toute autre entité est refusé (*"Les dépôts de modules partenaires doivent appartenir à un propriétaire GitHub approuvé..."*) ; un dépôt non approuvé ne sera jamais synchronisé et ses modules ne pourront pas être déployés. Si le vôtre n'est pas approuvé, contribuez à vos modules via le propre dépôt de RAD, ou contactez le support.

> **Le déploiement de vos modules nécessite une intervention de la part d'un administrateur.** L'application GitHub permet à RAD de *lire* vos modules afin qu'ils puissent être synchronisés et répertoriés. La création d'un déploiement de l'un de vos modules — par vous-même ou par un tiers — nécessite en outre un accès en déploiement à votre dépôt, qu'un administrateur configure pour chaque partenaire. Tant que cela n'est pas fait, le déploiement de votre module s'arrête avant même de commencer avec le message *"Les identifiants du dépôt de déploiement ne sont pas configurés"*. Demandez à un administrateur d'activer les déploiements pour votre dépôt lorsque vous êtes prêt à ce que vos modules soient déployés.

## Synchronisation de vos modules {#syncing-your-modules}

Rendez-vous sur la page **Synchro** pour intégrer vos modules dans le catalogue. Cette page est une console de synchronisation en lecture seule :

- Elle liste les modules valides trouvés dans votre dépôt connecté.
- Cliquez sur **Synchroniser maintenant** pour actualiser le catalogue à partir de votre dépôt. Les modules synchronisés apparaissent dans le catalogue et peuvent être déployés par les utilisateurs.
- Pour mettre à jour un module, modifiez-le dans votre dépôt puis relancez **Synchroniser maintenant** : les modules sont gérés dans GitHub et ne sont pas modifiés directement dans RAD.
- La suppression d'un module de votre dépôt suivie d'une nouvelle synchronisation le retire du catalogue. Vous pouvez uniquement agir sur vos propres modules, jamais sur ceux d'un autre partenaire ou de la plateforme.

Si un dépôt ne peut pas être lu (l'application GitHub n'y est pas installée ou il contient plus de répertoires de modules que la plateforme ne l'autorise), la page Synchro nomme le dépôt et en explique la raison. Les problèmes survenant au sein d'un module individuel sont plus discrets : un module dont le fichier `variables.tf` ne peut pas être analysé est ignoré et laissé tel quel, et un répertoire qui ne déclare aucune variable `public_access` est traité comme un assistant et n'est jamais répertorié. Un module dont le nom appartient déjà à un autre partenaire ou à un module de la plateforme n'est pas synchronisé non plus, afin qu'il ne puisse jamais supplanter l'entrée du catalogue d'un tiers. Aucun de ces cas ne vous est notifié explicitement ; par conséquent, si un module attendu n'apparaît pas après une synchronisation, vérifiez son fichier `variables.tf` et son nom dans votre dépôt.

## Comment vos modules apparaissent aux utilisateurs {#how-your-modules-appear-to-users}

Sur **Solutions → Catalogue de solutions → Modules RAD**, vous voyez deux sous-onglets :

- **Modules partenaires** — les modules que vous avez publiés depuis votre propre dépôt. Il s'agit de votre espace de travail pour les tests et les itérations.
- **Modules de la plateforme** — les modules publiés par RAD, ainsi que les modules publics des autres partenaires.

Tous les autres utilisateurs voient un catalogue combiné unique regroupant les modules publics. Chaque carte de module affiche la description, un lien vers la documentation, une note moyenne en étoiles, le nombre de déploiements et son prix : les frais de module (ou **Module gratuit** lorsqu'il n'y en a pas), facturés une seule fois lors de la réussite initiale du déploiement. Le temps de build est inclus dans le prix.

Le déploiement de votre propre module exonère des **frais de module** : le coût en crédits propre au module n'est pas débité lorsque vous le déployez vous-même. Cela s'applique au déploiement du module de manière isolée ; au sein d'une solution, les frais de votre module sont facturés comme ceux de n'importe quel autre membre. Le temps de build est inclus dans le prix pour vous comme pour tout le monde, de sorte que l'auto-déploiement de votre propre module est gratuit, hormis pour les mises à jour dépassant l'allocation mensuelle.

## Perception de revenus {#earning-revenue}

Vous touchez une part des revenus partenaires lorsque d'autres utilisateurs déploient vos modules. Cette part est calculée uniquement sur le coût en crédits propre au module (le coût de build est exclu) et uniquement sur la portion de ce coût réglée par l'utilisateur avec des crédits qu'il a **achetés**. Un déploiement réglé à partir de crédits offerts, de crédits issus de codes promotionnels ou de crédits attribués manuellement par l'équipe ne vous rapporte rien, de même que votre propre consommation sur vos modules. Lorsque la TVA est facturée au client, votre part est calculée sur le montant hors TVA. Un déploiement effectué par un abonné pour son client via **Projets clients** est payé à partir d'un portefeuille alimenté par des crédits achetés, il vous rapporte donc votre part comme n'importe quel déploiement payant (à l'exception de toute part du portefeuille provenant de crédits attribués par le personnel).

Suivez vos gains sur la page **Crédits**, sous l'onglet **Revenus des modules**. Il n'y a plus de page Revenus séparée, ni d'onglet de parrainage pour les partenaires : les partenaires perçoivent des revenus sur leurs modules, et non sur les parrainages. La période affichée par défaut correspond aux 7 derniers jours et le tableau se charge de lui-même ; modifiez les dates si nécessaire et utilisez le bouton d'actualisation pour recharger les données. Vous ne voyez que vos propres modules (il n'y a pas de sélecteur de partenaire). Le bouton **Exporter en CSV** télécharge l'ensemble des données filtrées, et non seulement la page affichée à l'écran. Le service financier dispose également d'une vue globale de l'organisation sous **Facturation → Revenus des modules**.

Les revenus qui y figurent sont calculés au taux de partage des revenus en vigueur. Une fois que le service financier vous a versé les fonds pour une période, ce paiement est enregistré avec le taux et le montant **tels qu'ils étaient au moment du versement**, si bien qu'une modification ultérieure du taux ne modifiera jamais ce qui vous a déjà été payé.

### Versements {#payouts}

Le service financier verse les gains aux partenaires en dehors de RAD, puis enregistre chaque paiement dans RAD. Sous le tableau des revenus de la page **Revenus des modules**, la section **Versements** liste chaque paiement enregistré en votre faveur : la période couverte, les revenus des modules et d'éventuels gains liés aux demandes d'installation inclus, le taux appliqué, la référence du paiement et la date à laquelle il a été effectué. Si une période attendue est absente, contactez le service financier via **Aide → Envoyer un message**.

### Demandes d'installation {#setup-requests}

Si le service financier vous désigne comme l'ingénieur en charge de la demande d'installation d'un client, vous percevez une part des revenus de cette demande lorsqu'elle est menée à bien : **75 %** par défaut, la plateforme conservant 25 % (le service financier peut définir une part différente pour la plateforme). Vos gains d'installation terminés apparaissent dans le tableau **Gains d'assistance à l'installation** situé sous **Versements** et sont inclus lorsque le service financier enregistre un versement. Il n'y a pas d'écran partenaire dédié au traitement de ces demandes d'installation ; ce sont le service financier et les administrateurs qui les gèrent et assignent l'ingénieur.

### Crédits partenaires mensuels {#monthly-partner-credits}

Un administrateur ou le service financier peut vous attribuer une allocation mensuelle de crédits partenaires. Elle est ajoutée à vos crédits **offerts** le 1er de chaque mois, apparaît dans les **Transactions de crédits** sous l'intitulé **Attribution partenaire** et — comme tous les crédits offerts — expire lors de la réinitialisation mensuelle suivante.

## Coûts et factures {#costs-and-invoices}

Les coûts cloud et les factures de projets ne sont pas accessibles aux partenaires dans la console : les onglets **Coûts des modules** et **Factures des projets** de la page Crédits, ainsi que l'ensemble de la page Facturation, sont réservés au service financier et aux administrateurs. Si vous avez besoin du coût cloud GCP ou d'une facture pour un projet que vous possédez ou avez déployé, adressez-vous à l'équipe financière.

## Tâches quotidiennes (identiques à celles de tout utilisateur) {#everyday-tasks-same-as-any-user}

Ces fonctionnalités fonctionnent exactement comme décrit dans [Utiliser RAD](using-rad.md) :

- **Solutions → Catalogue de solutions → Modules RAD** — parcourez le catalogue, configurez les modules soit à l'aide de l'**Assistant conversationnel** (votre option par défaut), soit via le **Formulaire de configuration** guidé, puis lancez-les.
- **Déploiements** — suivez vos déploiements ; ouvrez-en un pour consulter les **Sorties**, l'**État du build** et l'historique des builds ; effectuez une **Mise à jour**, une **Suppression** ou un **Effacement (purge)** ; et notez les modules.
- **Crédits** — consultez votre solde et vos **Transactions de crédits** (avec **Exporter en CSV**), **Achetez des crédits** et gérez vos abonnements tant que la plateforme vend des crédits.

## Obtenir de l'aide {#getting-help}

Ouvrez la page **Aide** et utilisez l'onglet **Envoyer un message** pour contacter l'équipe de support ; vos tickets se trouvent dans l'onglet **Mes tickets** juste à côté. En tant que partenaire, vous disposez d'un rôle de membre du personnel, ce qui vous permet de créer un ticket sans crédits achetés. Le calculateur de **Retour sur investissement (ROI)**, destiné à estimer vos économies, est disponible sous forme d'onglet sur la page **Crédits**. Le lien **Contactez-nous** situé dans le pied de page redirige également vers l'Aide.
