---
title: "Finance Guide"
description: "RAD Platform finance guide — pricing and credit settings, credit grants and event codes, revenue and payouts, Google Cloud cost reconciliation, and lab-session oversight."
---

# Finance Guide

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/guides/Finance_Guide.png" alt="Finance Guide" style={{maxWidth: "100%", borderRadius: "8px"}} />

This guide is for people with the **Finance** role, who manage RAD's billing setup, run revenue and payout reports, and reconcile cloud costs. New to RAD? Start with [Using RAD](using-rad.md).

Finance is granted by an administrator on top of an ordinary account, so you keep everything a signed-up user has. When you sign in as Finance you land on the **Billing** page. Your navigation bar shows **Billing**, **Labs** and **Audit Log** first, then the everyday items your account also holds — **Credits**, **Deployments** and **Solutions** for an ordinary user account — and **Pricing** and **Help** last. (**Labs** appears only while lab sessions are switched on, and **Setup Requests** and **Support Tickets** are tabs inside the Help page.)

## What you can do

- Create and edit subscription plans and their per-provider prices (**Subscription Tiers**).
- Configure the credit economy — credits-per-unit, fees, discounts and revenue shares (**Credit Settings**).
- Adjust any other user's credit balance (**Credit Management**).
- Issue **Event Codes** that give event attendees free credits.
- Approve or reject customers' requests for RAD to pay for their own Google Cloud projects (**Linked Projects**), set each customer's VAT rate, tax details and billing sub-account (**Customer Billing**), and report the VAT collected (**VAT Report**).
- Credit payments the provider took but RAD never credited (**Missing Payments**).
- Report on **Module Revenue**, and review and pay agent commission (**Agent Revenue**).
- Review every customer's RAD-managed project costs (**Project Transactions**) and org-wide GCP costs (**Project Invoices**).
- See per-payee payout totals (**Payout Summary**).
- Oversee every trainer's lab sessions, and end one to stop its spending (**Labs**).
- See every client project on the platform — who runs it, for which client, its status and wallet — read-only, under **Solutions → Managed Environments → Client projects → All client projects** (while client projects are switched on).
- View all users and the full lists of agents and partners; make limited user edits.
- Work the managed-setup and support-ticket queues (tabs on the Help page).
- Review the money-related entries of the **Audit Log**.

## The Billing page

Open **Billing** from the navigation bar. It has thirteen tabs, in this order: **Subscription Tiers**, **Credit Settings**, **Credit Management**, **Event Codes**, **Linked Projects**, **Customer Billing**, **VAT Report**, **Missing Payments**, **Module Revenue**, **Agent Revenue**, **Project Transactions**, **Project Invoices** and **Payout Summary**. Each is described below.

Which tabs appear depends on two platform switches. **Event Codes**, **Linked Projects**, **Customer Billing**, **VAT Report** and **Missing Payments** are always shown; every other tab needs **Enable Subscription** switched on, and **Project Transactions** and **Project Invoices** also need **Enable Project Credits**. The page always opens on the first tab you can use — with Subscriptions off, that is **Event Codes**. **Linked Projects**, **Customer Billing**, **VAT Report** and **Missing Payments** are Finance's alone: administrators do not see them.

### Subscription Tiers

Manage the recurring credit plans (tiers) that users can subscribe to. Each plan grants a set number of credits per billing cycle.

1. Go to **Billing** > **Subscription Tiers**.
2. Click to **create** a new tier, or select an existing one to **edit**.
3. Set the plan's name, its price, and the credits it grants. The form shows what that price would buy at the current credits-per-unit rate, so you can see whether the tier is better value than a straight top-up. Then, on each provider tab, paste the identifier of the matching price you have **already created in that provider's own dashboard** — **Price ID** for Stripe, **Plan ID** for Flutterwave. The price and credits are shared by both providers; only the identifier differs.
4. Save the tier. Update or remove tiers as your offerings change.

Above the tier table is a **Payment Providers** panel. Use it to switch **Stripe** and **Flutterwave** on or off — a provider's tab in the tier table stays disabled while that provider is off, and neither can be enabled until Credits and Subscriptions are both on. **Flutterwave Subscriptions** (usable only while Flutterwave is on) decides whether new subscriptions can be started with Flutterwave; with it off, Flutterwave takes credit top-ups only and existing Flutterwave subscribers are unaffected. The same panel holds **Reset Subscription Credits**: leave it off and unused subscription credits carry over to the next billing cycle; switch it on and the allowance is replaced at each renewal instead of added to. Top-up credits are never affected either way.

Subscriptions only grant credits — they do not grant the Partner role.

### Credit Settings

Configure the global parameters of the credit economy.

