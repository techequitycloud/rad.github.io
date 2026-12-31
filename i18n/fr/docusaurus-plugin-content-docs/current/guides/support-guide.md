---
title: "Support Guide"
description: "Guide de support de la plateforme RAD — gestion de la file d'attente des tickets de support et consultation des déploiements des clients dont les tickets ouverts vous sont assignés."
---

<!-- translated-from: docs/guides/support-guide.md @ 2ea88681 sha256:8b6493deb7c8 -->

# Support Guide {#support-guide}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/guides/Support_Guide.png" alt="Support Guide" style={{maxWidth: "100%", borderRadius: "8px"}} />

Destiné au personnel du helpdesk qui traite les demandes de support et aide les utilisateurs sur RAD. Vous débutez sur RAD ? Commencez par [Utiliser RAD](using-rad.md).

## Ce que vous pouvez faire {#what-you-can-do}

- Traiter les tickets de support sur l'onglet **Support Tickets** de la page **Help** — afficher les tickets créés via le formulaire d'aide, mettre à jour leur statut, ajouter des notes et vous les assigner.
- Afficher les déploiements des clients dont les tickets ouverts vous sont assignés, sur la page **Deployments**.
- Restaurer la configuration d'un déploiement que la politique de rétention a marquée pour suppression, à la demande de son propriétaire.
- Créer votre propre ticket sur l'onglet **Send Message** de la page **Help**.

Si le support est votre seul rôle, vous arrivez sur la page **Help** lors de votre connexion ; si votre compte possède également le rôle d'utilisateur (User), de formateur (Trainer) ou de partenaire (Partner), vous arrivez sur **Solutions** comme n'importe quel utilisateur, et la file d'attente du support est accessible en un clic sur **Help**. Votre barre de navigation supérieure affiche **Deployments**, **Pricing** et **Help**, ainsi que **Credits** et **Solutions** si votre compte possède également le rôle d'utilisateur. (**Support Tickets** est un onglet situé dans la page Help, à côté de **Send Message** et **My Tickets**.) L'onglet **Setup Requests** ne fait pas partie du rôle de support — il contient les chiffres de revenus des partenaires, il est donc réservé aux administrateurs et au service financier.

## Traiter les tickets d'assistance {#handling-support-tickets}

L'onglet **Support Tickets** de la page **Help** est votre espace de travail principal.

1. Cliquez sur **Help** dans la barre de navigation supérieure, puis ouvrez l'onglet **Support Tickets**.
2. La liste s'ouvre sur les 7 derniers jours et se charge immédiatement. Pour consulter des périodes plus anciennes, modifiez les dates **From** et **To** et cliquez sur **Load Tickets** ; les deux dates sont obligatoires et la plage ne peut pas dépasser 366 jours. Vous obtenez les 100 tickets les plus récents de cette période, réduisez donc la plage de dates si vous pensez qu'il vous manque des tickets plus anciens. Vous pouvez également filtrer par statut et par assignataire (**All assignees**, **Assigned to me**, **Unassigned**), et télécharger ce que vous visualisez avec **Export CSV**. Chaque ticket consigne ce qu'un utilisateur a soumis via le formulaire d'aide.
3. Ouvrez un ticket pour en voir les détails.
4. Mettez à jour le **statut** du ticket au fur et à mesure de votre intervention :
   - **New** — vient d'être reçu, non encore pris en charge.
   - **In progress** — vous travaillez activement dessus.
   - **Resolved** — le problème a été traité.
   - **Closed** — le ticket est terminé et ne nécessite aucune action supplémentaire.
5. **Ajoutez des notes** pour consigner vos découvertes, vos conseils ou les étapes suivies. Les notes permettent de garder un historique clair du ticket pour vous et vos coéquipiers.
6. **Assignez-vous** (Claim) un ticket non assigné pour en prendre la responsabilité, ou **libérez** (**Release**) un ticket que vous détenez si vous l'avez pris par erreur. L'assignation est également ce qui vous donne accès aux déploiements de ce client. Vous ne pouvez vous assigner qu'un ticket qui est toujours ouvert, et réouvrir uniquement un ticket que vous détenez. Vous ne pouvez pas retirer un ticket à un autre agent ni en confier un à un collègue — demandez à un administrateur ou à l'équipe financière de le réassigner. Pour recevoir un e-mail lorsqu'un ticket vous est assigné, activez **Support ticket assigned to me** dans les paramètres de notification de votre **Profile**.

## Where tickets come from {#where-tickets-come-from}

Les tickets sont créés depuis la page **Help**.

- Sur la page **Help**, l'onglet **Send Message** est un formulaire de contact. Lorsqu'un utilisateur le remplit et le soumet, RAD crée un ticket de support et envoie un e-mail à l'équipe de support.
- Le lien **Contact Us** dans le pied de page mène également à la page Help.

