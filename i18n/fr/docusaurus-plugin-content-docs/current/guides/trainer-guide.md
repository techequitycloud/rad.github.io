---
title: "Guide du formateur"
description: "Guide du formateur sur la plateforme RAD – animation de sessions de lab : création d'une session, choix du payeur, intégration des participants, provisionnement et démarrage des environnements, et récupération des crédits non utilisés."
---

<!-- translated-from: docs/guides/trainer-guide.md @ 2ea88681 sha256:4103c253b075 -->

# Guide du formateur {#trainer-guide}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-training/guides/Trainer_Guide.png" alt="Guide du formateur" style={{maxWidth: "100%", borderRadius: "8px"}} />

Pour les formateurs qui animent un cours sur RAD et fournissent à chaque participant son propre environnement de lab sur Google Cloud. Nouveau sur RAD ? Commencez par [Utiliser RAD](using-rad.md).

## Ce que vous pouvez faire {#what-you-can-do}

- Lancer des **sessions de lab** depuis **Solutions → Managed Environments** (Environnements gérés), sous l'onglet **Lab sessions** (Sessions de lab). Une session est une cohorte nommée de participants qui partage une plage horaire, un quota de crédits par participant et une région.
- Choisir, session par session, **qui paie** la place d'un participant : vous ou chaque participant.
- Payer vous-même la place d'un participant s'il ne peut pas payer sur RAD — par exemple, s'il vous a payé en espèces ou si sa banque refuse le prestataire de paiement.
- Déployer le même module ou la même solution dans l'environnement de chaque participant en une seule action, lancer leurs chronos, ajouter du temps ou des crédits, et clôturer les environnements de manière anticipée.
- Récupérer l'intégralité des crédits non utilisés par vos participants une fois la session réglée. Ces crédits vous appartiennent.

Vous n'avez pas besoin d'une liste de présence distincte ni d'un formulaire de déploiement spécial. Tout se passe dans **Solutions → Managed Environments** (Environnements gérés). Si vous ouvrez un formulaire de déploiement classique, il vous y renvoie via le bouton **Open lab sessions** (Ouvrir les sessions de lab).

## Obtenir l'accès {#getting-access}

Connectez-vous comme n'importe quel utilisateur ; votre compte est créé en tant qu'utilisateur ordinaire. Un administrateur vous attribue ensuite le rôle de **Trainer** (Formateur) sur la page **Users** (Utilisateurs) — cela ne peut pas être demandé depuis l'interface de RAD, demandez-lui donc. Les sessions de lab doivent également être activées pour la plateforme. Une fois ces deux conditions remplies, un onglet **Managed Environments** (Environnements gérés) apparaît dans **Solutions**, en tant que dernier onglet. Il n'y a pas d'entrée de menu Labs distincte pour les formateurs. Si l'onglet n'apparaît pas, demandez à un administrateur.

Un formateur est également un utilisateur, vous conservez donc les sections **Solutions**, **Deployments** (Déploiements), **Credits** (Crédits) et **Help** (Aide), et vous atterrissez sur **Solutions** lors de votre connexion, comme n'importe quel utilisateur : sur **Build Solution with AI** (Créer une solution avec l'IA) si vous avez des crédits achetés, sinon sur **Solution Catalog → RAD modules** (Catalogue de solutions → Modules RAD). La section **Credits** (Crédits) est l'endroit où vous achetez les crédits achetés servant à financer une session.

Les administrateurs peuvent voir et gérer les sessions de tous les formateurs. Lorsqu'ils ajoutent des crédits ou des participants à votre session, les crédits proviennent toujours de **vos** crédits achetés, et l'identité de l'auteur de l'action vous est indiquée. Le service financier peut consulter toutes les sessions et peut en clôturer une pour stopper ses dépenses, mais ne peut pas la modifier.

## Créer une session {#creating-a-session}

Dans **Solutions → Managed Environments** (Environnements gérés), filtrez sur **Lab sessions** (Sessions de lab) et sélectionnez **New lab session** (Nouvelle session de lab). La boîte de dialogue demande les informations suivantes :