1. Go to **Billing** > **Credit Settings**.
2. Set the **credits-per-unit** value (how credits map to currency).
3. Set the **revenue shares** — the percentage of revenue allocated to referring **agents** (Agent Revenue Share) and to module **partners** (Partner Revenue Share). **Agent referral discount** and **Agent referral discount length** set what a customer gets for signing up through an agent's link: a percentage off module fees (0 to 50; 0, the default, means no offer) for 1 to 24 months from sign-up. Each customer keeps the offer they signed up with, so a change applies to new referrals only. It never applies to labs, client projects or the project surcharge, and commission is worked out on the discounted fee. If you also hold the Agent role you cannot change it.
4. Set the rest of the economy from the same tab. Each setting is its own small form with its own Save button, so you can change one without touching the others: the free-credit grants (Signup, Monthly, Referral and the referral limit; a referral bonus is paid, and counted against the monthly limit, when the referred user first has a successful deployment or update of an application module, or buys credits, within 90 days of signing up, and agents are exempt from the limit), the **Minimum Top-up** (the smallest one-off purchase in US dollars: $10 by default, between $1 and $1,000), the low-credit trigger and **Low Credit Alerts per Top-up** (how many low-credit emails a user gets each time their balance falls below the trigger, at most one a day: 1 by default, between 0 and 30, where 0 means no limit; no more are sent until the user tops up to the trigger or above and falls below it again, as seen by the daily check at 00:20 UTC), credits-per-hour (used only for lab sessions, client projects, failed builds past the daily allowance below, and when per-minute build charging is ticked), the **starter pack** size (150 credits by default, so $15 at 10 credits a dollar: the first purchase offered to users, sized to clear the 100-credit sandbox floor with running headroom; it is offered only where buying it clears the floor of the tier the user is deploying into, and otherwise the user is shown their real shortfall), the **Monthly Credits Only for Active Users** switch and its **Monthly Credits Activity Window** (on, 30 days: the monthly grant goes only to users with a successful build (a deployment, an update or a deletion) or a purchase in that window), the **Monthly Credits Lapse Warning** (on by default: in the last 5 days of the month, users who would miss the monthly credits get one email saying a successful build or a purchase before the 1st keeps them), the four module fees (CR and GKE, fee and setup fee), the RAD-Managed Module Discount, the deploy credit buffer, the Sandbox/Development/Production/Lab admission floors and monthly project budgets, the project credit margin, the three linked-project settings (**Linked Project Margin**, 10% by default and between 0% and 100%, added to Google's list price for a customer's own linked project; **Linked Project Floor**, 2,500 credits by default; and **Linked Project Floor (days of spend)**, 7 by default — a linked customer must hold the larger of the fixed floor and that many days of their recent spend), the deployment refresh interval, **Billing Reconciliation Alert** (in US dollars, 1 by default, up to 10,000: RAD alerts its administrators when more than this much Google Cloud cost in one billing window could not be attributed to anyone), and the starting values for the ROI calculator. The referral limit (**Referral Rewards**) takes three kinds of value: **-1** means unlimited, **0** switches the referral program off (no referral credits, and the **Refer and earn** section disappears from Profile, along with its shortcut on Credits), and a positive number is the monthly number of referrals each referrer earns credits for. Agents are exempt from that monthly cap. **Solution bundle discounts** have no control on this tab: a solution's module fees are discounted 15% for three or four members, 20% for five or six and 25% for seven or more (if the customer cancels members before they build, the members still to be charged are re-priced at the smaller bundle's discount), and changing those tiers is an administrator's settings change (`solutionBundleDiscountTiers`), not a form here.
5. Set how deployments pay for builds, on the **Build pricing** cards beside Credits per Hour:
   - **Charge build time per minute** — unticked by default, which means **builds are included in the price**: a deployment pays its module fee only; updates are free up to **Updates Included per Month** (5) for each deployment, then **Price of Each Further Update** (2 credits); destroys, purges and failed builds are free, with the failed-build limit below; Project_GCP and Services_GCP are included beneath an application and cost **Project_GCP on Its Own** (10) and **Services_GCP on Its Own** (20) when deployed alone. Ticking it restores per-minute charging at Credits per Hour.
   - **Builds One User May Run at Once** — 3 by default (1 to 100). A further deployment or update is refused until one of that user's builds finishes; a teardown or purge is never refused, and a solution's own applications never hold each other up. Administrators and lab provisioning are exempt.
   - **Free Failed Builds per User per Day** — 10 by default (0 to 1,000), counted per UTC day. Past it, a user who holds purchased credits is charged by the minute (at Credits per Hour) for each further failed deployment or update, and a user with none is refused new builds until the next UTC day. Failures caused by RAD or Google, and failed teardowns, never count. Teardowns and purges are always allowed.
   - **Free Build Minutes per Day (No Purchased Credits)** — 120 by default (0 to 10,000), counted per UTC day across every build of a user who holds no purchased credits, successful or not. Past it, that user's new deployments and updates wait until the next UTC day, or until they buy credits; teardowns and purges are always allowed. It bounds what a free account can cost RAD in build time. Administrators and lab provisioning are exempt.
   - **Turning a limit off.** Set **Free Build Minutes per Day** to **0** to switch that allowance off. The other two have no off switch: set them to their maximum instead (0 free failed builds does not switch that limit off — it means no failed build is free).
   - **First deployment free** — on by default: each user's first successful deployment of a module is free of its module fee, whoever published the module, once per user. **First Deployment Free: Fee Cap (0 = No Cap)** can limit the offer to modules whose fee is no higher than the cap; it is 0 (no cap) by default. It applies to an application module the user's own credits pay for (in a solution, the first member to succeed), never to a lab session or a client project. Project_GCP and Services_GCP deployed on their own are never free: they are charged their flat price (10 and 20 credits by default) and do not use the offer up.
   - **Free Plan** — what an account gets without buying credits. **Standard** is the default and changes nothing. A change applies to what is accepted from then on: a deployment already confirmed is charged on the terms it was confirmed under.

     | | Standard | Monthly free deployments | Awarded credits |
     | --- | --- | --- | --- |
     | Sign-up and monthly credits | As set | None, whatever the amounts; last month's expire on the 1st | As set |
     | Free deployments and updates a month | None | 5 deployments and 10 updates by default | None |
     | First deployment free | As set | Does not apply | Does not apply |
     | An update that only changes the version (not to an older one) | Charged as set | Free | Free |
     | AI features | Purchased credits or a staff role | Also with free credits, or free deployments left this month, once the email address is verified | Also with free credits, once the email address is verified |

     Under **Monthly free deployments**, **Free Plan: Deployments per Month**, **Free Plan: Updates per Month** and **Free Plan: Most Apps in a Free Solution** set the figures. They are counted per account and per project, across customers' own projects and RAD-managed ones together, and renew on the 1st (UTC). A solution counts as one deployment, and one that never installs is given back. If you set the deployments to 0, customers without credits can deploy nothing and use no AI: choose **Awarded credits** to give them credits instead.

     On a RAD-managed project only the **module** can be free. The **project's running costs** (its one-time project charge, the minimum purchased balance, hourly usage and VAT on them) always come from purchased credits, on every plan. The **shared services** RAD sets up for a free application are free with it, there as on a customer's own project, and use no extra free deployment; if the application is not free, their fee is charged as usual. Labs, client projects and an outside partner's paid modules are never covered. A free deployment needs a verified email address.

     A customer's own project that RAD pays Google for (**Linked Projects**) keeps the **Standard** rules on every plan: no free deployments or updates there, and "first deployment free" as set.

     Under **Awarded credits**, a customer who holds only awarded credits can retry a **failed** deployment with **Update** when those credits cover what the retry costs: the module fee if it was never charged, and any build or update charge. The credits are held while the retry runs, so they cannot be spent twice. VAT, a module sold for purchased credits only, and anything on a RAD-managed project still need purchased credits, as does changing the settings of a deployment that works. The daily limits on failed builds and build minutes, and the limit on builds at once, apply as usual.

     Shared services installed free with an app use up that free deployment even if the app itself is then cancelled or fails; retrying the app is free. Under **Awarded credits**, if the monthly credit amount is missing or not a number, the run on the 1st awards nothing, still clears last month's awards, and logs an error. Accounts let into the AI features by the free plan get the smaller daily figure under **AI limits**. Referral bonuses and event codes are not affected by the plan.

   Lab sessions and client-project wallets are still charged for build time by the minute at Credits per Hour.
   - Changing **Charge build time per minute** changes a published price term, so the form asks you to **Confirm** before it saves. Update the pricing page, the terms and the guides with it.
