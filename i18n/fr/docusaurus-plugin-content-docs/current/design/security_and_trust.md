---
title: "Sécurité et confiance"
description: "L'accès dont RAD a besoin dans votre projet Google Cloud, ce qu'il en fait, ce qu'il conserve, le traitement de vos secrets, et comment vous gardez le contrôle et retirez l'accès."
---

<!-- translated-from: docs/design/security_and_trust.md @ a6580601 sha256:a2accaf9db54 -->

# Sécurité et confiance {#security--trust}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/guides/Security_and_Trust.png" alt="Security & Trust" style={{maxWidth: "100%", borderRadius: "8px"}} />

## Vue d'ensemble {#overview}

Pour déployer dans votre projet Google Cloud, RAD doit pouvoir y accéder. Cette page
explique ce que vous accordez, ce que RAD en fait, ce qu'il conserve et comment vous
retirez cet accès, afin que vous puissiez décider si RAD convient à votre projet.

En bref :

- **Le projet vous appartient.** Les applications et leurs données se trouvent dans votre
  projet, sous votre organisation et votre compte de facturation.
- **Vous accordez l'accès et vous pouvez le retirer.** RAD ne demande jamais le rôle
  Owner (propriétaire) ni de clé de compte de service.
- **L'accès est étendu.** RAD crée des environnements complets : considérez son accès
  comme un accès d'administration et donnez-lui un projet dédié.
- **Vous pouvez vérifier ce qu'il a fait.** Chaque build a un journal dans RAD, et Google
  Cloud enregistre les modifications d'administration dans les journaux d'audit de votre
  propre projet.

---

## 1. Choisir où RAD déploie {#1-choose-where-rad-deploys}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| À qui appartient le projet | À vous | À RAD, qui l'exploite pour vous |
| Qui paie Google | Vous, directement, sauf si vous demandez à RAD de le faire | RAD, sur vos crédits achetés |
| Qui fixe les règles de l'organisation | Vous | RAD |
| Convient pour | La production, les données réglementées, vos propres contrôles | Essayer RAD, ou si vous n'avez pas de compte Google Cloud |

La suite de cette page concerne surtout **votre propre projet**.

---

## 2. Ce que vous accordez {#2-what-you-grant}

Vous connectez un projet en exécutant un seul script dans Cloud Shell, avec votre propre
compte. Vous pouvez le lire avant. Il montre ce qu'il ferait et ne change rien tant que
vous n'avez pas saisi `yes`.

Le script prouve que vous contrôlez le projet : il ajoute un libellé contenant un code
valable une heure. Il donne ensuite à RAD deux types d'accès :

| Accès | Rôles | Utilité |
|---|---|---|
| Lecture seule | Browser (`roles/browser`) | Vérifier que le projet existe et que l'accès est en place |
| Déploiement | Editor, Project IAM Admin, Service Account Admin, Service Networking Admin, Pub/Sub Admin, Cloud Run Admin, Secret Manager Admin | Créer, mettre à jour et supprimer ce que vous déployez |

**Ce que permet l'accès de déploiement.** Le compte de service de déploiement de RAD peut
créer, modifier et supprimer des ressources, gérer les autorisations et lire les secrets
de ce projet. Il en a besoin parce qu'un déploiement comprend des réseaux, des bases de
données, des comptes de service, des autorisations et des secrets, et pas seulement une
application. L'accès porte sur le projet que vous connectez, pas sur votre organisation
ni sur vos autres projets.

:::tip Donnez à RAD son propre projet
Utilisez un nouveau projet qui ne contient que ce que RAD déploie, et gardez ailleurs les
systèmes que RAD ne gère pas. Dans Google Cloud, le projet est la limite naturelle pour
les accès, la facturation et le nettoyage. Séparez les projets de test et de production.
:::

---

## 3. Ce que RAD fait de cet accès {#3-what-rad-does-with-the-access}

- **Il agit à votre demande.** Vous choisissez ce qu'il faut déployer, mettre à jour ou
  supprimer, et vous voyez ce qui sera créé et son coût en crédits avant de confirmer.
- **Il travaille à partir de code.** Chaque déploiement est créé avec des modules Terraform
  maintenus par Tech Equity. Le code d'un dépôt que RAD n'a pas approuvé n'est pas exécuté.
