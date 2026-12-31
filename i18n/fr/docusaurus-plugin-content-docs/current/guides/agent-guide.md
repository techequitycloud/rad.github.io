---
title: "Guide de l'agent"
description: "Guide de l'agent de la plateforme RAD — partage de votre lien de parrainage, gain d'une commission en argent sur les frais de module des utilisateurs parrainés, suivi dans Crédits → Mes commissions et fonctionnement des versements."
---

<!-- translated-from: docs/guides/agent-guide.md @ 2ea88681 sha256:b6e355914011 -->

# Guide de l'agent {#agent-guide}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/guides/Agent_Guide.png" alt="Guide de l'agent" style={{maxWidth: "100%", borderRadius: "8px"}} />

Destiné aux partenaires de parrainage qui touchent une commission en argent lorsque les personnes qu'ils parrainent paient des déploiements de modules sur RAD. Le rôle d'agent est un rôle commercial. Vous découvrez RAD ? Commencez par [Utiliser RAD](using-rad.md).

## Ce que vous pouvez faire {#what-you-can-do}

En tant qu'agent, votre rôle s'articule autour du parrainage et des commissions :

- Partagez votre lien de parrainage. Toute personne qui s'inscrit par son intermédiaire vous est rattachée.
- Gagnez une **commission en argent** sur les frais de module payés par ces utilisateurs avec des crédits qu'ils ont achetés.
- Gagnez des **crédits de bonus de parrainage** pour chaque personne qui s'inscrit puis, dans un délai de 90 jours, réussit un build de création ou de mise à jour ou achète des crédits, sans limite mensuelle.
- Suivez chaque commission et chaque versement qui vous a été fait dans **Crédits** > **Mes commissions**.

Le compte d'un agent détient généralement aussi le rôle d'**Utilisateur**, celui avec lequel chaque inscription commence. Si c'est votre cas, vous conservez toutes les fonctionnalités d'un utilisateur : déploiement de modules et de solutions, vos propres crédits et facturation, ainsi que vos déploiements. Consultez [Utiliser RAD](using-rad.md).

## Obtenir le rôle d'agent {#getting-the-agent-role}

Un administrateur attribue le rôle sur la page **Utilisateurs** (Users). Il ne peut être attribué que lorsque les utilisateurs peuvent payer sur la plateforme, c'est-à-dire lorsque le système de crédits est actif et qu'au moins un fournisseur de paiement (Stripe ou Flutterwave) est activé. Lorsque les paiements sont désactivés, un agent ne peut rien gagner, la case reste donc verrouillée. Un agent existant conserve son rôle si les paiements sont désactivés par la suite.

Si le rôle d'agent est votre seul rôle, vous arrivez sur **Crédits** (Credits), dans l'onglet **Mes commissions**, lorsque vous vous connectez. Si votre compte détient également le rôle d'utilisateur ou de formateur, vous arrivez sur **Solutions** comme n'importe quel utilisateur, et vos commissions sont accessibles en un clic sur **Crédits** > **Mes commissions**. Votre navigation supérieure inclut **Crédits**, **Tarifs** (Pricing) et **Aide** (Help), ainsi que les menus des autres rôles que vous détenez. (**Crédits** est masqué tant que le système de crédits de la plateforme est désactivé.)

## Votre lien de parrainage {#your-referral-link}

Votre lien et votre code se trouvent sur votre **Profil** (ouvrez le menu du profil en haut à droite), dans la section **Parrainer et gagner** (Refer and earn). Si votre compte détient également le rôle d'utilisateur ou de partenaire, l'onglet **Transactions de crédits** sur **Crédits** comporte un bouton **Lien de parrainage** qui vous y dirige. La carte **Inviter des amis** (Invite Friends) qui s'y trouve affiche votre code, un QR code, ainsi que les boutons **Copier le lien** (Copy Link) et **Partager** (Share). La carte apparaît chaque fois que le programme de parrainage est actif, y compris lorsque les parrainages sont illimités ; elle est masquée uniquement lorsque la plateforme a désactivé le programme, et elle n'est jamais affichée sur les comptes administrateurs.

Toute personne qui s'inscrit avec votre lien est rattachée à votre compte. Les auto-parrainages ne comptent pas, de même qu'une paire de comptes se parrainant mutuellement.

**Crédits de bonus de parrainage.** Chaque personne qui s'inscrit via votre lien ajoute des crédits de parrainage à votre solde dès qu'un de ses builds réussit (création ou mise à jour) ou qu'elle achète des crédits, dans les 90 jours suivant son inscription. Les utilisateurs ordinaires ne les obtiennent que jusqu'à une limite mensuelle. **Les agents n'ont aucune limite mensuelle** ; la carte indique donc combien de récompenses vous avez gagnées ce mois-ci sans plafond ni barre de progression, et en dessous, vos **parrainages récompensés au total**. Il s'agit uniquement de comptages : RAD ne vous montre jamais qui sont les personnes que vous avez parrainées — ni leurs noms, ni leurs adresses e-mail. Ce sont des crédits *offerts* : vous pouvez les dépenser pour des déploiements, mais ils ne constituent pas une commission et ne sont jamais versés.

## Comment fonctionne la commission {#how-commission-works}

Vous touchez une part des **frais de module** que vos utilisateurs parrainés paient **avec des crédits achetés** (provenant d'un abonnement ou d'une recharge).

