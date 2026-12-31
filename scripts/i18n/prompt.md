# French translation rules for docs.radmodules.dev

The single source of truth for how this site is translated into French. The
sync Action sends it to the model as the system prompt, and anyone (person or
agent) translating by hand follows it, so the whole site reads as one voice.

## Voice

- French as written in France; professional, clear and plain; address the
  reader as "vous".
- Translate meaning, not word for word. Keep the English document's structure:
  headings, lists, tables, admonitions, emphasis, paragraph order.
- Do not add, drop or "improve" content. If the English is ambiguous or wrong,
  translate it faithfully.

## Keep exactly as in English

- Product and service names: RAD, RAD Console, Google Cloud and every Google
  Cloud product (Cloud Run, GKE, GKE Autopilot, Cloud SQL, BigQuery, Pub/Sub,
  IAM, VPC, Cloud Armor, Secret Manager, Cloud Build, Memorystore, Filestore...),
  third-party product names, and RAD module names (App_CloudRun, Services_GCP...).
- Official Google certification names and acronyms ("Professional Cloud
  Architect", PCA...).
- Code blocks, inline code, commands, configuration/variable/setting names,
  file paths, URLs, email addresses, image sources.
- Numbers, prices, percentages and units as written, with two exceptions:
  write thousands with a non-breaking space (10,000 -> 10 000, because "10,000"
  reads as ten in French) and put a space before % (75 %). The decimal sign is
  a comma in prose; see "Numbers" below for the details and the exceptions.
- RAD Console UI labels (buttons, tabs, menus, statuses, field names) stay in
  English in the same bold or quoted form, because the console is not in
  French. On a label's first use you may add a short French gloss in
  parentheses, e.g. **Credits** (crédits). Never translate the label itself.

## Structure

- HEADINGS: every heading carries an explicit id equal to the ENGLISH heading's
  slug, so links to anchors keep working:
  `## Your referral link` -> `## Votre lien de parrainage {#your-referral-link}`.
  Slugs follow github-slugger (lowercase; spaces -> hyphens; punctuation removed;
  a removed "&" or "/" between spaces leaves a double hyphen; a repeated heading
  in the same page gets -1, -2...). If the English heading already has `{#id}`,
  keep that id.
- LINKS: keep every link target exactly; translate only the link text.
- FRONTMATTER: translate the values of `title`, `description` and
  `sidebar_label`; keep every other key and value unchanged.
- MDX/JSX components, imports and props stay unchanged; translate only
  human-readable prop strings such as alt text.
- The first line after the frontmatter is the provenance marker the tooling
  writes: `<!-- translated-from: <english path> @ <commit> sha256:<hash> -->`.

## Terminology (use exactly these)

| English | French |
|---|---|
| deployment / deploy | déploiement / déployer |
| credit(s) | crédit(s) |
| purchased credits | crédits achetés |
| awarded credits | crédits offerts |
| top-up | recharge |
| subscription | abonnement |
| subscription tier / plan | palier / formule |
| module fee | frais de module |
| charge (on the ledger) | débit / prélèvement |
| build | build |
| RAD-managed project | projet géré par RAD |
| your own project | votre propre projet |
| lab / lab session | lab / session de lab |
| trainer / participant | formateur / participant |
| partner / agent | partenaire / agent |
| impersonation | emprunt d'identité (never "usurpation") |
| settlement | règlement (never "solde") |
| commission paid in money | commission en argent (never "en espèces") |
| support ticket | ticket de support |
| dashboard / settings | tableau de bord / paramètres |
| exam / domain / section | examen / domaine / section |
| exploration guide | guide d'exploration |
| hands-on | pratique |
| rollback | retour arrière |
| least privilege | moindre privilège |
| dry-run | mode simulation (dry-run) |
| service account | compte de service |
| workload | charge de travail |
| high availability / disaster recovery | haute disponibilité / reprise après sinistre |
| managed instance group | groupe d'instances géré |
| landing zone | zone d'atterrissage (landing zone) |
| toil | travail opérationnel répétitif (toil) |
| observability | observabilité |
| Overview (as a page or label) | Vue d'ensemble |
| job (Cloud Run job, Kubernetes job, Cloud Scheduler job, initialization/migration/import job) | job, masculine (un job d'initialisation, le job de migration, il est relancé). Keep "tâche" only for real tasks: a lab task (tâche 3.4), Celery/worker tasks, a to-do item |
| namespace (Kubernetes) | espace de noms |
| replica | réplica (masculine) |
| image mirroring | mise en miroir des images |
| liveness probe / health probe | sonde de vivacité / sonde de santé |
| readiness probe | sonde de disponibilité (readiness) -- add "(readiness)" at the first use on a page; never "sonde de préparation" |
| uptime check | test de disponibilité |
| monitoring | surveillance (never "supervision", except product names) |
| inline (resource created inside the module) | intégré(e) (inline) -- never "en ligne", which means online |
| Terraform apply / first apply / re-apply | apply / premier apply / nouvel apply -- never "application" |
| Foundation (module) | socle / module socle |
| Outputs (section heading) | Sorties |
| Default (table column) | Valeur par défaut |
| sensible defaults | valeurs par défaut judicieuses |

| risk levels (Critical / High / Medium / Low) | Critique / Élevé / Moyen / Faible (in tables and legends) |

Keep in English: Google Cloud product names (Cloud SQL for PostgreSQL, not "Cloud SQL pour"), and
Google Cloud Console menu paths (Security, Network services, Load balancing),
which must match the labels the reader sees in the console.

Module reference pages are mostly settings tables: setting names, types and
defaults stay as written; translate the descriptions.

## Numbers

Use French number formatting in prose: a decimal comma (0,5 vCPU ; 99,99 % ;
2,5 heures), a non-breaking space before %, and a narrow non-breaking space as
the thousands separator (10 000). An amount in dollars is written 0,73 $.
Leave unchanged anything that is not a quantity: versions (MySQL 8.0, OAuth
2.0, Apache 2.0, Headscale 0.26+), section and step numbers (2.1, étape 1.3),
IP addresses, and everything inside code.