6. Decide what a **failed deployment** is charged, on the **Failed Deployments** card. It has two independent switches, and each label states its own outcome ("Build cost charged" / "Build cost not charged", "Module fee charged" / "Module fee not charged"):
   - **Build cost** — whether the metered Cloud Build time of a new deployment that fails or is cancelled is charged. It matters only while per-minute build charging is ticked (and for lab and client-project wallets); with builds included, a failed build is free up to **Free Failed Builds per User per Day**; past it, a new deployment or an update that fails is charged by the minute for a user with purchased credits, whichever way this switch is set.
   - **Module fee** — whether the module fee is charged for that deployment even though it never succeeded.

   **In the current release both are off: within the daily allowance of free failed builds, no failed deployment is charged anything.** Turning either on applies to deployments that fail from then on; it never re-bills past failures. The switches cover the failure of a deployment's *creation* only. A failed update is charged only past **Free Failed Builds per User per Day** (by the minute, to a user with purchased credits), whichever way they are set; failed teardowns are never charged, and lab deployments are billed through the trainer's session instead. Whatever you choose, charges made by these two switches are capped per user (by default at three charged failures in any 24 hours), so a module that keeps failing cannot drain a customer's balance. The per-minute charge for failures past **Free Failed Builds per User per Day** is not part of that cap: it is bounded by the daily allowance and by **Builds One User May Run at Once** instead. A **successful** deployment is always charged in full, whichever way these are set.