- **Il contrôle les modules avant leur utilisation.** Des contrôles automatiques
  recherchent les erreurs, les mots de passe écrits dans le code et les paramètres qui
  devraient être marqués comme secrets.
- **Il montre son travail.** La page du déploiement présente chaque build, ses étapes et
  son journal, avec les secrets masqués.
- **Il protège contre les erreurs.** Une mise à jour qui pourrait remplacer ou supprimer
  des ressources vous demande de confirmer, et la suppression d'un projet entier exige une
  confirmation distincte.

**Ce qui se passe quand vous déployez**

1. Vous remplissez le formulaire. RAD vérifie vos valeurs et affiche le coût.
2. Vous confirmez. RAD vérifie que vous pouvez déployer dans ce projet.
3. Un build compare le module à ce qui existe déjà et détermine les modifications.
4. Le build effectue ces modifications dans votre projet, et vous pouvez suivre le journal.
5. RAD enregistre le résultat et vous donne l'adresse de l'application.

Une mise à jour suit les mêmes étapes. Une suppression retire ce que le déploiement a créé.

RAD vérifie aussi de temps en temps qu'un projet connecté existe toujours et que son accès
est toujours en place, afin de vous prévenir avant qu'un déploiement n'échoue.

---

## 4. Vos secrets {#4-your-secrets}

- **Les secrets que vous saisissez**, comme une clé d'API, sont conservés dans Google Secret
  Manager. La fiche du déploiement dans RAD contient une référence, pas la valeur, et le
  formulaire n'affiche plus jamais cette valeur.
- **Les mots de passe créés par un module**, comme celui d'une base de données, sont
  conservés dans Secret Manager, dans votre projet. Le propriétaire du déploiement peut en
  afficher un sur sa page, et chaque affichage est enregistré.
- **L'assistant de configuration** ne voit et ne définit jamais un secret. Il vous indique
  quel champ remplir.
- **Quand vous supprimez un déploiement**, RAD supprime les secrets qu'il avait conservés
  pour lui.

Ne collez jamais un secret dans une conversation, une demande de support ou un champ de
texte ordinaire.

---

## 5. Ce que RAD conserve, et qui peut le voir {#5-what-rad-keeps-and-who-can-see-it}

| Élément | Pourquoi RAD le conserve |
|---|---|
| Les informations de votre compte | Pour vous connecter et vous contacter |
| Les paramètres et l'historique des déploiements | Pour mettre à jour, réparer et supprimer ce que vous avez déployé |
| L'état Terraform | Pour savoir quelles ressources appartiennent à un déploiement |
| Les journaux de build | Pour que vous puissiez suivre un build et corriger un échec |
| L'historique des crédits et des paiements | Pour la facturation et les audits |

Les données de votre application, comme sa base de données et les fichiers envoyés, restent
dans votre projet. RAD ne les copie pas dans ses propres systèmes.

L'état Terraform peut contenir des valeurs sensibles ; RAD le traite donc comme une donnée
sensible : il n'est jamais public, et Google Cloud le chiffre au repos.

Si vous supprimez votre compte RAD, RAD conserve vos fiches de déploiement, afin de facturer
correctement l'utilisation tardive, et votre historique de crédits, pour les audits.

**Qui peut voir vos déploiements dans RAD**

- **Vous**, et toute personne que vous désignez comme copropriétaire.
- **Les agents de support**, uniquement tant qu'ils traitent votre demande de support en
  cours. Ils ne peuvent pas lire votre fichier de paramètres, vos sorties ni vos mots de
  passe, et ne peuvent ni modifier ni supprimer un déploiement.
- **Le personnel de RAD** qui exploite la plateforme, lorsque son travail l'exige.
- Si vous participez à un lab, ou si un partenaire gère un projet pour vous, **ce formateur
  ou ce partenaire** peut voir et gérer ces déploiements, mais pas vos valeurs secrètes.

**Les paiements** s'effectuent sur la page du prestataire de paiement (Stripe ou
Flutterwave) : vous ne saisissez jamais les données de votre carte dans RAD.

**Les fonctions d'IA** qui lisent un journal de build l'envoient au modèle avec les secrets
masqués.

---

## 6. La sécurité de ce que vous déployez {#6-security-of-what-you-deploy}

Les applications partagent un même socle testé. Ces mesures s'appliquent par défaut :