Lorsqu'un utilisateur demande comment vous joindre, orientez-le vers **Help → Send Message** (ou le lien **Contact Us** du pied de page). Tout ce qu'il y soumet apparaît pour vous dans l'onglet **Support Tickets**. La création d'un ticket nécessite des crédits achetés (un abonnement ou une recharge) uniquement tant que des crédits sont en vente — un utilisateur n'en ayant aucun se voit inviter à acheter des crédits à la place. Tant que les achats sont désactivés, n'importe qui peut créer un ticket. Les comptes du personnel — administrateurs, partenaires, finance, support, agents et formateurs — en sont exemptés et peuvent toujours en créer un, ce qui inclut vous-même. Chaque utilisateur peut créer jusqu'à 5 tickets en 24 heures.

Un ticket créé à partir du bouton **Ask for help** d'un déploiement en échec contient l'ID de ce déploiement, son statut, son palier de projet ainsi que la section **What the platform already found** : l'explication de l'échec connu qui a été affichée au client, toute suggestion d'IA déjà générée pour ce build, et s'il l'a vue avant de soumettre sa demande. Un tel ticket est classé comme **Technical** (Technique) sauf si le client a choisi une autre catégorie, et se voit attribuer au moins la priorité **High** (Élevé) lorsque le déploiement se trouve dans un projet de niveau production. Partez de ce diagnostic : le client l'a déjà vu et a estimé que cela ne résolvait pas son problème, le lui répéter n'aide donc que rarement. Un déploiement n'est joint que lorsque le client pouvait lui-même le voir.