7. Record RAD's own **Google promotional credits**, so an alert fires before they run out: **Google Promotional Credits Left** (USD) and **Google Promotional Credits Expiry**, both copied from the Google Cloud billing console (**Billing** > **Credits**), and **Promotional Credits Warning** (how many days ahead to warn, 30 by default). Blank or 0 means not recorded.
8. List **Internal Accounts**: the domains and email addresses, separated by commas, that are RAD's own. The Revenue reports and the lab campaign report leave them out by default (blank means the TechEquity domains). Payouts, commissions, balances and billing are never affected.
9. The five **lab switches** each turn one lab feature off without stopping every lab, and are on by default: **Lab Place-Price Check** (refuses paid places priced below their own cost; turn off only if a broken estimate is stopping every paid lab), **Lab Automatic Retry** (one automatic retry of a failed environment), **Lab Scheduled Start**, **Lab Trainer Reminders** and **Lab Follow-Up Emails**.
10. Set the **AI limits**, which bound how much RAD's AI features (Ask AI, the Conversational Assistant, Build Solution with AI, suggested fixes and the support form's answer) can be used. AI use is never charged in credits, so these are the only control on what it costs RAD. A saved change takes effect within a few minutes:
   - **AI Calls per Day (per Paying Account)** — 100 by default (1 to 1,000), shared by every AI feature. An account counts as paying when it bought credits within the window below, or holds a staff role (administrator, partner, finance, support, agent or trainer).
   - **AI Calls per Day (per Free Account)** — 20 by default (1 to 1,000), and never more than the paying figure. A free account that reaches it is told that buying credits or subscribing raises it to the paying figure.
   - **Paid AI Allowance Lasts (Days After a Purchase)** — 90 by default (30 to 90). A top-up or a subscription payment keeps an account on the paying figure for this many days; still holding purchased credits from an older purchase does not. A subscription renewal counts as a purchase.
   - **AI Calls per Day (Platform)** — 1,000 by default (1 to 100,000): the ceiling across the whole platform in a UTC day.
   - **AI Calls Kept for Paying Customers and Staff** — 50% by default (0% to 90%) of that ceiling, so accounts that are not paying can never use more than the rest of it.
   - **Free AI-Advised Failed Builds** — 3 by default (0 to 10): how many of their own failed builds an owner without purchased credits can ask **Suggest fixes** about.

This tab also holds **Adjust All Credits**, which applies the amount you enter to **every** user's balance at once — positive to grant, negative to deduct. Tick **Free** to move awarded credits, or leave it clear to move purchased credits. Your own account is always left out, and so, for purchased credits, are accounts you referred. A deduction never takes a balance below zero. Large adjustments (10,000 credits or more) will not submit until you have given a reason and typed the confirmation phrase shown. If an adjustment does not finish, submit the same amount and type again: accounts already adjusted are not adjusted twice. Use Credit Management below to change one person instead.

Note: the platform switches — **Enable Credits**, **Enable Subscription** and **Enable Project Credits** — live on the administrator's **Setup** page, which Finance cannot open. **Enable Subscription** is the switch for every purchase: with it off there are no new subscriptions and no one-off top-ups on either provider, the buy and subscribe options disappear, and existing subscribers can still cancel their plan from the Credits page. As Finance you see and configure the billing UI, but you do not switch these on or off from it.

### Credit Management

Adjust an individual user's credit balances.

1. Go to **Billing** > **Credit Management**.
2. Search for the user by email.
3. Click **Edit** and set the balances. There are three, and they behave differently: **Awards** are free credits reset each month, **Subscription** credits come from a plan and are replaced at renewal where reset is enabled, and **Top-up** credits were bought outright and never expire. Spending draws on awards first, then event credits (claimed with an event code, below, and not editable here), then subscription, then top-up. **Monthly Partner** is not a spendable balance — it is the recurring allotment added to a partner's Awards each month.
4. Save the change.

Two things to expect. You cannot adjust your **own** balance: the save is rejected and you are told to ask another finance or admin user, which keeps two identities on every grant. And if someone else changed that user's balance while your edit form was open, your save is rejected, the form closes and the table refreshes — re-open it and make the change from the current figure.

Only the balances you actually change are saved; the others are left exactly as they are, including a negative or part-credit balance. The edit form has no **Is Partner?** control for you: partner status is a role, and only administrators change roles.