- les applications utilisent des comptes de service de votre projet, sans fichier de clé
  téléchargé ;
- les mots de passe sont générés pour chaque déploiement et conservés dans Secret Manager ;
- les bases de données gérées n'ont pas d'adresse IP publique et sont accessibles par un
  réseau privé ;
- les bases de données PostgreSQL gérées ont des sauvegardes automatiques et peuvent être
  restaurées à un instant donné ;
- Google Cloud chiffre les données stockées.

**La plupart des applications sont accessibles depuis Internet par défaut**, afin que vous
puissiez les ouvrir immédiatement. Chacune a sa propre connexion, lorsque l'application en
propose une. Si seule votre équipe doit y accéder, limitez l'accès avec les options
ci-dessous.

Vous pouvez en activer d'autres, selon l'application et vos besoins :

| Option | Ce qu'elle apporte |
|---|---|
| `ingress_settings` (Cloud Run) | Limite ou non l'accès direct à l'application depuis Internet |
| `enable_iap` | Seules les personnes que vous désignez peuvent ouvrir l'application, avec leur compte Google |
| `enable_cloud_armor` | Un pare-feu applicatif web et des limites de débit |
| `enable_binary_authorization` | Seules les images de conteneur signées peuvent s'exécuter |
| `enable_cmek` | Des clés de chiffrement que vous contrôlez |
| `enable_audit_logging` | Des journaux d'audit plus détaillés |
| `enable_vpc_sc` | Un périmètre de service contre la sortie de données du projet (votre propre projet uniquement) |

Les options `enable_` sont désactivées par défaut, car elles ajoutent un coût ou demandent des
décisions de votre part. Examinez-les avant de mettre de vraies données dans une
application. Consultez [L'excellence d'ingénierie](engineering_excellence.md) et
[Capacités de la plateforme](platform_capabilities.md).

---

## 7. Comment RAD protège sa propre plateforme {#7-how-rad-protects-its-own-platform}

- **Connexion.** Vous vous connectez avec Google, ou avec une adresse e-mail et un mot de
  passe. Les nouveaux comptes doivent vérifier leur adresse e-mail avant de pouvoir déployer. Avec la
  connexion Google, la validation en deux étapes de votre compte Google protège aussi votre
  compte RAD.
- **Contrôles d'accès.** Les serveurs de RAD vérifient à chaque requête qui vous êtes et ce
  que vous pouvez voir ou modifier. Masquer un bouton n'est jamais la seule protection.
- **Rôles du personnel limités.** Finance, support, formateurs et partenaires ont chacun leur
  rôle, qui n'ouvre que ce que ce travail exige.
- **Connexions chiffrées.** La console est servie uniquement en HTTPS.
- **Paiements.** RAD n'ajoute des crédits qu'après avoir vérifié que le message de paiement
  vient bien du prestataire, et le montant est fixé par RAD, pas par le navigateur.
- **Enregistrements.** Les actions sensibles, comme changer un rôle, ajuster des crédits ou
  afficher un mot de passe, sont inscrites dans un registre d'audit.
- **Modifications.** L'infrastructure de RAD est définie dans du code, et une modification qui
  en supprimerait une partie s'arrête jusqu'à ce qu'une personne l'approuve.

---

## 8. Vérifier ce que RAD a fait {#8-check-what-rad-did}

Google Cloud enregistre les modifications d'administration dans chaque projet, et RAD ne peut
pas désactiver cet enregistrement. Pour lister ce que le compte de service de déploiement de
RAD a modifié au cours de la dernière semaine, exécutez cette commande avec l'adresse
indiquée dans le script de configuration :

```bash
gcloud logging read \
  'logName:"cloudaudit.googleapis.com%2Factivity" AND protoPayload.authenticationInfo.principalEmail="RAD_SERVICE_ACCOUNT"' \
  --project=YOUR_PROJECT_ID --freshness=7d --limit=50 \
  --format='table(timestamp, protoPayload.methodName, protoPayload.resourceName)'
```

Pour voir l'accès qu'il détient, ouvrez **IAM & Admin → IAM** dans la console Google Cloud.

---

## 9. Retirer l'accès de RAD {#9-remove-rads-access}

Vous pouvez arrêter à tout moment et garder ce que vous avez déployé :