- **Session name** (Nom de la session) — jusqu'à 100 caractères.
- **Participant emails** (E-mails des participants) — coller une liste. La boîte de dialogue confirme le nombre d'adresses reconnues. Une adresse illisible empêche la création de toute la session, aucun frais n'est donc appliqué pour une liste partiellement comprise. Le nombre maximal de participants par session est défini par votre administrateur.
- **Credits per participant** (Crédits par participant) — le quota de chaque participant. Il ne peut pas être inférieur au minimum requis par un environnement de lab, ni supérieur au plafond défini par votre administrateur. Lorsque les participants achètent leur propre place, ce champ s'intitule **Price of a place (credits)** (Prix d'une place [crédits]), et dans le cadre d'une session partagée, **Credits held per participant** (Crédits bloqués par participant) (rien n'est déployé à partir de ceux-ci, la valeur 1 suffit donc).
- **Duration (minutes)** (Durée [minutes]) — la durée d'exécution de l'environnement de chaque participant une fois son chrono lancé, jusqu'à 24 heures.
- **Countdown starts** (Début du compte à rebours) — **By trainer** (Par le formateur, vous lancez les chronos) ou **When ready** (Dès que prêt, chaque chrono démarre dès que l'environnement est provisionné).
- **Region** (Région) — l'une des régions de RAD, fixe pour la session.
- **Overrun ceiling (%)** (Plafond de dépassement [%]) — le pourcentage de dépassement du quota autorisé pour un environnement avant son arrêt (par défaut 20 %). Vous pouvez modifier cette valeur tant que la session est ouverte.
- **Participants buy their own place** (Les participants achètent leur propre place) — qui paie. Cette option est **activée** à l'ouverture de la boîte de dialogue ; désactivez-la pour financer chaque place vous-même. Voir la section suivante.
- **Environment** (Environnement) — **Individual** (Individuel, par défaut : chaque participant obtient son propre environnement) ou **Shared** (Partagé : un unique environnement que vous déployez pour toute la classe ; les participants utilisent la même application et partagent ses données). Une session partagée nécessite un compte à rebours **By trainer** (Par le formateur) et demande les **credits for the shared environment** (crédits pour l'environnement partagé), que vous payez à la création, même lorsque les participants achètent leur propre place. Voir **Environnement de classe partagé** ci-dessous.

Vous choisissez le module ou la solution ultérieurement, directement dans la session, et non dans cette boîte de dialogue.

## Qui paie {#who-pays}

Vous décidez au moment de la création de la session. **Ce choix est définitif une fois la session créée.** Pour animer une session selon l'autre modalité, créez-en une nouvelle.

**Vous payez.** Le quota de toute la cohorte (participants × crédits par participant) est réservé à partir de vos crédits **achetés** lors de la création de la session. Les crédits offerts qui vous ont été attribués ne peuvent pas être utilisés. La boîte de dialogue indique ce que vous possédez, ce qui est prélevé et ce qu'il vous restera. L'ajout ultérieur de participants ou de crédits est également débité de vos crédits achetés.

**Les participants achètent leur propre place (option par défaut pour une nouvelle session).** Aucun crédit n'est réservé sur votre solde, à l'exception de l'environnement d'une session partagée. Chaque participant règle les crédits par participant à partir de ses propres crédits achetés (les crédits offerts ne comptent pas), et ce paiement constitue son quota. **Aucun environnement n'est provisionné tant que le paiement n'a pas été effectué.** Les participants ajoutés ultérieurement doivent également acheter leur propre place.

**TVA.** Si l'équipe financière de RAD a défini un taux de TVA pour la personne qui règle une place, cette place coûte le montant du quota majoré de la TVA, de sorte que le quota dure le temps prévu : votre taux pour une session que vous financez ou une place que vous payez, le taux propre du participant pour une place qu'il achète.

**Le prix minimal d'une place.** Dans une session où les participants paient pour des environnements individuels, le provisionnement (**Provision**) est refusé si une place coûte moins que ce dont un environnement a réellement besoin : ses builds (évalués de manière prudente, car les builds de lab s'exécutent souvent plus lentement que d'habitude), sa suppression, son coût de fonctionnement attendu sur Google Cloud pendant la durée du cours — et, dans une session **By trainer** (Par le formateur), pendant le délai d'attente avant que vous ne cliquiez sur Start — majoré d'une marge de 25 %. La boîte de dialogue indique le prix minimal fonctionnel et propose l'option **Raise the price to N credits** (Augmenter le prix à N crédits) : les nouveaux participants paient alors le nouveau prix, les personnes ayant déjà payé conservent leur place sans frais supplémentaires, et le prix peut être augmenté mais plus jamais abaissé. Les places déjà payées à l'ancien prix nécessitent l'action **Add N credits to each of these places** (Ajouter N crédits à chacune de ces places) prélevée sur vos crédits achetés, que la même boîte de dialogue propose. Vous pouvez également payer les places des participants qui n'en ont pas les moyens (voir ci-dessous). Pour définir le bon prix avant de créer la session, utilisez **Price my class** (Estimer le prix de ma classe) dans la boîte de dialogue de création : sélectionnez le module que vous prévoyez d'exécuter et l'outil affiche le prix minimal par place que RAD provisionnera pour cette durée de cours, avec le bouton **Use N credits** (Utiliser N crédits) pour l'appliquer. Les sessions partagées en sont exemptées, car les participants n'ont pas d'environnement personnel à configurer ; dans une session que vous financez, le plan affiche seulement un avertissement.

Les invitations et la bannière de paiement résument l'offre en une seule ligne, par exemple « 10 crédits (1 $) pour un environnement de 3 heures », de sorte que la limite de temps ne constitue jamais une surprise.

Quand le paiement d'un participant vous est-il acquis ? Uniquement lorsque **le chrono de ce participant démarre**, c'est-à-dire au moment où il accède à son lab. Jusqu'à cette date, son paiement est bloqué en attente. S'il n'obtient jamais l'accès — son environnement n'a jamais été provisionné, la création a échoué ou n'a jamais été démarrée —, son paiement lui est restitué lors du règlement de la session.

### Payer la place d'un participant vous-même {#paying-for-a-participants-place-yourself}

Certains participants ne peuvent pas payer sur RAD : leur banque refuse le prestataire de paiement, ou ils disposent d'espèces plutôt que d'une carte bancaire. Ils peuvent vous régler selon les modalités convenues entre vous, et vous achetez leur place pour leur compte.

1. Ouvrez la session et recherchez le participant dans la liste **Participants**. Une place n'ayant pas fait l'objet d'un paiement affiche l'option **Pay for place** (Payer la place) à côté de **Remove** (Retirer).
2. Sélectionnez **Pay for place** (Payer la place). La boîte de dialogue indique le prix (les crédits par participant de la session) et précise qu'il sera prélevé sur vos crédits.
3. Ajoutez éventuellement une note concernant le paiement, par exemple « Espèces, reçu 0412 » (jusqu'à 120 caractères). Elle est conservée avec la place et affichée au survol de son badge.
4. Sélectionnez **Pay N credits** (Payer N crédits) (le montant) pour confirmer.

Le prix est déduit de vos crédits **achetés** (les crédits offerts ne peuvent pas être utilisés) et versé dans la session exactement comme si le participant avait acheté la place. Dès lors, la place fonctionne comme n'importe quelle autre : leur environnement est provisionné, leur quota est consommé et les crédits non utilisés vous sont restitués lors du règlement. La ligne indique **Paid by trainer** (Payé par le formateur), et un e-mail est envoyé au participant pour l'informer que sa place est payée, afin qu'il n'essaie pas de régler à nouveau.

- **Si la place n'est jamais utilisée** — la session se termine avant le démarrage du chrono, ou vous retirez le participant avant le provisionnement de son environnement — les crédits vous reviennent **à vous**, et non au participant, lors du règlement de la session.
- **RAD ne perçoit, ne conserve ni ne vérifie le paiement qui vous a été versé.** Cela relève de votre relation avec le participant ; RAD enregistre uniquement votre note.
- Seul le formateur de la session peut effectuer cette action, car elle consomme vos crédits. Un administrateur consultant votre session ne verra pas ce bouton s'afficher.
- Cette option n'est pas proposée sur une session que vous financez déjà : chaque place y est de toute façon déjà réglée.

### Qu'advient-il des crédits non utilisés ? {#what-happens-to-unused-credits}

Quel que soit le mode de financement de la session, les crédits non consommés par les participants vous sont **restitués** lors du règlement de la session, sous forme de crédits de recharge, qui n'expirent pas. Dans une session où les participants paient, ce reliquat constitue votre marge.

Si les environnements fonctionnent au-delà de leur quota, le dépassement est facturé sur vos crédits achetés, dans la limite du plafond que vous avez fixé. Le coût de configuration d'une place payée qui **n'a jamais démarré** vous est entièrement facturé, hors de ce plafond, car le paiement du participant lui est restitué ; les déploiements qui ont **échoué** sont passés en pertes et profits. Si RAD a appliqué une **subvention de campagne** sur votre session (action réservée à un administrateur), elle couvre les dépassements jusqu'à concurrence du montant de la subvention par participant ayant démarré, avant tout prélèvement sur vos propres crédits ; le règlement l'affiche sur une ligne dédiée.

Les sessions de lab sont facturées au temps de provisionnement à la minute à partir du quota de la session ; la tarification avec builds inclus appliquée aux déploiements ordinaires ne s'applique pas aux labs.

### Lorsqu'une session est réglée {#when-a-session-settles}

Le règlement (settlement) attend que Google ait communiqué les coûts cloud de la session. Cela prend généralement jusqu'à un jour après l'arrêt du dernier environnement, en raison du délai de transmission des données de facturation de Google. Régler plus tôt vous restituerait des crédits que les environnements avaient en réalité déjà consommés.

Le panneau **Settlement** (Règlement) de la session récapitule les montants engagés, consommés et remboursés, ainsi que tout dépassement facturé. Vous recevez également un e-mail intitulé **"Lab session settled"** (Session de lab réglée), sauf si vous avez désactivé cette option dans vos préférences de notification. Chaque mouvement apparaît dans votre historique de crédits sous les libellés **Lab escrow** (Séquestre de lab) et **Lab refund** (Remboursement de lab).

## Participants {#participants}

**Chaque participant doit posséder son propre compte RAD**, enregistré avec l'adresse e-mail exacte que vous avez inscrite.

- **Les participants ne possédant pas de compte** reçoivent une e-mail d'invitation à s'inscrire. Le bouton **Resend** (Renvoyer) situé sur leur ligne permet de réitérer l'envoi, et **Resend to all not yet signed up** (Renvoyer à tous ceux qui ne se sont pas encore inscrits) au-dessus de la liste fait de même pour toutes les personnes en attente ; aucun envoi n'est effectué vers une même personne plus d'une fois toutes les 10 minutes. Tant qu'ils ne se sont pas inscrits, l'action **Provision** (Provisionner) les ignore.
- **Les participants disposant déjà d'un compte** reçoivent un e-mail les informant qu'ils ont été ajoutés.
- **Dans une session où les participants paient,** les deux e-mails indiquent le prix de la place, précisent qu'ils doivent l'acquérir avant tout provisionnement et expliquent la marche à suivre. Ils règlent depuis la bannière de lab située en haut de chaque page RAD, ou sélectionnent **Decline** (Refuser) à cet endroit s'ils ne souhaitent pas la place. Une place refusée est annulée et retirée de votre liste ; vous seul pouvez la proposer à nouveau. Si vous payez la place d'une personne vous-même, elle reçoit un e-mail distinct l'informant que sa place est réglée.

Pour ajouter des personnes à une session en cours, utilisez **Add participants** (Ajouter des participants). Dans une session que vous financez, la boîte de dialogue indique le montant qui sera prélevé sur vos crédits avant votre confirmation. Une adresse figurant déjà dans la session — même si vous l'avez retirée plus tôt — ne peut pas être ajoutée à nouveau.

Pour suspendre des personnes, cochez leurs lignes. L'action **End selected** (Clôturer la sélection) éteint leurs environnements. L'action **Remove** (Retirer) les supprime également de la session. Leur quota non utilisé vous est restitué lors du règlement.

Si vous supprimez une personne avant que son environnement ne soit provisionné, sa bannière l'informe qu'aucun élément n'a été créé. Si elle avait payé sa place, le message indique également que le paiement sera recrédité sur son compte lors du règlement de la session, puis confirme lorsque c'est fait. Si c'est **vous** qui avez payé sa place, les crédits vous reviennent à la place, sans notification contraire adressée au participant.

## Construire et exécuter des environnements {#building-and-running-environments}

1. **Choisissez l'élément à déployer** pour la session : **Module** ou **Solution** (depuis le catalogue RAD), ou **Custom** (Personnalisé) pour l'une de vos propres solutions personnalisées depuis **Solutions → Solution Catalog → My solutions** (Catalogue de solutions → Mes solutions). Recherchez ensuite dans la liste. Vos solutions personnalisées vous sont strictement personnelles, de sorte que vous seul (ou un administrateur) pouvez en sélectionner une ; vos participants obtiennent l'environnement, et non la solution. Renseignez la première page des paramètres du module ; la région provient toujours de la session. Votre choix est enregistré au fur et à mesure dans la session, de sorte qu'il reste sélectionné si vous quittez la page et y revenez ; il ne change que si vous sélectionnez autre chose ou le supprimez.
2. **Provisionnez.** RAD affiche un plan détaillant le coût par participant et le total avant tout démarrage. Les environnements se construisent par lots, une cohorte importante prend donc plus de temps à finaliser. Les participants ne s'étant pas encore inscrits sur RAD sont exclus et comptabilisés sous le bouton (« N en attente d'inscription ») ; lancez un nouveau provisionnement une fois qu'ils l'auront fait.
3. **Lancez les chronos.** Un environnement dont la construction est achevée affiche le statut **Ready** (Prêt) et attend votre action ; dès que tous les environnements d'une session **By trainer** (Par le formateur) sont construits, la liste des sessions indique que la session est **Ready to start** (Prête à démarrer). Utilisez **Start all** (Tout démarrer) ou **Start selected** (Démarrer la sélection). Avec l'option **When ready** (Dès que prêt), les chronos démarrent d'eux-mêmes. Chaque participant bénéficie de la durée complète à partir de son propre démarrage.
   Vous pouvez également **programmer le démarrage** : définissez une heure de début sur une session **By trainer** (Par le formateur) et la classe démarrera d'elle-même à cette heure-là, exactement comme si vous aviez cliqué sur Start, tout en continuant à lancer les environnements dont la construction se termine tardivement jusqu'à l'expiration de la durée de la classe. Si vous ne cliquez pas sur Start, RAD vous envoie un e-mail dès que les environnements de la classe sont prêts, puis un nouveau rappel avant l'échéance du délai d'attente, vous signalant que les participants n'ont aucun accès — et que les places payées seront remboursées — tant que vous ne l'aurez pas démarrée. La page de session affiche **N of M environments ready** (N environnements sur M prêts), ainsi que le nombre d'éléments encore en cours de construction ou en échec ; le bouton **Start** (Démarrer) reste désactivé, avec le motif associé, tant qu'au moins un environnement n'est pas prêt. Un environnement dont la construction échoue fait l'objet d'une nouvelle tentative automatique unique ; si cet nouvel essai échoue également, un e-mail vous est envoyé.
4. **Pendant son exécution,** utilisez **Extend time** (Prolonger le temps) pour ajouter du temps aux environnements en cours (le total ne peut excéder la durée maximale de la session), **Add credits** (Ajouter des crédits) pour recharger les quotas, ou **Add to running** (Ajouter aux environnements en cours) pour déployer des éléments supplémentaires dans des environnements déjà actifs sans modifier leurs chronos.

Un environnement provisionné mais jamais démarré ne peut pas attendre indéfiniment : à l'expiration de la fenêtre d'attente définie par votre administrateur (actuellement 48 heures), il est supprimé sans avoir été démarré. Tant que des environnements sont en attente, le bouton **Keep waiting longer** (Prolonger l'attente) leur octroie un délai supplémentaire, dans la limite de l'attente maximale autorisée par la plateforme.

### Lorsque le temps est écoulé {#when-time-runs-out}

Des e-mails d'avertissement sont envoyés aux participants avant l'expiration de leur temps, par défaut à 15 et 5 minutes de la fin. L'e-mail indique le temps réellement restant. Si vous prolongez leur temps après un avertissement, une nouvelle alerte leur est envoyée avant la nouvelle échéance.

À la fin, la facturation de l'environnement est interrompue, tout build encore en cours est annulé, l'accès du participant au projet est révoqué et le projet de lab est supprimé. Un environnement est également arrêté de manière anticipée s'il épuise ses crédits ou si ses dépenses dépassent le plafond de dépassement.

### Environnement de classe partagé {#shared-class-environment}

Dans une session **Shared** (Partagée), l'action **Provision** (Provisionner) construit un unique environnement pour toute la classe, dont vous êtes propriétaire et qui est financé par les crédits de l'environnement partagé. Les participants ne disposent d'aucun environnement ni d'aucun accès à la console Google Cloud personnels. Lorsque vous cliquez sur **Start** (Démarrer), chaque participant ayant payé se voit accorder l'accès, avec la même heure de fin ; leur bannière intègre un lien vers l'application de la classe. Un participant qui paie après votre démarrage obtient l'accès lorsque vous cliquez à nouveau sur **Start** (Démarrer). Vous recevez les e-mails propres à l'environnement (prêt, avertissements de temps, fin), et lors du démarrage, vous obtenez un accès éditeur au projet de classe. La configuration n'étant payée qu'une seule fois, un prix de place modeste (par exemple 1 $) fonctionne, et les montants réglés par les participants au-delà du coût de l'environnement constituent votre marge.

### Après le cours {#after-the-class}

Le lendemain de la fin d'une session, chaque participant ayant conservé sa place reçoit par e-mail un lien pour configurer le même module ou la même solution dans son propre compte, avec la mention que son premier déploiement sur RAD est gratuit (une fois par compte) et qu'ensuite, ses crédits offerts pourront régler les frais de module. Le service financier peut désactiver l'envoi de cet e-mail.

Chaque participant reçoit un e-mail unique indiquant que son lab est terminé et en expliquant la raison : son temps était écoulé, ses crédits étaient épuisés ou il a été clôturé de manière anticipée. La mention indiquant que **c'est vous** qui l'avez clôturé n'apparaît que si vous en êtes à l'origine ; lorsqu'un administrateur ou le service financier y a procédé, le message indique simplement que le lab a été clôturé de manière anticipée.

Utilisez **End now** (Clôturer maintenant) pour mettre fin à toute la session à tout moment. Cette action stoppe immédiatement les dépenses de la session mais n'effectue aucun mouvement d'argent par elle-même : RAD vérifie toutes les 10 minutes les sessions prêtes à être réglées, et règle la vôtre une fois que Google a communiqué ses coûts cloud (voir [Lorsqu'une session est réglée](#when-a-session-settles)). Si aucun environnement n'a jamais été provisionné, il n'y a rien à attendre et le remboursement intervient lors de la vérification suivante. Une session pour laquelle aucun provisionnement n'est effectué est clôturée automatiquement après 14 jours.

Une fois la session réglée, la section **How your class went** (Déroulement de votre classe) en dresse le bilan — nombre de participants ayant démarré et d'environnements devenus prêts — à côté des chiffres du règlement, accompagnée du bouton **Run this class again** (Relancer cette classe), qui ouvre une nouvelle session préremplie à partir de celle-ci (tout comme le fait **Duplicate session** [Dupliquer la session]).

### Exportation et réutilisation d'une session {#exporting-and-reusing-a-session}

Au-dessus de la liste **Participants** d'une session :

- **Export CSV** (Exporter au format CSV) télécharge le tableau des participants : statut de chaque participant, heures de début et de fin, modules et ID de déploiement, ainsi que les crédits alloués, consommés et restants.
- **Duplicate session** (Dupliquer la session) ouvre l'écran **New lab session** (Nouvelle session de lab) prérempli avec les paramètres de la session active : ses configurations, le payeur, ses participants (à l'exception de ceux que vous avez retirés) ainsi que le module ou la solution choisi et ses paramètres. Les valeurs secrètes ne sont pas copiées, veillez à les saisir à nouveau. Sa création constitue une nouvelle session ordinaire, financée de la manière habituelle.

## Ce que voient vos participants {#what-your-participants-see}

Les participants voient une bannière de lab s'afficher en haut de chaque page RAD. Elle indique :

- le moment où leur environnement est en cours de provisionnement ;
- le moment où il est prêt et en attente du lancement de leur chrono par vos soins ;
- une fois en cours d'exécution, le temps et les crédits restants, ainsi qu'un lien vers leur projet dans la console Google Cloud.

Dès le lancement de leur chrono, ils obtiennent l'accès à leur projet dans la console. Ils peuvent consulter les éléments déployés et leurs journaux (logs), lire les fichiers de leurs buckets de stockage et se connecter à leur base de données Cloud SQL. Sur Cloud Run, ils peuvent supprimer une ancienne révision et exécuter des jobs existants ; sur GKE, ils peuvent redémarrer des pods, effectuer un retour arrière (rollback) de déploiement et rediriger des ports. Ils ne peuvent pas lire Secret Manager ni les secrets Kubernetes, modifier la configuration ou les images, mettre à l'échelle (scale) ni créer de ressources, et l'ensemble est supprimé à la fin du lab.

**N'insérez pas d'informations d'identification dans les paramètres ordinaires.** Les participants peuvent consulter les variables d'environnement en clair d'un service Cloud Run ainsi que les fichiers de ses buckets. Une valeur qu'un module désigne comme secrète, telle qu'un champ de clé d'API, est stockée dans Secret Manager et demeure masquée pour eux.

Les participants ne peuvent rien déployer par eux-mêmes dans un lab. Chaque déploiement de lab vous appartient.

## Ce qu'un formateur ne peut pas faire {#what-a-trainer-cant-do}

- **Modifier le payeur** après la création d'une session. Créez plutôt une nouvelle session.
- **Lire les secrets** des déploiements de lab : leurs variables de configuration restent du ressort des administrateurs, et les mots de passe générés appartiennent au participant et aux administrateurs. Vous pouvez consulter les sorties (outputs) d'un déploiement de lab, après suppression des valeurs sensibles.
- **Utiliser les paramètres avancés** lors de la mise à jour d'un déploiement de lab. Seuls les administrateurs le peuvent.
- **Consulter les déploiements personnels d'un participant.** Vos droits d'accès couvrent les environnements de lab de vos sessions, et non les déploiements qu'un participant effectue pour son propre compte.
- **Forcer une suppression.** Seuls les administrateurs le peuvent.
- **Déployer pour le compte d'autrui depuis le formulaire de déploiement classique.** Seuls les administrateurs peuvent y effectuer des déploiements pour le compte d'une autre personne ; vous provisionnez les environnements des participants à partir d'une session de lab.
- **Purger l'environnement d'un participant avant sa destruction.** La suppression détruit les ressources ; la purge préalable du seul enregistrement est réservée à un administrateur. Une fois un lab terminé, vous pouvez toujours purger l'enregistrement d'un environnement ayant déjà été supprimé.
- **Modifier la région d'une session, ni modifier une session une fois qu'elle est terminée.**

## Obtenir de l'aide {#getting-help}

- Pour les bases de la plateforme — connexion, navigation, crédits et fonctionnement des déploiements —, consultez la section [Utiliser RAD](using-rad.md).
- Pour le rôle de formateur (Trainer), l'accès aux sessions de lab, le plafond de participants ou les crédits d'un participant, utilisez l'onglet **Send Message** (Envoyer un message) de la page **Help** (Aide) et suivez votre ticket dans **My Tickets** (Mes tickets). Le rôle de formateur est un rôle d'équipe (staff), vous pouvez donc ouvrir un ticket sans disposer de crédits achetés.
- Un déploiement de lab provisionné dont le statut est bloqué dans **Queued** (En file d'attente), **Pending** (En attente), **Working** (En cours) ou **Deleting** (En cours de suppression) depuis 30 minutes sans modification propose l'option **Check status** (Vérifier le statut) aux formateurs, tout comme à son propriétaire : RAD interroge Cloud Build pour savoir si un traitement est toujours en cours et corrige le statut le cas échéant, afin que l'environnement puisse être supprimé. Cette option n'est pas proposée aux participants sur un environnement de lab. Le personnel du support, les administrateurs et l'équipe financière gèrent cette file d'attente.