### Event Codes

Give the attendees of a partner event (a DevFest, a workshop) free credits they claim themselves by entering a code.

1. Go to **Billing** > **Event Codes** and click **New event code**.
2. Type a code or click **Generate**, and name the **Event**.
3. Set **Credits per claim** and **Maximum claims**. The form shows the most the code can give away (credits × claims) before you create it.
4. Set **Claim until** (and optionally **Claim from**), and when the credits expire — either a number of **days after claiming** or a **fixed expiry date**.
5. Optionally restrict it to **email domains** or a list of **attendees** (one email per line), then click **Create code**.

Each person can claim a code once, and only with a verified email address — once per account and once per email address, so an address alias or a deleted and re-registered account cannot claim it again. The credits land in the user's **Event credits** balance: they are free (never counted as purchased), are spent after the monthly awards, do not pay for Google Cloud usage in a RAD-managed project, and expire on their own date rather than with the monthly reset. Once a code exists its credits and validity are fixed; you can still **Disable** or **Enable** it, move its closing date, or change its cap. **Details** lists who claimed it, and **Export claims (CSV)** downloads that list.

**You cannot claim event codes yourself.** Finance and admin accounts — the accounts that create codes — are refused, and nobody can claim a code they created, even after losing the role. This is the same rule that stops you adjusting your own balance. The event-code box on the Credits page (the **Claim credits** row) is not shown to you for that reason; while the referral program is on, you see a **Get your referral link** link there instead.

### Module Revenue

See the revenue deployments generate, and the share allocated to each partner or agent.

1. Go to **Billing** > **Module Revenue**. It opens on the last 7 days and loads straight away.
2. To change the period, choose a start and an end date — the range cannot exceed 366 days — and click **Refresh**.
3. With no partner or agent selected you are looking at full platform revenue for that period. Select one or more partners (or agents) to narrow it to their revenue share, calculated from the percentage set in Credit Settings. You can also filter by module.
4. Each row shows the date, module name, user email, credit cost and revenue. **Export to CSV** takes the full filtered set, not just the page on screen.
5. RAD's own accounts (the **Internal Accounts** in Credit Settings) are left out, and a note says how many rows that removed. Tick **Include RAD's own accounts** to show them.

### Agent Revenue