1. Supprimez d'abord depuis RAD ce que vous ne voulez plus. Sans accès, RAD ne peut ni le
   mettre à jour ni le supprimer.
2. Dans RAD, ouvrez **Credits → Linked Projects** (crédits, projets liés), ouvrez le projet
   et choisissez **Remove from my verified projects**.
3. Exécutez la commande que RAD affiche alors, dans Cloud Shell, en tant que propriétaire
   (Owner) du projet. **C'est cette étape qui retire l'accès** ; la précédente fait
   seulement oublier le projet à RAD.

Vos applications continuent de fonctionner dans votre projet, et c'est vous qui en prenez
soin à partir de ce moment. Pour déployer ou mettre à jour de nouveau avec RAD, connectez de
nouveau le projet.

---

## 10. Qui est responsable de quoi {#10-who-is-responsible-for-what}

| Domaine | Vous | RAD | Google Cloud |
|---|---|---|---|
| Centres de données, matériel et services gérés | | | Oui |
| La plateforme RAD et ses modules | | Oui | |
| L'accès à votre projet, et qui le détient | Oui | N'utilise que ce que vous accordez | |
| Le choix des options de sécurité et des utilisateurs des applications | Oui | Fournit les options | |
| L'application des mises à jour à vos applications | Oui, vous les lancez | Les fournit | |
| Les sauvegardes, et la vérification qu'elles se restaurent | Oui | Fournit des options de sauvegarde | |
| Le respect de vos obligations légales et réglementaires | Oui | | |

RAD vous aide à mettre en place de bons contrôles. À lui seul, il ne rend pas une application
conforme, et cette page n'est ni une certification ni un rapport d'audit.

---

## 11. Questions fréquentes {#11-common-questions}

**RAD peut-il lire les données de mon application ?** Son accès de déploiement est assez étendu
pour pouvoir atteindre les données de ce projet. RAD utilise cet accès pour déployer, mettre à
jour, réparer et supprimer ce que vous demandez, et ne copie pas les données de votre
application. C'est pourquoi nous recommandons un projet qui ne contient que ce que RAD déploie,
et pourquoi la section 8 montre comment vérifier.

**Que deviennent mes applications si RAD est indisponible ?** Elles continuent de fonctionner.
Elles sont dans votre projet et ne dépendent pas de RAD pour servir vos utilisateurs. Vous ne
pouvez pas lancer de nouveau déploiement ni de mise à jour depuis RAD avant son retour.

**Puis-je modifier des éléments en dehors de RAD ?** Oui, c'est votre projet. Une mise à jour
ultérieure depuis RAD peut annuler une modification faite à la main : changez donc le paramètre
dans RAD lorsqu'il existe.

**Puis-je utiliser les règles de mon organisation ?** Oui, elles s'appliquent toujours dans votre
propre projet. Une règle stricte peut arrêter un déploiement ; le journal du build indique alors
ce qui a été refusé.

**Puis-je retirer l'accès entre deux déploiements ?** Oui. Exécutez la commande de retrait, puis
de nouveau le script de configuration la prochaine fois que vous aurez besoin de RAD.

**Puis-je obtenir plus de détails pour un examen de sécurité ?** Cette page ne décrit pas
l'organisation interne de RAD. Écrivez-nous avec **Contact Us**, en précisant ce que votre examen
demande.

---

## 12. Avant de connecter un projet {#12-before-you-connect-a-project}

- [ ] Créez un nouveau projet qui ne contiendra que ce que RAD déploiera.
- [ ] Définissez une alerte de budget sur son compte de facturation.
- [ ] Lisez le script de configuration et son aperçu avant de saisir `yes`.
- [ ] Commencez par une petite application, sans données réelles.
- [ ] Consultez le journal du build et le journal d'audit de votre projet.
- [ ] Choisissez les options de sécurité et les sauvegardes nécessaires avant la mise en
      production.

**Une question, ou un problème à signaler ?** Utilisez **Contact Us** (nous contacter) en bas
de [radmodules.dev](https://radmodules.dev). Si vous pensez avoir trouvé un problème de
sécurité, indiquez-le dans l'objet, sans mot de passe ni clé. Les étapes de connexion d'un
projet se trouvent dans le
[Guide de l'utilisateur](../guides/user-guide.md#bringing-your-own-google-cloud-project).
