---
title: "Outils d'IA sur GCP — Modules de pile LLM et labs"
description: "Déployez une pile LLM auto-hébergée complète sur Google Cloud : Ollama, Open WebUI, Flowise, Dify, LiteLLM, RAGFlow, bases de données vectorielles et automatisation d'IA — avec des labs pratiques."
---

<!-- translated-from: docs/guides/ai-tooling-gcp.md @ 2ea88681 sha256:761a03a5f592 -->

# AI Tooling {#ai-tooling}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/guides/AI_Tooling.png" alt="AI Tooling" style={{maxWidth: "100%", borderRadius: "8px"}} />

La plateforme RAD comprend une pile d'IA générative auto-hébergée complète que vous pouvez déployer dans votre propre projet Google Cloud, ou dans un projet que RAD crée pour vous : service de modèles, interfaces de chat, constructeurs d'agents, pipelines RAG, bases de données vectorielles, passerelles et automatisation. Cette page regroupe ces modules afin que vous puissiez assembler une pile LLM fonctionnelle couche par couche.

Chaque application ci-dessous suit le même schéma que le reste de la plateforme : un **lab** (déploiement guidé → vérification → exploitation → suppression) et une **référence de module** (guide de configuration), sur Cloud Run, GKE Autopilot, ou les deux.

## Model serving {#model-serving}

| Application | Ce qu'elle fait | Lab | Module |
|---|---|---|---|
| Ollama | Exécuter des LLM à poids ouverts (Llama, Mistral, Gemma) derrière une API | [Lab](/docs/labs/Ollama_GKE) | [Module](/docs/modules/Ollama_GKE) |
| LiteLLM | Une passerelle compatible OpenAI devant de nombreux fournisseurs de modèles | [Lab](/docs/labs/LiteLLM_GKE) | [Module](/docs/modules/LiteLLM_GKE) |

## Chat and assistant UIs {#chat-and-assistant-uis}

| Application | Ce qu'elle fait | Lab | Module |
|---|---|---|---|
| Open WebUI | Interface de chat auto-hébergée pour modèles locaux et distants | [Lab](/docs/labs/OpenWebUI_GKE) | [Module](/docs/modules/OpenWebUI_GKE) |
| LibreChat | Chat multi-fournisseur avec agents et recherche | [Lab](/docs/labs/LibreChat_GKE) | [Module](/docs/modules/LibreChat_GKE) |
| AnythingLLM | Espaces de travail de chat sur documents avec vos propres données | [Lab](/docs/labs/AnythingLLM_GKE) | [Module](/docs/modules/AnythingLLM_GKE) |

## Agent and workflow builders {#agent-and-workflow-builders}

| Application | Ce qu'elle fait | Lab | Module |
|---|---|---|---|
| Flowise | Constructeur visuel de flux et d'agents LLM | [Lab](/docs/labs/Flowise_GKE) | [Module](/docs/modules/Flowise_GKE) |
| Dify | Plateforme d'applications LLM : assistants, workflows, bases de connaissances | [Lab](/docs/labs/Dify_GKE) | [Module](/docs/modules/Dify_GKE) |
| OpenClaw | Passerelle multi-tenant pour assistants d'IA isolés et persistants | [Lab](/docs/labs/OpenClaw_GKE) | [Module](/docs/modules/OpenClaw_GKE) |
| n8n AI | Workflows d'automatisation augmentés par l'IA | [Lab](/docs/labs/N8N_AI_GKE) | [Module](/docs/modules/N8N_AI_GKE) |

## RAG pipelines and data {#rag-pipelines-and-data}

| Application | Ce qu'elle fait | Lab | Module |
|---|---|---|---|
| RAGFlow | Génération augmentée par récupération (RAG) de bout en bout sur des documents | [Lab](/docs/labs/RAGFlow_GKE) | [Module](/docs/modules/RAGFlow_GKE) |
| Qdrant | Base de données vectorielle pour les embeddings | [Lab](/docs/labs/Qdrant_GKE) | [Module](/docs/modules/Qdrant_GKE) |
| Chroma | Magasin d'embeddings léger pour prototypes RAG | [Lab](/docs/labs/Chroma_GKE) | [Module](/docs/modules/Chroma_GKE) |
| Crawl4AI | Exploration web adaptée aux LLM pour les pipelines d'ingestion | [Lab](/docs/labs/Crawl4AI_GKE) | [Module](/docs/modules/Crawl4AI_GKE) |
| SearXNG | Méta-recherche privée, backend de recherche courant pour RAG/agents | [Lab](/docs/labs/SearXNG_GKE) | [Module](/docs/modules/SearXNG_GKE) |

## Suggested stack order {#suggested-stack-order}

1. **Déployer un modèle** — déployer [Ollama](/docs/labs/Ollama_GKE), vérifier l'API.
2. **Ajouter une interface** — connecter [Open WebUI](/docs/labs/OpenWebUI_GKE).
3. **Ajouter la récupération** — installer [Qdrant](/docs/labs/Qdrant_GKE) et ingérer des données avec [Crawl4AI](/docs/labs/Crawl4AI_GKE) ou [RAGFlow](/docs/labs/RAGFlow_GKE).
4. **Créer un agent** — assembler le tout dans [Flowise](/docs/labs/Flowise_GKE) ou [Dify](/docs/labs/Dify_GKE), avec [LiteLLM](/docs/labs/LiteLLM_GKE) en façade.

Déployer et exploiter ces services permet de s'exercer aux compétences couvertes dans les [parcours d'étude pour la certification](/docs/certification/ACE_Certification_Guide) — exploitation de GKE Autopilot et Cloud Run, réseau, IAM et observabilité — sur une infrastructure que vous avez assemblée vous-même.
