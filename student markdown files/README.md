# PrepAssist AI — Platform Documentation & Module Architecture

Welcome to the comprehensive technical and operational documentation for the **PrepAssist AI** ecosystem. PrepAssist AI is a state-of-the-art, AI-powered learning and preparation suite custom-engineered for the **UPSC Civil Services Examination (CSE)**.

---

## 📚 Complete Modules Directory

| # | Module Name | Documentation Link | Primary Purpose & UPSC Focus |
|---|---|---|---|
| 01 | **Notes Tracker** | [notes-tracker.md](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/student%20markdown%20files/notes-tracker.md) | Subject-wise notes repository, document extraction, rich editing & revision tagging |
| 02 | **Test Quiz Series** | [test-quiz-series.md](file:///Users/praneeth/Desktop/PrepAssist-dashboard/Website/student%20markdown%20files/test-quiz-series.md) | Document-to-MCQ test engine with bilingual support and detailed UPSC logic |
| 03 | **AI Mentor** | [ai-mentor.md](file:///Users/praneeth/Desktop/PrepAssist-dashboard/Website/student%20markdown%20files/ai-mentor.md) | 24/7 personalized UPSC strategy coach with telemetry & streak awareness |
| 04 | **X-Ray Reading** | [x-ray.md](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/student%20markdown%20files/x-ray.md) | 5-layer sentence-level breakdown of PDFs & textbooks (Statics, Traps, Dynamic linkages) |
| 05 | **AI Prelims Array** | [ai-prelims-array.md](file:///Users/praneeth/Desktop/PrepAssist-dashboard/Website/student%20markdown%20files/ai-prelims-array.md) | On-demand UPSC-style multi-statement MCQ generation by topic and difficulty |
| 06 | **Progress Analytics** | [progress-analytics.md](file:///Users/praneeth/Desktop/PrepAssist-dashboard/Website/student%20markdown%20files/progress-analytics.md) | Cross-module performance telemetry, subject accuracy heatmaps & error diagnostics |
| 07 | **Mains Answer Bank** | [mains-answer-bank.md](file:///Users/praneeth/Desktop/PrepAssist-dashboard/Website/student%20markdown%20files/mains-answer-bank.md) | Curated GS 1-4 & Essay model questions with structured bilingual model answers |
| 08 | **Mains Evaluation** | [mains-evaluation.md](file:///Users/praneeth/Desktop/PrepAssist-dashboard/Website/student%20markdown%20files/mains-evaluation.md) | AI evaluator for typed & handwritten answers with 7-dimensional scoring & RAG grounding |
| 09 | **Prelims Question Bank** | [prelims-unlimited-question-bank.md](file:///Users/praneeth/Desktop/PrepAssist-dashboard/Website/student%20markdown%20files/prelims-unlimited-question-bank.md) | Scalable repository of UPSC Prelims MCQs with daily tracking & keyword attendance |
| 10 | **Saved Articles** | [saved-articles.md](file:///Users/praneeth/Desktop/PrepAssist-dashboard/Website/student%20markdown%20files/saved-articles.md) | Web clipper & article text extractor converting editorial links into structured notes |
| 11 | **Syllabus & Keywords** | [syllabus.md](file:///Users/praneeth/Desktop/PrepAssist-dashboard/Website/student%20markdown%20files/syllabus.md) | Micro-topic syllabus navigator with attendance telemetry & mastery heatmaps |
| 12 | **Upload to Cloud** | [upload-to-cloud.md](file:///Users/praneeth/Desktop/PrepAssist-dashboard/Website/student%20markdown%20files/upload-to-cloud.md) | Multi-tenant cloud vault for PDFs, handwritten scans, vector embeddings & quota management |
| 13 | **Query Your Database** | [query-your-database.md](file:///Users/praneeth/Desktop/PrepAssist-dashboard/Website/student%20markdown%20files/query-your-database.md) | RAG-powered natural language conversational search over private documents & current affairs |
| 14 | **AI-Mindmaps** | [ai-mindmaps.md](file:///Users/praneeth/Desktop/PrepAssist-dashboard/Website/student%20markdown%20files/ai-mindmaps.md) | Recursive visual mindmap generator for rapid conceptual mastery and pre-exam revision |
| 15 | **KV Caching Architecture** | [kv-caching.md](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/student%20markdown%20files/kv-caching.md) | Multi-tier Key-Value caching across Next.js BFF, FastAPI Extractor, Firestore & Mobile |

---

## 🏛️ System Architecture Overview

```mermaid
graph TD
    User([UPSC Aspirant]) --> UI[PrepAssist Next.js Dashboard]
    
    subgraph Frontend Layer
        UI --> F1[Notes Tracker]
        UI --> F2[Quiz & Prelims Array]
        UI --> F3[AI Mentor]
        UI --> F4[X-Ray Reader]
        UI --> F5[Mains Evaluation]
        UI --> F6[Cloud Vault & RAG]
        UI --> F7[Syllabus Heatmap]
        UI --> F8[AI Mindmaps]
    end

    subgraph Service & API Layer
        F1 & F2 & F4 & F5 & F6 --> ExtractorAPI[Python FastAPI Extractor]
        F3 & F5 & F8 --> LLM[Google Gemini 2.0 / OpenAI GPT-4o]
        F6 & F1 --> VectorService[Embeddings & Pinecone Vector Store]
        F1 & F7 & F8 --> Firebase[Firebase Auth / Firestore / Cloud Storage]
    end

    subgraph Vector Multi-Tenancy
        VectorService --> Pinecone[(Pinecone cloud-vault Index)]
        Pinecone --> PerUserFilter["Strict Filter: userId == user.uid"]
    end
```

---

## 🔑 Core Design Principles

1. **UPSC-Centric Pedagogy**: Every tool is built specifically around the demands of the UPSC Civil Services Examination (Preliminary, Main Examination, and Personality Test).
2. **Strict Multi-Tenancy & Privacy**: All vector embeddings and private document uploads are scoped strictly per-user with hardware-enforced metadata filtering (`userId: user.uid`).
3. **Static-Dynamic Integration**: Continuous cross-linking of standard static textbooks (e.g., Laxmikanth, NCERTs, Ramesh Singh) with dynamic daily current affairs (PIB, The Hindu, Indian Express).
4. **Bilingual Accessibility**: High-priority support for both English and Hindi mediums across quizzes, question banks, model answers, and syllabus tracking.
5. **Frictionless Workflow**: Seamless transitions between saving articles -> extracting notes -> generating prelims quizzes -> building mindmaps -> writing mains answers.