| Compte pour la commission | Ne compte jamais |
|---|---|
| Les frais propres d'un module, y compris les frais fixes d'un projet Google Cloud ou d'un module de services partagés déployé de manière autonome (configurés sous une application, ils sont inclus dans son prix et n'engendrent pas de frais supplémentaires) | Les frais de build (liés au temps) et l'utilisation des projets Google Cloud |
| La partie d'un frais payée avec des crédits achetés | La partie payée avec des crédits gratuits ou offerts (inscription, mensuels, parrainage, codes d'événement), ou avec des crédits accordés par l'équipe financière de RAD |
| | Des frais annulés par RAD, tels que le premier déploiement gratuit d'un utilisateur |
| | Le supplément pour projet en libre-service |
| | Tout ce qui est dépensé dans une session de **lab** (formation) |
| | Tout ce qui est dépensé dans un **projet client** (un service géré par un abonné pour son client) |
| | Les abonnements et les achats de crédits eux-mêmes (vous gagnez lorsque les crédits sont *dépensés* en frais de module) |

- **Taux.** Fixé par les services financiers sous le nom de *Part des revenus de l'agent* (Agent Revenue Share, 15 % au moment de la rédaction), figé sur chaque frais au moment où il est facturé. Une modification ultérieure du taux ne modifie jamais ce que vous avez déjà gagné.
- **Devise.** La commission est calculée en dollars américains à partir du prix tarifaire des crédits. Par exemple, des frais de 100 crédits payés avec des crédits achetés, à raison de 10 crédits par dollar et de 15 %, rapportent **1,50 $**.
- **TVA.** Lorsqu'un utilisateur se voit facturer la TVA, la commission est calculée sur le montant **hors TVA**.
- **Chronologie.** Seuls les frais facturés **après** le parrainage de la personne et **pendant que vous déteniez le rôle d'agent** sont pris en compte. Si votre rôle est retiré, vous conservez ce que vous avez gagné pendant que vous l'aviez.
- **Les comptes désactivés ne rapportent rien.** Si votre compte est désactivé, aucune nouvelle commission n'est enregistrée pour vous, et les commissions déjà enregistrées sont **retenues sur les versements**. Elles restent sur votre relevé et ne sont payées que si le compte est réactivé.

## Suivi de vos commissions : Crédits → Mes commissions {#tracking-your-commission-credits--my-commission}

L'onglet **Mes commissions** (My Commission) fait office de relevé.

- **Totaux** en haut de page : **Gagné** (Earned), **Inversé** (Reversed), **En attente** (On hold), **Payable** (Payable), **En cours de versement** (In payout) et **Payé** (Paid).
- **Une ligne par commission** : date, module, frais du module, partie payée avec des crédits achetés, votre taux, commission et statut.
- **Statut** vous indique la situation de chaque commission :
  - **En attente jusqu'au** (On hold until) [date] : chaque commission est retenue pendant **30 jours** avant de pouvoir être versée, afin qu'un remboursement ou un frais contesté puisse d'abord être annulé (inversé).
  - **Payable** : délai de retenue dépassé, en attente du prochain versement.
  - **En cours de versement** : inclus dans un versement en cours de préparation par les finances.
  - **Payé** : inclus dans un versement que les finances ont marqué comme payé.
  - **Inversé — non payé** (Reversed — not paid) / **Déduit du prochain versement** (Deducted from next payout) : la commission a été annulée, le motif étant indiqué sur la ligne — soit par les finances (par exemple, les frais ont été remboursés), soit automatiquement lorsqu'un remboursement ou une rétrofacturation (chargeback) du paiement de l'utilisateur rend son solde de crédits achetés négatif alors que la commission est toujours en attente. Une commission déjà versée n'est jamais annulée automatiquement.
- **Vos versements** (Your payouts) liste chaque lot de versements qui vous a payé, marqué comme *payé* avec une date ou *en cours de versement*.

## Comment vous êtes payé {#how-you-get-paid}

Les versements sont effectués par les services financiers par **lots**, en argent, **en dehors de RAD** (par virement bancaire ou équivalent) :

1. Les finances choisissent une date de clôture et créent un lot. Elles regroupent tous les montants payables jusqu'à cette date et déduisent les éventuelles annulations.
2. Vous êtes inclus dès que votre total payable atteint le **minimum de 50 $** et que RAD a reçu votre facture correspondante. Tout montant inférieur est reporté au lot suivant ; rien n'est perdu.
3. Les finances vous paient et marquent le lot comme payé avec une référence de paiement. Votre relevé affiche alors ces commissions comme **Payées**.

Vous ne demandez pas les versements vous-même. Si vous pensez qu'un versement manque, créez un ticket depuis l'onglet **Envoyer un message** (Send Message) de la page **Aide** (Help).

## Ce que vous ne pouvez pas faire {#what-you-cant-do}

Le rôle d'agent est délibérément restreint. En tant qu'agent, vous ne pouvez pas :

- Voir l'identité des utilisateurs que vous avez parrainés, ni leur activité, leurs déploiements, leurs soldes ou leurs paramètres. Vous voyez combien vous en avez parrainés ; votre relevé indique les frais et le module, jamais leur compte.
- Exécuter ou approuver des versements, annuler des commissions ou consulter les chiffres d'autres agents.
- Publier ou gérer des modules, gérer des comptes utilisateurs ou modifier les paramètres de la plateforme.
- Agir au nom d'un autre utilisateur. Il n'y a pas d'emprunt d'identité nulle part dans RAD.

## Obtenir de l'aide {#getting-help}

Visitez la page **Aide** (Help) et utilisez l'onglet **Envoyer un message** (Send Message) pour ouvrir un ticket de support ; l'onglet **Mes tickets** (My Tickets) liste les tickets que vous avez ouverts ainsi que leur statut. En tant qu'agent, vous détenez un rôle de membre de l'équipe, vous pouvez donc ouvrir un ticket que vous ayez ou non acheté des crédits. Vous pouvez ouvrir jusqu'à 5 tickets par période de 24 heures. Vous pouvez également accéder à l'aide via le lien **Nous contacter** (Contact Us) dans le pied de page.
