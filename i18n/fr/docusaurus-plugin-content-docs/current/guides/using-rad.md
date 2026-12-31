---
title: "Using RAD"
description: "How to use the RAD Platform: signing in, navigation, roles, deploying modules to your own Google Cloud project, credits, and billing."
---
<!-- translated-from: docs/guides/using-rad.md @ c54ac565 sha256:ece3979ecb50 -->

# Using RAD {#using-rad}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/guides/Using_RAD.png" alt="Using RAD" style={{maxWidth: "100%", borderRadius: "8px"}} />

Il s'agit de la vue d'ensemble partagée par tous les utilisateurs de RAD. Elle couvre la connexion, la navigation, les rôles et les concepts clés (modules, déploiements, crédits, facturation et obtention d'aide). Chaque guide de rôle renvoie ici pour les bases, puis se concentre sur les attributions spécifiques de ce rôle.

---

## Qu'est-ce que RAD {#what-is-rad}

RAD (Rapid Application Deployment) est un portail web permettant de déployer des modules Google Cloud prêts à l'emploi sans écrire de code d'infrastructure. Vous choisissez un module, remplissez un formulaire de configuration guidé, et la plateforme le provisionne pour vous sur Google Cloud.

L'utilisation est facturée en **crédits** : la plupart des modules coûtent un nombre fixe de crédits à déployer, le temps de build est inclus, et votre solde est vérifié avant qu'un déploiement ne soit exécuté.

---

## Se connecter {#signing-in}

1. Ouvrez la page de connexion de RAD et cliquez sur **Sign in with Google**. Google est le seul moyen de se connecter.
2. Choisissez votre compte Google.

La première fois que vous vous connectez, votre compte est créé automatiquement — il n'y a pas de page d'inscription séparée : l'inscription et la connexion utilisent le même bouton sur `/signin`, et toute page ouverte en étant déconnecté vous y redirige. Les nouveaux comptes commencent avec le rôle **User** et sont actifs immédiatement. Il vous est demandé d'accepter les conditions de la plateforme avant que la console ne s'ouvre ; cette acceptation est enregistrée sur votre compte, et il vous sera demandé de les accepter à nouveau si elles sont mises à jour par la suite. En cas de refus, vous restez déconnecté sans être bloqué — le bouton **Sign out** reste disponible sur cet écran.

La page sur laquelle vous arrivez dépend de votre rôle. Les administrateurs s'ouvrent sur **Users** et Finance sur **Billing**, car chacun se connecte pour effectuer une tâche particulière ; il en va de même pour les comptes Support et Agent qui ne détiennent aucun autre rôle, respectivement sur **Help** et sur **Credits → My Commission**. Un opérateur de support ou un agent qui est également utilisateur, formateur ou partenaire arrive comme tel. Les utilisateurs et les formateurs s'ouvrent sur **Solutions** : sur **Build Solution avec l'IA** (Build Solution with AI) si vous y avez accès — crédits achetés, issus d'un abonnement ou d'une recharge — sinon sur **Solution Catalog → RAD modules**. Un agent qui est également utilisateur ou partenaire arrive de la même manière. Les partenaires ont toujours accès, ils s'ouvrent donc sur **Build Solution avec l'IA** (Build Solution with AI). Un utilisateur ou un formateur sans crédits achetés qui n'a pas encore connecté son propre projet Google Cloud se voit d'abord proposer **Connect your Google Cloud project** : RAD vérifie que vous contrôlez le projet, qu'il est possible d'y déployer et que la facturation est activée, afin que votre premier déploiement n'échoue pas en cours de route ; **Skip for now** permet de passer directement au catalogue. Si vous avez cliqué sur **Deploy** sur un module du catalogue public de la page de connexion avant de vous connecter, vous arrivez directement sur ce module, prêt à être déployé. (Si la plateforme fonctionne en mode privé, seuls les utilisateurs disposant déjà d'un compte RAD peuvent se connecter — l'auto-inscription est désactivée, veuillez donc demander à un administrateur de créer votre compte si vous ne parvenez pas à vous connecter.)

Pour vous déconnecter, ouvrez le **menu déroulant du profil** dans le coin supérieur droit et choisissez **Sign Out**.

### Langue {#language}

RAD est disponible en **anglais** et en **français**. Choisissez votre langue dans le sélecteur de langue situé dans la barre supérieure — il se trouve également sur les pages de connexion et de tarification. RAD recharge la page sur laquelle vous vous trouvez dans cette langue et mémorise votre choix, de sorte qu'actualiser une page ou suivre un lien le conserve. Les descriptions des modules, des solutions et des formules, l'assistant conversationnel ainsi que les e-mails envoyés par RAD respectent ce choix : les e-mails sont rédigés dans la langue que vous avez utilisée en dernier dans la console.

---

## S'y retrouver {#finding-your-way-around}

La barre de navigation supérieure n'affiche que les éléments pertinents pour votre ou vos rôles. Où que vous soyez, vous trouverez :

- Un **menu déroulant du profil** (en haut à droite) avec **Your Profile** et **Sign Out**.
- Un **sélecteur de langue** dans la barre supérieure, à côté du bouton de thème clair/sombre.
- **Ask AI** dans la barre supérieure (dans le menu sur mobile) : interrogez l'assistant IA de RAD sur les modules, la tarification ou les déploiements en langage clair. Il est également présent sur les pages de connexion, de tarification et de guides. Au sein de la console, il répond à partir de ces guides et renvoie vers la section utilisée. Ses réponses pouvant comporter des erreurs, veuillez vérifier tout élément important ; chaque fois que vous l'ouvrez, la conversation recommence à zéro. Au sein de la console, cette fonctionnalité requiert des crédits achetés ou un rôle d'équipe (staff).
- **Pricing**, juste avant **Help** dans la navigation supérieure — les tarifs de RAD, affichés au sein de la console.
- Dans le pied de page : **Contact Us** (vers la page **Help**), **Feedback** (le tableau d'avis public de RAD, sur fider.radmodules.dev, où vous pouvez suggérer des améliorations et voter pour elles), les documents relatifs aux conditions d'utilisation et à la confidentialité, **Cookie settings**, de nouveau **Pricing**, le **Deployment Guide** et le **Blog**.

Il n'y a pas de tableau de bord combiné séparé — chaque élément de la barre de navigation supérieure constitue sa propre page.

Après votre connexion, RAD vous dirige vers la page correspondant à votre rôle :

- **User**, **Trainer** → **Solutions**, sur **Build Solution avec l'IA** (Build Solution with AI) si vous disposez de crédits achetés, sinon sur **Solution Catalog → RAD modules**
- **Partner** → **Solutions**, sur **Build Solution avec l'IA** (Build Solution with AI)
- **Admin** → **Users**
- **Finance** → **Billing**
- **Agent** → **Credits**, sur l'onglet **My Commission** — sauf si vous êtes également utilisateur ou formateur, auquel cas vous arrivez comme tel
- **Support** → **Help** — sauf si vous êtes également utilisateur, formateur ou partenaire, auquel cas vous arrivez comme tel
- Aucun rôle attribué pour l'instant → **Help**

---

## Les rôles en un coup d'œil {#roles-at-a-glance}

Vous pouvez détenir plusieurs rôles à la fois (par exemple, Agent et Partner), et un **Partner est également toujours un User**. Les rôles sont attribués par un administrateur.

| Rôle | Ce qu'il fait | Point de départ |
| :--- | :--- | :--- |
| **User** | Parcourt le catalogue, déploie et gère ses propres modules, gère ses crédits | Solutions |
| **Admin** | Tout ce qu'un utilisateur peut faire, plus l'administration complète de la plateforme : utilisateurs, paramètres, modules et supervision | Users |
| **Partner** | Un utilisateur qui publie également ses propres modules et en tire des revenus | Solutions |
| **Agent** | Un rôle commercial : perçoit une commission en argent sur les frais de module payés avec des crédits achetés par les utilisateurs qu'il a parrainés | Credits → My Commission (Solutions s'il est aussi User ou Trainer) |
| **Finance** | Rapports financiers et versements : paliers d'abonnement, paramètres et attributions de crédits, codes d'événements, revenus, factures ; supervision des lab (affichage de chaque session et fin de session) | Billing |
| **Support** | Trie les tickets de support ; consulte les déploiements des clients dont les tickets ouverts lui sont assignés | Help |
| **Trainer** | Exécute des sessions de lab depuis **Solutions → Managed Environments** — un environnement de lab par participant — et gère les environnements qu'il a provisionnés ; dispose également de toutes les fonctionnalités d'un User | Solutions |

Consultez les guides des rôles à la fin pour la liste complète des tâches.

---

## Core concepts {#core-concepts}

### The module catalog (Solutions → Solution Catalog → RAD modules) {#the-module-catalog-solutions--solution-catalog--rad-modules}

**RAD modules**, sur l'onglet **Solution Catalog** de **Solutions**, représente le catalogue des modules. Chaque module apparaît sous la forme d'une **carte** affichant sa description, un lien vers la documentation, une note moyenne en étoiles, le nombre de fois qu'il a été déployé, ainsi que son prix : le **frais** unique, facturé lors de la réussite du premier déploiement, affiché de la même manière sur chaque carte du catalogue. Le temps de build est inclus dans le prix.

Il existe deux types de modules :

- Les **Platform modules** — publiés par RAD.
- Les **Partner modules** — publiés par les partenaires.

Si vous êtes un partenaire avec votre propre dépôt de modules connecté, vous verrez deux onglets (vos propres **Partner Modules** et **Platform Modules**, qui inclut également les modules publics des autres partenaires). Tous les autres utilisateurs voient un catalogue combiné unique de modules publics.

Vous pouvez **épingler** (pin) les modules que vous utilisez le plus afin qu'ils restent en haut, **rechercher** par nom, filtrer par **catégorie** à partir de la liste située à côté de la grille, et parcourir le catalogue de page en page. Une bande de statistiques en haut indique le total des déploiements, votre solde de crédits (lorsque les crédits sont activés) et la durée de conservation de l'historique des déploiements.

### Déployer un module {#deploying-a-module}

1. Cliquez sur la carte d'un module, puis choisissez comment le configurer. L'**Conversational Assistant** (assistant conversationnel) est l'option par défaut pour toute personne disposant de crédits achetés (toujours le cas pour les partenaires) ; sans cela, le **Configuration Form** (formulaire de configuration) est défini par défaut et l'assistant s'affiche, mais reste verrouillé tant que vous n'avez pas acheté de crédits. Le **Configuration Form** est le formulaire guidé en plusieurs étapes — remplissez les champs et utilisez **Next** (Suivant) pour passer d'une étape à l'autre. L'**Conversational Assistant** décrit chaque paramètre en un seul message et propose des modifications à mesure que vous décrivez ce que vous souhaitez ; vous appliquez vous-même chaque modification proposée, de sorte que rien n'est configuré sans votre accord. Vous pouvez passer de l'un à l'autre à tout moment, et tous deux écrivent la même configuration.

   Il y a deux choses que l'assistant refuse délibérément de faire. Il ne voit ni ne définit jamais de **secret** (clé API, jeton ou mot de passe) : il vous indique que le champ existe et vous saisissez la valeur dans la case en surbrillance sur la page — jamais dans le chat, où elle serait envoyée au modèle et conservée dans la conversation. De plus, il n'accepte pas de valeur qui enfreint la règle propre d'un champ ; il vous indique quelle est la règle et vous demande une valeur corrigée plutôt que de modifier discrètement ce que vous avez tapé. Il en va de même pour une région qu'un projet géré par RAD ne peut pas utiliser : il le signale et liste les régions autorisées.
2. Le formulaire s'ouvre avec un panneau **What will be deployed** (Ce qui sera déployé) listant tout ce que le déploiement crée — dans un projet géré par RAD, le projet Google Cloud et les services partagés ainsi que l'application — et indique si chaque élément est créé, mis à jour au préalable, ou existe déjà et est réutilisé gratuitement. Une boîte de dialogue de confirmation apparaît si le module coûte des crédits, comporte des dépendances ou nécessite des autorisations spéciales.
3. Cliquez sur **Deploy Module** (Déployer le module). Le déploiement est mis en file d'attente et provisionné, et RAD ouvre la page propre au nouveau déploiement sur son onglet **Build Status** (État du build) pour vous permettre de suivre son exécution. Si vous n'avez pas assez de crédits, RAD affiche le coût du module par rapport à votre solde et vous invite à effectuer une recharge.

Les modes de base et avancé déterminent les paramètres accessibles, et non ce que vous payez. Un nouveau déploiement est toujours créé avec les paramètres essentiels uniquement, et est facturé au tarif du module tel que décrit dans [Crédits](#credits). L'ensemble complet des paramètres — le **mode avancé** (**advanced mode**) — n'est proposé que lorsque vous **mettez à jour** un déploiement, et une mise à jour ne facture jamais de frais de module.

Sur la page **Deployments** (Déploiements), chaque ligne indique le module, l'ID de déploiement, une **note en étoiles** modifiable, la date de création, la durée, le statut et l'action. Il n'y a pas de colonne de projet ou de crédits : ouvrez un déploiement pour accéder à son projet, et son onglet **Builds** (Builds) pour voir ce que chaque build a consommé. Les administrateurs et le support disposent d'une colonne supplémentaire indiquant qui a effectué le déploiement. Les administrateurs peuvent basculer entre **All Deployments** (Tous les déploiements) et **My Deployments** (Mes déploiements) ; le support ne dispose d'aucun commutateur et ne voit que les déploiements des clients dont les tickets ouverts lui sont assignés, et non l'ensemble de la plateforme ; tout le monde voit ses propres déploiements. Un déploiement **Deleted** (Supprimé) reste répertorié uniquement pour les utilisateurs qui peuvent encore le purger (ou, pour le support, le restaurer) — par exemple, un participant à un lab ne voit pas les environnements que son formateur a supprimés.

Cliquez sur un déploiement pour ouvrir ses détails, qui comportent trois onglets :

- **Outputs** (Sorties) — les résultats non sensibles (tels que les URL et les points de terminaison), affichés une fois que le déploiement a réussi et qu'il y a des sorties à présenter.
- **Build Status** (État du build) — les journaux en direct lors de l'exécution du déploiement. Une fois le déploiement réussi, **Explain this** (Expliquer ceci) ouvre un résumé en clair de ce qui a été créé dans votre projet Google Cloud ; en cas d'échec d'une étape, RAD en explique la cause lorsqu'il la reconnaît, **Suggest fixes** (Suggérer des correctifs) propose des causes et des étapes suggérées par l'IA lorsqu'il ne la reconnaît pas (et, lorsqu'un simple changement de paramètre peut aider, **Apply suggested fix** (Appliquer le correctif suggéré) ouvre le formulaire de mise à jour pré-rempli pour que vous puissiez l'examiner), et **Search for a fix** (Rechercher un correctif) et **Ask for help** (Demander de l'aide) fonctionnent tous deux à partir de l'erreur renvoyée par cette étape. Reportez-vous à la section [En cas d'échec d'un déploiement](user-guide.md#when-a-deployment-fails). **Download** (Télécharger) enregistre l'intégralité du journal sous forme de fichier texte, avec les secrets masqués.
- **Builds** (Builds) — l'historique des builds pour ce déploiement.

Depuis la vue des détails, vous pouvez effectuer les actions suivantes :

- **Update** (Mettre à jour) — rouvrir le formulaire de configuration (pré-rempli) et appliquer à nouveau les modifications. Disponible une fois qu'un déploiement est terminé.
- **Delete** (Supprimer) — choisir **Delete** pour supprimer les ressources cloud, ou **Purge** pour retirer le déploiement de RAD *sans* détruire les ressources cloud (utile lorsqu'un déploiement est bloqué ou a été modifié en dehors de RAD). Un déploiement qui appartient à une solution ne peut être supprimé ou purgé qu'à partir de la page de la solution. Un projet GCP géré par RAD (« GCP Project on RAD ») est détruit de la même manière, mais comme cela entraîne la suppression de tout le projet, RAD refuse l'opération si un autre déploiement est encore en cours d'exécution dans ce projet et liste ceux à supprimer en premier. Google conserve un projet supprimé récupérable pendant environ 30 jours. Les conditions de Google Cloud ne garantissant pas qu'un projet restauré sera utilisable, il ne faut pas compter sur une restauration pour récupérer un projet supprimé : effectuez des sauvegardes appropriées de vos données et de votre configuration avant de supprimer, et si une restauration échoue, redéployez l'application et restaurez sa configuration à partir de ces sauvegardes.
- **Cancel** (Annuler) — libère un déploiement qui est toujours en file d'attente (**Queued**) ou en attente (**Waiting**) et qui n'a pas commencé à être compilé, ou une purge qui s'est bloquée.
- **Check status** (Vérifier le statut) — proposé lorsqu'un déploiement affiche les statuts Queued, Pending (En attente), Working (En cours) ou Deleting (Suppression en cours) pendant une heure sans aucun changement. RAD demande à Cloud Build si un build est toujours en cours d'exécution ; si ce n'est pas le cas, le statut est corrigé pour vous permettre de le supprimer ou de le mettre à jour, et s'il y en a un, il vous indique quand il se terminera. Reportez-vous à la section [Lorsqu'un déploiement semble bloqué](user-guide.md#when-a-deployment-seems-stuck).

Les statuts de déploiement que vous pouvez rencontrer incluent Queued, Pending, Working, Waiting (en attente de la fin d'un déploiement prérequis), Success, Failure, Internal Error, Deleting, Deleted, Cancelled, Timeout et Expire.

### Solutions {#solutions}

**Solutions** regroupe tout ce que vous pouvez déployer, réparti sur deux onglets — et c'est l'endroit où les utilisateurs, partenaires et formateurs atterrissent après s'être connectés (voir [Connexion](#signing-in)). Après ces deux onglets vient **Managed Environments** (Environnements gérés) : les projets clients tant que la plateforme les propose (voir le [Guide des projets clients](client-projects-guide.md)) et, pour les formateurs, le service financier et les administrateurs, les sessions de lab tant qu'elles sont activées. Sa vue **All** (Tous) répertorie les deux ; les vues **Lab sessions** (Sessions de lab) et **Client projects** (Projets clients) disposent chacune de leur propre bouton de création (**New lab session** (Nouvelle session de lab), **New client project** (Nouveau projet client)) pour les utilisateurs autorisés à en créer un. Si quelqu'un d'autre exécute un environnement pour vous — un emplacement dans le lab d'un formateur, ou un projet client qu'un partenaire gère pour vous —, l'onglet apparaît également pour vous, avec une vue **Run for you** (Exécuté pour vous) qui les liste.

- **Build Solution with AI** (Créer une solution avec l'IA) — répondez à quatre questions simples et RAD détermine quelles applications fournissent ce que vous avez décrit, chiffre l'ensemble et estime le temps nécessaire. **Build this** (Créer ceci) l'enregistre comme l'une de vos solutions et l'ouvre, prête à être déployée. Commencez ici si vous savez ce que vous voulez accomplir mais pas comment cela s'appelle. Cet outil est également accessible directement à l'adresse **/build**. Il nécessite des crédits achetés (les partenaires y ont toujours accès) ; sans cela, l'onglet affiche sa fonction en mode verrouillé, avec un bouton **Buy credits** (Acheter des crédits) tant que la plateforme vend des crédits.
- **Solution Catalog** (Catalogue de solutions) — tout ce qui est prêt à être déployé, avec un filtre de type en haut (**All** (Tous) · **My solutions** (Mes solutions) · **RAD solutions** (Solutions RAD) · **RAD modules** (Modules RAD)). **All** affiche chaque type sur une page, chacun sous son propre titre, en omettant tout type qui n'a rien à afficher ; la liste des catégories située à côté de la grille n'apparaît que lorsqu'un seul type (**RAD solutions** ou **RAD modules**) est sélectionné, car les solutions et les modules utilisent des catégories différentes. La zone de recherche située au-dessus des onglets recherche dans l'ensemble du catalogue de solutions, et votre requête est conservée lorsque vous changez de type.
  - **My solutions** — les bundles que vous avez composés vous-même. Décrivez ce que vous souhaitez construire, et RAD suggère des modules du catalogue accompagnés d'une courte explication pour chacun. Ajoutez ceux que vous voulez, donnez un nom à l'ensemble et enregistrez. Vos solutions personnalisées sont privées, affichent le statut **Draft** (Brouillon) jusqu'au déploiement, puis **Deployed** (Déployé) par la suite, et se déploient via exactement le même pipeline qu'une solution RAD. Lorsqu'aucun lien connu n'existe entre deux membres, RAD l'indique sur la carte au lieu de deviner.
  - **RAD solutions** — des bundles de modules prêts à l'emploi sélectionnés par RAD, regroupés par catégories. Chaque carte indique un coût total en crédits ainsi qu'une note moyenne calculée à partir des modules qu'elle contient.
  - **RAD modules** — le catalogue de modules décrit ci-dessus.

Les modules d'une solution sont regroupés en **waves** (vagues), qui définissent un ordre de déploiement approximatif — mais ce qui conditionne réellement le démarrage d'un membre est sa véritable dépendance de configuration vis-à-vis d'un autre membre : il attend uniquement la fin de ce producteur spécifique, et non de toute sa vague nominale. Par conséquent, les membres sont fréquemment provisionnés simultanément au sein d'une même vague et entre différentes vagues. Le provisioning d'une solution vous guide à travers un formulaire de configuration unique couvrant l'ensemble de ses membres. Le **déploiement de solution** qui en résulte dispose de sa propre page de détails, où — tout comme pour le déploiement d'un module — vous pouvez le mettre à jour, le supprimer ou le purger.

### Crédits {#credits}

L'utilisation est décomptée en crédits, répartis sur quatre soldes distincts :

- **Awards** (crédits offerts) — crédits gratuits (inscription, mensuels, parrainage), remis à zéro chaque mois ; les crédits d'inscription sont conservés pendant au moins 30 jours. À compter du 1er décembre 2026, l'attribution mensuelle est réservée par défaut aux comptes actifs (un build réussi ou un achat) au cours des 30 jours précédents.
- **Event credits** (crédits d'événement) — crédits gratuits obtenus à l'aide d'un code fourni lors d'un événement partenaire RAD. Ils expirent à leur propre date d'expiration.
- **Subscription** (abonnement) — crédits issus d'une formule d'abonnement. Lorsque la plateforme est configurée pour les réinitialiser, un renouvellement remplace l'allocation au lieu de s'y ajouter.
- **Top-up** (recharge) — crédits achetés directement en une seule fois. Ceux-ci n'expirent jamais.

Les consommations prélèvent d'abord les crédits offerts, puis les crédits d'événement, puis l'abonnement, et enfin la recharge, de sorte que les crédits qui expirent le plus tôt sont utilisés en premier. Votre **balance** (solde) regroupe l'ensemble de ces crédits et est vérifiée avant chaque déploiement.

Le déploiement d'un module coûte le tarif de ce module, et **le temps de build est inclus dans le prix**. Le tarif est réservé lors de votre confirmation et débité lors du premier succès du déploiement. Votre premier déploiement réussi est gratuit, quel que soit le tarif du module : une fois par compte, pour un module que vous déployez et payez vous-même (dans le cadre d'une solution, le tarif d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client). Chaque déploiement bénéficie de 5 mises à jour gratuites par mois calendaire (en UTC), puis de 2 crédits par mise à jour ; les mises à jour effectuées par RAD lui-même sont gratuites, de même que les suppressions (teardowns), les purges et les builds échoués. Les builds échoués sont gratuits jusqu'à 10 par jour (UTC) : au-delà, les déploiements et mises à jour en échec suivants sont facturés à la minute pour le temps de build si vous possédez des crédits achetés, et si vous n'en avez pas, vous pourrez relancer un build le jour suivant. Les échecs imputables à RAD ou à Google, ainsi que les suppressions échouées, ne sont jamais comptabilisés. Sans crédits achetés, vos builds se partagent 120 minutes de build gratuites par jour (UTC) ; une fois celles-ci épuisées, vous pouvez lancer un nouveau build le jour suivant, ou dès l'achat de crédits. Quel que soit votre solde, vous ne pouvez pas démarrer un nouveau déploiement ou une nouvelle mise à jour tant que 3 de vos builds sont en cours d'exécution (les applications propres à une solution ne se bloquent pas mutuellement). Les suppressions et les purges ne sont jamais soumises à ces limitations. Les sessions de lab et les projets clients constituent une exception : ils sont toujours facturés à la minute pour le temps de build. Le projet et les services partagés mis en place par RAD en arrière-plan d'une application sont inclus (pris isolément, Project_GCP coûte 10 crédits et Services_GCP 20, et le premier déploiement gratuit ne les couvre pas). Le service financier fixe ces montants et peut réactiver la facturation du temps de build à la minute ; la boîte de dialogue de confirmation indique toujours les conditions applicables. Cette boîte de dialogue détaille TOUTE la chaîne — le déploiement dans un projet géré par RAD crée également votre projet Google Cloud privé ainsi que les services partagés utilisés par vos applications — et, pour un projet géré par RAD, une estimation du coût de fonctionnement mensuel. Un partenaire qui déploie son propre module ne se voit pas facturer les frais de module. Si l'équipe financière de RAD a défini un taux de TVA pour votre compte, celui-ci s'ajoute à chaque frais de module, débit de crédits et frais d'utilisation de projet ; la boîte de dialogue de confirmation l'affiche sur sa propre ligne **VAT** (TVA), et il doit être réglé à l'aide de crédits achetés. Une solution composée de trois modules ou plus bénéficie d'une remise groupée sur ses frais de module : par défaut 15 % pour trois ou quatre, 20 % pour cinq ou six, 25 % pour sept ou plus.

Vous choisissez les e-mails que RAD vous envoie depuis votre page **Profile** (Profil). Désactiver les e-mails relatifs aux déploiements (**Deployments**) stoppe l'ensemble des e-mails de déploiement, y compris l'avertissement envoyé par RAD avant la suppression définitive d'un élément — par conséquent, tant qu'ils sont désactivés, ces suppressions sont mises en attente plutôt que d'être effectuées sans préavis. Consultez le [Guide de l'utilisateur](user-guide.md#email-notifications).

Dans la limite de l'allocation journalière mentionnée ci-dessus, un déploiement ou une mise à jour en **échec** ne vous coûte rien ; au-delà, les déploiements et mises à jour en échec supplémentaires sont facturés à la minute si vous possédez des crédits achetés. Une suppression échouée est toujours gratuite. (Le service financier peut choisir de facturer les frais de module lorsqu'un nouveau déploiement échoue ; la boîte de dialogue de confirmation l'indique le cas échéant.)

La page **Credits** (Crédits) contient :

- Un onglet **Credit Transactions** (Transactions en crédits) — votre historique complet des crédits offerts, des achats et des dépenses, filtrable par déploiement et par date, doté de la fonction **Export CSV**.
- Un onglet **Project Transactions** (Transactions sur les projets) — affiché dès que les crédits de projet sont activés (voir [Coûts et factures](#costs-and-invoices)).
- Un onglet **Subscriptions** (Abonnements) et un onglet **Buy Credits** (Acheter des crédits) — affichés uniquement lorsque la plateforme vend des crédits (voir ci-dessous).
- Un onglet **Linked Projects** (Projets liés) — permet à RAD de payer Google pour un projet Google Cloud que vous possédez déjà (voir [Coûts et factures](#costs-and-invoices)).
- Selon votre rôle, des onglets de revenus — **My Commission** (Mes commissions, pour les agents), **Module Revenue** (Revenus des modules, pour les partenaires, administrateurs et responsables financiers), **My Referral Revenue** (Revenus de parrainage, pour les administrateurs et responsables financiers) — s'y trouvent également. Il n'existe pas de page Revenus séparée.
- Un onglet **Calculate ROI** (Calculer le ROI), toujours placé en dernier — le simulateur décrit ci-dessous.

Pour acheter des crédits, choisissez une devise et un montant, sélectionnez un prestataire de paiement et finalisez la transaction sur la page sécurisée de ce dernier. Vos crédits sont ajoutés automatiquement dès la confirmation du paiement.

Certaines plateformes exigent des crédits *achetés* (et non de simples crédits offerts) pour certains déploiements — la boîte de dialogue de confirmation vous indiquera le cas échéant.

### AI features and their daily limit {#ai-features-and-their-daily-limit}

Les fonctionnalités d'IA de RAD — **Ask AI** (Interroger l'IA), le **Conversational Assistant** (Assistant conversationnel), **Build Solution with AI** (Créer une solution avec l'IA), **Suggest fixes** (Suggérer des corrections) et la réponse de l'IA sur le formulaire de support — ne coûtent jamais de crédits. Elles partagent une allocation unique par compte, définie par l'équipe financière de RAD : par défaut **100 requêtes par jour** si vous avez acheté des crédits (recharge ou paiement d'un abonnement) au cours des 90 derniers jours ou si vous disposez d'un rôle d'équipe, sinon **20**. Lorsque l'allocation la plus faible est épuisée, RAD le signale et indique que l'achat de crédits ou la souscription d'un abonnement permet de l'augmenter. Consultez le [Guide de l'utilisateur](user-guide.md#ai-requests-each-day).

### Facturation et abonnements {#billing-and-subscriptions}

Les paiements sont gérés via **Stripe** et **Flutterwave**. Vous choisissez le prestataire lors du paiement ; ceux qui sont disponibles dépendent de votre devise et des options activées par la plateforme. Les tarifs sont affichés dans la devise que vous avez sélectionnée.

Les abonnements sont des formules récurrentes facultatives (« paliers ») qui octroient un nombre fixe de crédits à chaque cycle de facturation. Vous pouvez vous abonner, annuler ou réactiver votre abonnement à tout moment, mais vous ne pouvez détenir qu'un seul abonnement à la fois — pour basculer vers un autre palier ou un autre prestataire de paiement, annulez d'abord l'abonnement en cours. Les abonnements octroient uniquement des crédits — ils n'attribuent pas le rôle de Partenaire, qui est assigné manuellement par un administrateur.

La possibilité d'effectuer quelque achat que ce soit est régie par un interrupteur global de la plateforme, **Enable Subscription** (Activer l'abonnement). Lorsqu'il est désactivé, aucun nouvel abonnement ni aucune recharge ponctuelle n'est possible sur l'un ou l'autre des prestataires : les onglets **Subscriptions** et **Buy Credits** ne sont pas affichés et la page de tarification publique ne liste aucune formule. Si vous possédez déjà un abonnement, un avis sur la page **Credit Transactions** vous permet toujours de l'annuler.

### ROI {#roi}

L'onglet **Calculate ROI** de la page **Credits** est un simulateur interactif. Il est prérempli avec vos activités récentes et vous permet d'ajuster des hypothèses (telles que le nombre de déploiements mensuels, le temps de déploiement manuel, le coût horaire d'un ingénieur et le pourcentage de gain de temps) pour estimer vos coûts de main-d'œuvre, le coût de la plateforme, vos économies nettes et votre retour sur investissement (ROI). Il s'agit uniquement d'un outil d'estimation — il n'effectue aucun déploiement et ne facture rien.

### Coûts et factures {#costs-and-invoices}

Vous pouvez consulter vos propres dépenses sur la page **Credits** de deux manières. **Credit Transactions** liste l'ensemble des crédits offerts, des achats et des débits imputés à votre compte. **Project Transactions** — affiché dès que les crédits de projet sont activés — ventile l'aspect projets de ces dépenses par projet Google Cloud, en indiquant les crédits débités et le coût cloud sous-jacent pour chacun, sur une plage de dates de votre choix. Cet onglet existe parce qu'un débit lié à un projet arrive dans le grand livre sous la forme d'une ligne combinée unique couvrant l'ensemble de vos projets en même temps.

**Linked Projects**, également situé sur la page Crédits, permet à RAD de payer Google pour un projet Google Cloud que vous possédez déjà et que vous gérez vous-même. Vous prouvez que vous êtes propriétaire du projet, vous accordez à l'identité de facturation de RAD deux rôles lui permettant de rattacher ou de détacher un compte de facturation (et rien d'autre — RAD n'accède à aucune de vos données), vous plafonnez les quotas de l'API Gemini et des GPU du projet, puis vous envoyez une demande. Une fois approuvée par l'équipe financière de RAD, RAD règle les sommes dues à Google et débute le prélèvement horaire sur vos crédits achetés en fonction de l'utilisation du projet, au tarif public de Google majoré de la marge de RAD et de votre taux de TVA. Vous devez maintenir un solde minimum de crédits achetés ; en deçà, RAD met le projet en pause en détachant la facturation (vos données sont conservées) et le relance dès que vous effectuez une recharge, en vous envoyant un e-mail avant la mise en pause. Vous pouvez arrêter à tout moment en cliquant sur **Stop**, ou en associant votre propre compte de facturation au projet. Consultez le [Guide de l'utilisateur](user-guide.md#linked-projects).

Le reporting à l'échelle de la plateforme reste réservé aux administrateurs et au service financier : les onglets **Module Costs** (Coûts des modules) et **Project Invoices** (Factures de projets) de la page Crédits, ainsi que l'intégralité de la page **Billing** (Facturation), sont limités à ces deux rôles. Si vous avez besoin d'une facture officielle, veuillez en faire la demande via le formulaire de support.

## Obtenir de l'aide {#getting-help}

L'onglet **Send Message** (Envoyer un message) de la page **Help** (Aide) est un formulaire de contact qui crée un ticket de support et envoie un e-mail à l'équipe de support. La création d'un ticket nécessite des crédits achetés (un abonnement ou une recharge) tant que les crédits sont en vente, sauf si vous occupez un rôle d'administration, et vous pouvez créer jusqu'à 5 tickets par période de 24 heures. L'onglet **My Tickets** (Mes tickets) juste à côté liste les tickets que vous avez ouverts, du plus récent au plus ancien, avec l'état de chacun (**New** (Nouveau), **In progress** (En cours), **Resolved** (Résolu) ou **Closed** (Fermé)) — l'envoi d'un ticket vous y redirige directement afin que vous puissiez voir celui que vous venez de créer. Selon votre rôle, vous pouvez voir d'autres onglets : **Setup Requests** (Demandes de configuration) (admin et finance) et **Support Tickets** (Tickets de support) (admin, support et finance). (Les administrateurs voient un formulaire de message sur l'onglet Send Message au lieu du formulaire de contact, et n'ont pas d'onglet My Tickets.)

Votre **lien de parrainage** se trouve sur votre **Profile** (Profil), dans la section **Refer and earn** (Parrainer et gagner) — ouvrez le menu du profil en haut à droite. Il s'affiche dès que le programme de parrainage est actif, y compris lorsque les parrainages sont illimités (il n'est jamais affiché pour les administrateurs), et la page **Credits** (Crédits) dispose d'un bouton **Referral link** (Lien de parrainage) qui vous y mène. Toute personne s'inscrivant via votre lien est rattachée à votre compte, et le bonus de parrainage est versé lors du premier succès de build de son côté (une création ou une mise à jour) ou lorsqu'elle achète des crédits, dans les 90 jours suivant son inscription.

Vous pouvez également accéder à l'aide via le lien **Contact Us** (Contactez-nous) dans le pied de page. Pour suggérer une amélioration plutôt que de signaler un problème, utilisez le lien **Feedback** (Avis) juste à côté.

---

## Guides par rôle {#role-guides}

Pour consulter l'ensemble des tâches de chaque rôle :

- [Admin](admin-guide.md)
- [Partner](partner-guide.md)
- [User](user-guide.md)
- [Agent](agent-guide.md)
- [Finance](finance-guide.md)
- [Support](support-guide.md)
- [Trainer](trainer-guide.md)