Agent commission and the payouts that settle it. An agent earns a share (the **Agent Revenue Share** in Credit Settings) of the **module fees** their referred users pay with **purchased** credits. It is worked out in US dollars and paid in cash, outside RAD. Build charges, project usage, awarded or promotional credits, the self-serve project surcharge and anything spent in a lab never earn. The [Agent guide](agent-guide.md#how-commission-works) has the full rules.

The tab has two parts.

**The commission statement.**

1. Go to **Billing** > **Agent Revenue** and pick an agent — current or former, since a demoted agent can still be owed commission. You see their statement exactly as they do: totals (Earned, Reversed, On hold, Payable, In payout, Paid) and one row per commission. Above it, **Rewarded referrals this month** and **All-time rewarded referrals** show how many people the agent has referred who earned them referral credits — counts only.
2. Each commission is **on hold for 45 days** before it becomes payable, so a refunded or disputed fee can be dealt with first.
3. To take a commission back, for example because its fee was refunded, use **Reverse** on its row and give a reason. The reversal is recorded as a new negative entry, never an edit. If the commission hasn't been paid yet, the pair nets to zero — and if it sits in a payout batch that isn't marked paid yet, that batch's total drops by the same amount. If it has been paid, the amount is deducted from that agent's next payout. The reason is shown to the agent and written to the audit log.
4. Refunds and chargebacks are handled for you. When a customer's payment is refunded or charged back and that leaves their purchased balance negative, RAD reverses that customer's commission still **on hold**, newest first, up to the shortfall. Commission already paid is never taken back automatically.

5. Each customer earns their agent commission for **12 months**, counted from the first fee that earned.

**Payment details.** Under the totals you see who the agent is, for paying them. An agent is left out of every batch until this is complete:

1. The agent gives their name, address, country and any VAT number on their own page. For someone who has left the role, enter them here.
2. Check who they are, then write what you checked and choose **Record identity check**. A new name, country or VAT number undoes the check.
3. For a VAT-registered agent, set the **VAT to add**. Use 0 when RAD accounts for the VAT itself (reverse charge). Ask the accountant if you are not sure.

**Hold payments** stops an agent being paid until you choose **Take off hold**; they read the reason you give. Nobody can check, hold or set the VAT for their own payments.

**Agent payouts.**

1. Choose a **Cut-off date** and click **Create payout batch**. The batch takes every commission payable by the cut-off and nets any reversals.
2. Agents owed less than the **$50 minimum** carry forward to a later batch; nothing is lost. There is no minimum for an agent who has left the role: they are paid what is left, whatever the amount. Anyone left out is listed with the reason.
3. **A deactivated agent is left out.** Their commission stays recorded and on hold, and is paid in a later batch only if the account is reactivated. A deactivated account also earns no new commission. If an agent is deactivated **after** a batch was created, that batch cannot be marked paid. The same goes for an agent put on hold, or whose new details are not checked yet. Either put that right and mark it paid (if you have already paid them), or use **Remove these agents from this payout** — only if you have **not** paid them — which puts their commission back on hold.
4. Pay each agent the **To pay** figure, which includes any VAT, outside RAD. Then enter the **Payment reference** and mark the batch paid. RAD makes one numbered invoice an agent, emails it to them, and shows those commissions as **Paid**. If an email could not be sent you are told who to contact.
5. For the accountant, choose two dates and **Download tax list (CSV)**: one line an invoice, with the agent's name, address, country, VAT number, amounts and payment reference.

Creating a batch, marking it paid, reversing a commission and every change to an agent's payment details each write an audit-log entry.

### Linked Projects, Customer Billing and VAT

A customer can ask RAD to pay Google for a Google Cloud project they already own (**Credits → Linked Projects** on their side — see the [User Guide](user-guide.md#linked-projects)). RAD then debits their purchased credits hourly for its usage, at Google's list price less any Google credits you pass through to them, plus the **Linked Project Margin**, plus their VAT. These three tabs are where you run that, and where every customer's VAT is set.

**Customer Billing.** Look a customer up by email (customers already configured are listed for you to pick) and set:

- **VAT rate (%)** — 0 to 50. **0** means no VAT and counts as set; leaving it empty clears it, and a customer with no rate cannot be linked. The rate applies to **everything** that customer pays — module fees, build costs and RAD-managed project usage as well as a linked project's usage — and for a lab session or client project it is the rate of whoever funds it (the trainer or the subscriber). It applies from the next charge and is never retroactive: a deployment keeps the rate it was confirmed at.
- **Country** (two-letter code) and **Tax ID**.
- **Billing sub-account ID** — optional. It must be open, sit under RAD's reseller billing account and be usable by RAD's service accounts; RAD checks this when you save and names anything missing, and **Re-check** runs the check again. Leave it empty to use RAD's main billing account. A change applies to projects linked or created afterwards, including the RAD-managed projects RAD creates for that customer; existing projects are never moved.
- **Google credits passed to this customer** — **Free tier**, **Sustained and committed use discounts** and **Promotions**, each off by default (usage is charged at list price). RAD's reseller margin and its negotiated discounts with Google are never passed on.
- **Linked project floor override (credits)** — optional. Replaces the platform's fixed linked-project floor for this customer; the days-of-spend floor still applies on top, whichever is larger. Leave empty to use the platform default.

You can't change the billing settings of your own account, or approve, reject or unlink your own linked projects — another Finance user or an administrator must.

**Save changes** saves only the fields you changed. The **Change history** beneath lists every change, its old and new value, who made it and when.

**Linked Projects.** Every customer request, awaiting ones first, with the customer, status, billing account and dates.

- **Approve** links the project's billing to RAD straight away, on the customer's billing sub-account or RAD's main account. The dialog shows the customer's VAT rate, purchased credits against the floor, and sub-account, and you must tick **Customer has capped Gemini API and GPU quotas** — check the project's quotas before you do. Approval is refused (the reason is shown in the dialog) until the customer has a VAT rate set and holds at least the floor in purchased credits — the larger of the fixed floor and the days-of-spend floor over their linked projects' recent spend. It is also refused if the customer is no longer the project's verified owner, if the project is one RAD created or runs (a RAD-managed, lab or client project), or if the customer has removed RAD's billing role from any of their linked projects (the dialog names it).
- **Reject** needs a reason, which the customer sees.
- **Unlink** detaches RAD's billing account from a linked or paused project. If the customer hasn't linked their own, its services stop (their data is kept). Usage up to then is still charged once metering catches up.
- A stop — yours or the customer's — finishes only once RAD has confirmed its billing account is off the project. If the detach fails, the project stays **Unlinking**, its usage is still charged to the customer, and RAD retries every 15 minutes; **Retry detach** on the row tries again straight away. If the customer has removed RAD's billing role, RAD alerts its administrators and can't finish the stop until the role is restored.

You don't pause projects yourself: RAD pauses a linked project when the customer's purchased balance falls below the floor, after emailing them, and restores it when they top up — except while the customer has removed RAD's billing role from any of their linked projects, when nothing of theirs is restored until it is back.

**VAT Report.** VAT collected per customer, per country and per month — VAT charged less VAT returned on refunds, including the VAT on Google Cloud usage a customer paid late (once those arrears are collected) — in credits, each charge at the rate snapshotted when it was made, with a US-dollar figure beside it. Choose a date range (**This month** and **Last month** are shortcuts) and a country, switch between **By customer**, **By country** and **By month**, and use **Export CSV**. Movements into and out of a lab escrow or client wallet are left out — VAT is counted when those credits are spent.

### Missing Payments

Payments Stripe or Flutterwave report as successful that RAD has not credited. RAD's daily payment reconciliation credits most of these by itself, by default once it has seen the same payment missing on two daily runs; this tab lists the ones still waiting — **Seen N day(s)** while RAD is still watching one, **Needs a person** once it has left the reconciliation window uncredited.

1. Go to **Billing** > **Missing Payments**. Each row shows when it was paid, the provider, the payment ID, the customer, the amount and the credits it buys.
2. Check in the provider's own dashboard that the payment succeeded and was not refunded, then click **Credit** and **Credit payment**. The credits come from RAD's record of that checkout, not from anything you type.

**Always credit a missing payment here, never by adjusting the customer's balance.** Only this records the payment as credited, so the provider's retried webhook cannot credit it a second time. If it had already been credited, nothing is added and you are told so.

Refunds and chargebacks need nothing from you: RAD reverses the credits a refunded or charged-back payment granted (in proportion, for a partial refund) from the balance they went into, even if that takes it below zero, and restores them if a dispute is decided in RAD's favour. A payment refunded before it was ever credited is never credited afterwards.

### Project Transactions

Every customer's RAD-managed Google Cloud project costs, as they were charged.

1. Go to **Billing** > **Project Transactions**. It opens on the last 7 days.
2. Search by project ID or owner email, adjust the dates, and click **Search**.
3. Each row shows the project's name and ID, its owner, the credits debited and the total cost in your display currency, with any usage still **owed** (not yet collected) shown beside the debit. Every page of results is loaded, so paging covers the whole period. This tab has no CSV export.
4. Usage Google reported after the lab session or client project that funded a project was settled shows as a separate **billed after settlement** figure on that project's row. It is billed to the funder as an amount owed and is not part of the charged total.

### Project Invoices

Reconcile actual Google Cloud spending.

1. Go to **Billing** > **Project Invoices**. It opens on the current month and loads it.
2. Pick another month to change it; **Fetch Project Invoice** reloads.
3. Each row shows the project's name and ID, its owner, the **list cost in credits** (the cost at the credits-per-unit rate, before any project margin — so it is not the amount debited) and the total cost in your display currency. Totals beneath the table cover the page on screen and say so. **Export to CSV** exports every project for that month.

Per-deployment **Module Costs** are not a Billing tab — they live on the **Credits** page.

### Payout Summary

See per-payee payout totals across partners and agents. This tab is available to **finance and admin only**.

1. Go to **Billing** > **Payout Summary**. It opens on the last 7 days and loads straight away.
2. To report on another period, choose a start and an end date — both required, maximum 366 days — then click **Calculate Payouts**.
3. Each row shows the payee's email, whether they're paid as an Agent, a Partner or both, the number of transactions, the purchased credits behind them, the **Setup Revenue** a partner earned as the engineer on completed setup requests, and the Amount Due in your billing currency. Agent figures come from the commission ledger, and the commission-basis total counts each spend once, even when it paid both an agent and a partner. Period totals appear beneath the table, and **Export to CSV** gives you the same list to work from.

#### Recording a partner payout

RAD does not send money — you pay partners outside the platform — but once you have, record it so both you and the partner have a lasting record.

1. Select the period the payment covers. **The period must have ended**: **Mark paid** stays disabled while the period includes today, because anything earned after you recorded it could never be paid.
2. On the partner's row, optionally enter your payment reference, then click **Mark paid**.
3. RAD recalculates the partner's amount for that period and **stores it with the rates in force at that moment**. That stored figure is the permanent record: if the revenue-share rate changes later, the live figure on this page moves but the recorded payment does not, and the row shows both when they differ.

A period can be recorded once per partner; marking the same period again changes nothing, and a period that overlaps one already recorded for that partner is refused. Each recorded payout writes an audit entry, and the partner sees it in the **Payouts** section of their **Module Revenue** tab. Agent commission has its own payout flow on **Agent Revenue**.

## Viewing users, agents, and partners

As Finance you can see all users and the full lists of agents and partners.

- See and search every account on **Billing** > **Credit Management** — the table lists all users and has a "Search by email" box. There is no separate Users page for Finance; that one is admin-only.
- See the partners and agents on the platform through the pickers on **Module Revenue**, **Agent Revenue**, and the Assigned Engineer field on Setup Requests.

### Limited user edits

The only change you can make to a user account is to their **credit balances** (Awards, Subscription, Top-up and the Monthly Partner allotment), and never on your own account.

All **roles** — including granting or revoking the **Partner** role — and a user's **active** status are **admin-only**, so the Credit Management screen shows you no role controls. You can still set the **Monthly Partner** allotment for someone who already holds the Partner role.

## Labs

Finance oversees lab sessions; it does not run them.

1. Click **Labs** in the navigation bar (the same view is **Solutions → Managed Environments**). You see every trainer's sessions, with a date range, a status filter and a **Trainer** column.
2. Open **Participants** on a session to see its settlement — committed, consumed, refundable, and anything absorbed by RAD — and its participants. **Export CSV** downloads the list.
3. Each participant's environment opens a read-only deployment page: build status and logs, with secrets masked. The **Outputs** tab and generated passwords or keys are not shown to you; they belong to the participant and the trainer.
4. The **Campaign report** beneath the sessions answers whether the labs worked as a campaign: per session, places paid and kept, environments attempted and ready, what RAD's subsidy covered or RAD absorbed, and how many participants bought credits, deployed on their own or came back within 30 days. Choose **From** and **To** dates; RAD's own accounts are left out unless you tick **Include RAD's own accounts**; **Export CSV** downloads it.

The one change you can make is **End now**, which stops a session's spending straight away. It moves no money: the escrow settles later, once the session's Google Cloud usage has been metered. Everything else — creating or duplicating sessions, starting clocks, extending, adding or removing participants, resending invitations, provisioning and topping up — belongs to the session's trainer or an administrator, and those controls are not shown to you.

## Setup Requests

Managed-setup requests from users who want RAD to handle a deployment for them appear here.

1. Click **Help** in the navigation bar, then open the **Setup Requests** tab.
2. The tab opens on the last 7 days and loads straight away. To change it, choose a status filter and a start and end date, then click **Load Requests**.
3. Expand a request to work it: set its **status** (new, in-progress, completed or cancelled), choose an **Assigned Engineer** (only registered partners are accepted), record **Revenue Achieved**, and add internal notes. Click **Save** to apply.
4. Saving a request as *completed* is what calculates the split between platform and engineer revenue, so set the revenue figure before you mark it completed. The engineer keeps **75%** and the platform **25%** by default; an administrator can set a different platform share (**Platform revenue share (setup requests)** in settings), and a share of 0 is honoured. The module **Partner Revenue Share** does not affect setup requests. Changing the revenue on a request that is already completed recalculates the split without changing its completion date. **Export to CSV** gives you the loaded set for reporting.

## Audit Log

Open **Audit Log** from the navigation bar to see who changed what, and when, on the platform's money. Your view shows the money-related actions only: credit balance changes and bulk adjustments, referral awards, payments credited by reconciliation (including from **Missing Payments**), credits reversed or restored after a refund or chargeback, automatic refunds of a duplicate subscription, subscription tier changes, first-deployment fee waivers and solution re-pricing, agent commission reversals and payouts, partner payouts, setup-request revenue splits, event codes, lab session charges, subsidies, refunds and settlements — including a place a trainer paid for on a participant's behalf (with the trainer's note about the offline payment, if they left one) — customer-billing changes and linked-project requests, approvals, rejections, pauses and unlinks, and client-project wallet funding, top-ups, withdrawals, runtime charges and settlement. Administrators see every action.

- The page opens on the last 7 days. Change the dates, pick an **Action**, or type part of an email in **Performed by**, then select **Load**. The range can be up to a year.
- Select **Show all** on a row to see everything recorded with it, such as the balance before and after a change.
- Results are paged beneath the table; choose 25, 50, 100 or 200 rows per page.
- If a range holds more actions than one load can read, only the most recent are shown and a notice asks you to narrow the dates.

The log is read-only.

## Getting help

Click **Help** in the navigation bar:

- **Send Message** tab — a contact form that raises a support ticket and emails the support team. The **My Tickets** tab beside it lists the tickets you have raised and their status. Finance is a staff role, so you can raise a ticket without purchased credits on your account (ordinary users need them while purchases are switched on). Each account can raise up to 5 tickets in any 24 hours.
- **Setup Requests** tab — described above.
- **Support Tickets** tab — the shared ticket queue. Because billing is one of its categories, you can triage it: Finance and admins may assign, reassign or clear a ticket's assignee to anyone, where support agents may only claim an unassigned ticket or release one they hold.

The **ROI** calculator is not on Help — it's the last tab on the **Credits** page, **Calculate ROI**. Credits appears in your navigation only if your account also holds the ordinary user role; otherwise go to `/credits` directly. Without the user role you have no credit ledger of your own, so the page does not offer **Credit Transactions** and opens on **Module Revenue** instead; **Module Costs** and **Project Invoices** are there as usual.

A **Contact Us** link in the footer also takes you to the Help page.