De nombreux échecs ne parviennent jamais jusqu'à vous. Lorsque RAD reconnaît un échec, il en explique la cause sur l'étape en échec et dans l'e-mail d'échec. Les **suggestions de correction** par IA (**Suggested fixes**) couvrent bon nombre des cas restants, et avant qu'un ticket ne soit envoyé, le client voit ce que RAD sait déjà et il lui est demandé si cela résout le problème. Sur le formulaire **Send Message** également, le client voit d'abord **Before you send this** : une question de facturation trouve une réponse dans les registres de son propre compte, et toute autre question reçoit une réponse par IA provenant des guides de RAD (pour les clients disposant de crédits achetés et pour le personnel ; cela est décompté de leur quota d'IA quotidien). Ils peuvent tout de même envoyer le ticket. Un client dont le déploiement est bloqué en cours de traitement peut utiliser **Check status** pour corriger la situation lui-même, sans ticket.

Les utilisateurs peuvent suivre leurs propres tickets : l'onglet **Help** > **My Tickets** affiche chaque ticket qu'ils ont créé, du plus récent au plus ancien, avec son statut (**New**, **In progress**, **Resolved** ou **Closed**). Le statut que vous définissez est donc celui que voit le client. Vos **notes** sont internes et ne sont jamais montrées au client, pas plus que l'identité de l'agent à qui le ticket est assigné.

Un utilisateur peut également **retirer** (**withdraw**) un ticket qui n'est pas fermé, pour indiquer qu'aucune intervention supplémentaire n'est nécessaire. Il se ferme immédiatement, et dans **Support Tickets**, le ticket développé affiche **Withdrawn by the customer** ainsi que la date. Sa fermeture met fin à l'accès de l'agent assigné aux déploiements de ce client, comme le fait toute fermeture.

## Votre historique de tickets est enregistré {#your-ticket-history-is-recorded}

Chaque assignation, libération, réassignation et modification de statut que vous effectuez sur un ticket est désormais enregistrée, avec l'horodatage et l'auteur de l'action. Les administrateurs utilisent cet historique pour établir un rapport par agent : tickets qui vous sont assignés, résolus et fermés, rouverts, libérés, et temps écoulé entre la prise en charge d'un ticket et sa résolution, par rapport à un temps cible pour chaque priorité. Le chronomètre démarre lorsque le ticket vous est assigné, et non lorsque le client l'a créé, et repart à zéro si le ticket est transféré à un autre agent. Un ticket que le client retire pendant que vous le détenez est comptabilisé séparément — il ne vous est jamais imputé comme non résolu, ni compté comme une résolution. La simple modification de notes n'enregistre rien.

## Afficher les déploiements {#viewing-deployments}

La page **Deployments** vous permet de consulter des déploiements lorsque vous aidez un utilisateur. Vous ne pouvez pas accéder à la console de **synchronisation** (**Sync**) du module — la gestion des modules est réservée aux administrateurs et aux partenaires.

1. Cliquez sur **Deployments** dans la barre de navigation supérieure.
2. La vue est **limitée à vos propres tickets** : elle liste les déploiements des clients dont les tickets vous sont assignés et sont toujours **New** ou **In progress**. L'assignation d'un ticket est ce qui vous donne accès aux déploiements de ce client ; le résoudre ou le fermer supprime cet accès, et rouvrir le ticket le rétablit. Si vous avez besoin d'un déploiement appartenant au ticket de quelqu'un d'autre, demandez à l'agent qui le détient ou à un administrateur. Votre périmètre couvre au maximum 29 clients à la fois ; si vous détenez des tickets ouverts pour un nombre supérieur, résolvez-en ou libérez-en certains pour voir les autres. S'il n'y a rien dans votre périmètre et que le support est votre seul rôle, la page indique **No deployments** et explique que les déploiements des clients apparaissent tant que leurs tickets ouverts vous sont assignés.
3. Chaque ligne affiche le module, l'ID du déploiement, la note en étoiles, l'auteur du déploiement, sa date de création, sa durée, son statut et l'action. Il n'y a pas de colonne de projet ou de crédits — ouvrez le déploiement pour accéder à son projet, et son onglet **Builds** pour voir ce que chaque build a consommé.
4. Ouvrez un déploiement pour consulter sa vue d'ensemble (avec les valeurs secrètes masquées), l'état des builds (**Build Status** : journaux en direct, avec les secrets masqués), l'historique des builds (**Builds**) et, pour un déploiement de lab, son panneau de lab. L'onglet **Outputs** ne vous est pas accessible : les sorties peuvent contenir des chaînes de connexion et des identifiants générés, seuls le propriétaire du déploiement et les administrateurs peuvent donc les lire — tout comme les variables de configuration du déploiement et les identifiants générés par le module. Demandez à l'utilisateur toute valeur dont vous avez besoin depuis cet emplacement.

Un déploiement **Deleted** (Supprimé) n'est répertorié pour vous que si sa configuration fait partie de celles que la politique de rétention a marquées pour suppression — le type que vous pouvez restaurer (voir ci-dessous) ; les autres enregistrements supprimés sont exclus, comme c'est le cas pour quiconque ne peut pas agir dessus.

Utilisez l'ID de déploiement fourni par un utilisateur pour trouver son déploiement spécifique et examiner son statut et ses journaux. L'ouverture du statut de déploiement, des journaux de build ou de l'historique des crédits d'un autre utilisateur est enregistrée dans le journal d'audit de la plateforme pour votre compte. C'est normal lorsque vous travaillez sur son ticket — c'est pourquoi il est préférable de limiter vos consultations aux tickets que vous détenez.

## Restoring a configuration marked for removal {#restoring-a-configuration-marked-for-removal}

Lorsqu'un déploiement est inactif depuis plus longtemps que la période de rétention, RAD marque sa **configuration** (ses paramètres enregistrés et son état Terraform) pour suppression et envoie un e-mail au propriétaire. L'e-mail lui indique de contacter le support s'il souhaite la conserver. Les ressources cloud associées ne sont affectées dans aucun des deux cas.

Pour la restaurer :

1. Assignez-vous le ticket du client afin que ses déploiements apparaissent dans votre vue.
2. Ouvrez le déploiement indiqué par le ticket. Une bannière indique **This deployment's configuration is scheduled for removal**.
3. Sélectionnez **Restore**, avant la date indiquée dans l'e-mail du client.

La configuration revient à son état initial et est conservée dans RAD pour une nouvelle période de rétention complète. Si les ressources du déploiement avaient déjà été supprimées avant qu'il ne soit marqué, il reste un déploiement supprimé : la restauration conserve ses paramètres, elle ne recrée rien. Chaque restauration est enregistrée dans le journal d'audit de votre compte. Une fois la date dépassée, la configuration est perdue et ne peut plus être restaurée.

## Ce que l'assistance ne peut pas faire {#what-support-cant-do}

Pour clarifier les attentes, le rôle de support ne comprend **pas** les éléments suivants :

- Afficher ou modifier des comptes utilisateurs.
- Modifier les crédits ou les rôles de quiconque.
- Connecter un dépôt GitHub ou synchroniser des modules.
- Mettre à jour, supprimer, purger, annuler, redéployer ou utiliser **Check status** sur le déploiement de quelqu'un d'autre, ni lire ses variables de configuration, ses sorties ou ses identifiants générés — ces éléments restent réservés au propriétaire du déploiement et aux administrateurs. La restauration est limitée aux configurations que la politique de rétention a marquées pour suppression (voir ci-dessus) ; un déploiement **purgé** ne peut être restauré que par un administrateur.
- Voir les déploiements à l'échelle de la plateforme — uniquement ceux des clients dont les tickets ouverts vous sont assignés.
- Les demandes d'installation (**Setup Requests**) — les administrateurs et le service financier s'en occupent.
- Agir au nom d'un autre utilisateur — il n'y a aucun emprunt d'identité nulle part dans RAD.

Si une demande nécessite l'une de ces actions, transmettez-la à un administrateur (ou au service financier pour les ajustements de crédits).

## Obtenir de l'aide {#getting-help}

- Pour les notions de base de la plateforme — connexion, navigation, crédits et fonctionnement des déploiements — consultez [Utiliser RAD](using-rad.md).
- Pour vos propres questions, utilisez la page **Help** : l'onglet **Send Message** crée un ticket qui atterrit dans la même file d'attente de support que celle que vous traitez. Vos propres tickets se trouvent dans l'onglet **My Tickets** juste à côté.
