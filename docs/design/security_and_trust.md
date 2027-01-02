---
title: "Security & Trust"
description: "What access RAD needs to your Google Cloud project, what it does with it, what it stores, how your secrets are handled, and how you stay in control and remove access."
---

# Security & Trust

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/guides/Security_and_Trust.png" alt="Security & Trust" style={{maxWidth: "100%", borderRadius: "8px"}} />

## Overview

To deploy into your Google Cloud project, RAD needs access to it. This page explains
what you grant, what RAD does with it, what it keeps, and how you take the access
away, so that you can decide whether RAD is right for your project.

In short:

- **You own the project.** The applications and their data run in your project, under
  your organisation and your billing account.
- **You grant the access, and you can remove it.** RAD never asks for the Owner role
  or for a service account key.
- **The access is wide.** RAD builds complete environments, so treat its access as
  administrative and give it a project of its own.
- **You can check what it did.** Every build has a log in RAD, and Google Cloud
  records administrative changes in your own project's audit logs.

---

## 1. Choose where RAD deploys

| | Your own project | RAD-managed project |
|---|---|---|
| Who owns the project | You | RAD, which runs it for you |
| Who pays Google | You, directly, unless you ask RAD to | RAD, from your purchased credits |
| Who sets the organisation's policies | You | RAD |
| Good for | Production, regulated data, your own controls | Trying RAD, or when you have no Google Cloud account |

The rest of this page is mostly about **your own project**.

---

## 2. What you grant

You connect a project by running one script in Cloud Shell, signed in as yourself. You
can read it first. It shows what it would do and changes nothing until you type `yes`.

The script proves that you control the project: it adds a label with a code that is
valid for one hour. It then gives RAD two kinds of access:

| Access | Roles | Used for |
|---|---|---|
| Read-only | Browser (`roles/browser`) | Checking that the project exists and that the access is in place |
| Deployment | Editor, Project IAM Admin, Service Account Admin, Service Networking Admin, Pub/Sub Admin, Cloud Run Admin, Secret Manager Admin | Creating, updating and deleting what you deploy |

**What the deployment access means.** RAD's deployment service account can create,
change and delete resources, manage permissions and read secrets in that project. It
needs this because a deployment includes networks, databases, service accounts,
permissions and secrets, not only an application. The access covers the project you
connect, not your organisation or your other projects.

:::tip Give RAD its own project
Use a new project that holds only what RAD deploys, and keep systems RAD does not
manage elsewhere. A project is Google Cloud's natural boundary for access, billing and
clean-up. Use separate projects for test and production.
:::

---

## 3. What RAD does with the access

- **It acts on your request.** You choose what to deploy, update or delete, and you see
  what will be built and what it costs in credits before you confirm.
- **It works from code.** Each deployment is built from Terraform modules maintained by
  Tech Equity. Code from a repository that RAD has not approved is not built.
- **It checks modules before they are used.** Automated checks look for errors, passwords
  written into code and settings that should be marked as secret.
- **It shows its work.** The deployment's page lists each build, its steps and its log,
  with secrets masked.
- **It protects against mistakes.** An update that could replace or remove resources
  asks you to confirm, and deleting a whole project needs a separate confirmation.

**What happens when you deploy**

1. You fill in the form. RAD checks your values and shows the cost.
2. You confirm. RAD checks that you may deploy into that project.
3. A build compares the module with what already exists and works out the changes.
4. The build makes those changes in your project, and you can follow the log.
5. RAD records the result and shows you the application's address.

An update follows the same steps. A delete removes what the deployment created.

RAD also checks from time to time that a connected project still exists and that its
access is still in place, so that it can warn you before a deployment fails.

---

## 4. Your secrets

- **Secrets you enter**, such as an API key, are kept in Google Secret Manager. RAD's
  deployment record holds a reference, not the value, and the form never shows the
  value again.
- **Passwords a module creates**, such as a database password, are kept in Secret
  Manager in your project. The deployment's owner can reveal one on its page, and every
  reveal is recorded.
- **The configuration assistant** never sees or sets a secret. It tells you which field
  to fill in.
- **When you delete a deployment**, RAD deletes the secrets it stored for it.

Never paste a secret into a chat, a support request or an ordinary text field.

---

## 5. What RAD keeps, and who can see it

| What | Why RAD keeps it |
|---|---|
| Your account details | To sign you in and contact you |
| Deployment settings and history | To update, repair and delete what you deployed |
| Terraform state | To know which resources belong to a deployment |
| Build logs | So that you can follow a build and fix a failure |
| Credit and payment history | For billing and audits |

Your application's data, such as its database and uploaded files, stays in your
project. RAD does not copy it into its own systems.

Terraform state can include sensitive values, so RAD treats it as sensitive: it is never
public, and Google Cloud encrypts it at rest.

If you delete your RAD account, RAD keeps your deployment records, so that late usage is
billed correctly, and your credit history, for audits.

**Who can see your deployments in RAD**

- **You**, and anyone you name as a co-owner.
- **Support agents**, only while they handle your open support request. They cannot read
  your settings file, outputs or passwords, and cannot change or delete a deployment.
- **RAD's own staff** who run the platform, when their work needs it.
- If you take part in a lab, or a partner manages a project for you, **that trainer or
  partner** can see and manage those deployments, but not your secret values.

**Payments** are taken on the payment provider's own page (Stripe or Flutterwave), so
you never type your card details into RAD.

**AI features** that read a build log send it to the model with secrets masked.

---

## 6. Security of what you deploy

Applications share one tested foundation. These measures apply by default:

- applications run as service accounts in your project, without downloaded key files;
- passwords are generated for each deployment and kept in Secret Manager;
- managed databases have no public IP address and are reached over a private network;
- managed PostgreSQL databases have automatic backups and can be restored to a point in time;
- Google Cloud encrypts stored data.

**Most applications can be reached from the internet by default**, so that you can open
them straight away. Each has its own sign-in, where the application provides one. If only
your team should reach it, restrict it with the options below.

You can switch on more, depending on the application and your needs:

| Option | What it adds |
|---|---|
| `ingress_settings` (Cloud Run) | Limits whether the application accepts traffic straight from the internet |
| `enable_iap` | Only people you name can open the application, using their Google account |
| `enable_cloud_armor` | A web application firewall and rate limits |
| `enable_binary_authorization` | Only signed container images can run |
| `enable_cmek` | Encryption keys that you control |
| `enable_audit_logging` | More detailed audit logs |
| `enable_vpc_sc` | A service perimeter against data leaving the project (your own project only) |

The `enable_` options are off by default, because they add cost or need decisions from you.
Review them before you put real data in an application. See
[Engineering Excellence](engineering_excellence.md) and
[Platform Capabilities](platform_capabilities.md).

---

## 7. How RAD protects its own platform

- **Sign-in.** You sign in with Google or with an email address and password. New
  accounts must verify their email address before they can deploy. With Google sign-in, your
  Google account's two-step verification protects your RAD account too.
- **Access checks.** RAD's servers check who you are, and what you may see or change, on
  each request. Hiding a button is never the only protection.
- **Limited staff roles.** Finance, support, trainers and partners each have their own
  role, which opens only what that work needs.
- **Encrypted connections.** The console is served only over HTTPS.
- **Payments.** RAD adds credits only after checking that the payment message really came
  from the provider, and the amount is set by RAD, not by the browser.
- **Records.** Sensitive actions, such as changing a role, adjusting credits or revealing
  a password, are written to an audit record.
- **Changes.** RAD's own infrastructure is defined in code, and a change that would delete
  part of it stops until a person approves it.

---

## 8. Check what RAD did

Google Cloud records administrative changes in every project, and RAD cannot turn that
record off. To list what RAD's deployment service account changed in the last week, run
this with the address shown in the set-up script:

```bash
gcloud logging read \
  'logName:"cloudaudit.googleapis.com%2Factivity" AND protoPayload.authenticationInfo.principalEmail="RAD_SERVICE_ACCOUNT"' \
  --project=YOUR_PROJECT_ID --freshness=7d --limit=50 \
  --format='table(timestamp, protoPayload.methodName, protoPayload.resourceName)'
```

To see what access it holds, open **IAM & Admin → IAM** in the Google Cloud console.

---

## 9. Remove RAD's access

You can stop at any time and keep what you deployed:

1. Delete anything you no longer want from RAD first. Without access, RAD cannot update
   or delete it.
2. In RAD, open **Credits → Linked Projects**, open the project and choose **Remove from
   my verified projects**.
3. Run the command RAD then shows, in Cloud Shell, as a project Owner. **This is the
   step that removes the access**; the one before only makes RAD forget the project.

Your applications keep running in your project, and you look after them from then on. To
deploy or update with RAD again, connect the project again.

---

## 10. Who is responsible for what

| Area | You | RAD | Google Cloud |
|---|---|---|---|
| Data centres, hardware and managed services | | | Yes |
| The RAD platform and its modules | | Yes | |
| Access to your project, and who holds it | Yes | Uses only what you grant | |
| Choosing security options and application users | Yes | Provides the options | |
| Applying updates to your applications | Yes, you start them | Provides them | |
| Backups, and testing that they restore | Yes | Provides backup options | |
| Meeting your own legal and regulatory duties | Yes | | |

RAD helps you put good controls in place. It does not make an application compliant by
itself, and this page is not a certification or an audit report.

---

## 11. Common questions

**Can RAD read my application's data?** Its deployment access is wide enough that it could
reach data in that project. RAD uses the access to deploy, update, repair and delete what
you ask for, and does not copy your application's data. This is why we recommend a project
that holds only what RAD deploys, and why section 8 shows how to check.

**What happens to my applications if RAD is unavailable?** They keep running. They are in
your project and do not depend on RAD to serve your users. You cannot start a new
deployment or update from RAD until it is back.

**Can I change things outside RAD?** Yes, it is your project. A later update from RAD may
reverse a change made by hand, so change a setting in RAD where there is one.

**Can I use my organisation's own policies?** Yes, they still apply in your own project. A
strict policy can stop a deployment; the build log then names what was refused.

**Can I remove the access between deployments?** Yes. Run the removal command, then run the
set-up script again when you next need RAD.

**Can I have more detail for a security review?** This page does not describe RAD's
internal set-up. Ask us through **Contact Us**, and say what your review needs.

---

## 12. Before you connect a project

- [ ] Create a new project that holds only what RAD will deploy.
- [ ] Set a budget alert on its billing account.
- [ ] Read the set-up script, and its preview, before you type `yes`.
- [ ] Start with a small application and no real data.
- [ ] Look at the build log and your project's audit log.
- [ ] Choose the security options and backups you need before going live.

**Questions, or something to report?** Use **Contact Us** at the foot of
[radmodules.dev](https://radmodules.dev). If you think you have found a security
problem, say so in the subject and leave out passwords and keys. The steps for
connecting a project are in the
[User Guide](../guides/user-guide.md#bringing-your-own-google-cloud-project).
