# AI-Mindmaps — In-Depth Documentation

## 1. Overview & Mission
The **AI-Mindmaps** module is an intelligent visual knowledge-structuring engine for UPSC Civil Services Examination preparation. The human brain processes visual hierarchies significantly faster than dense linear text. When revising complex multi-layered topics (e.g., *Evolution of Panchayati Raj*, *Monsoon Mechanism*, *Judicial Review Doctrines*, *Financial Action Task Force (FATF)*), aspirants benefit immensely from structured mental maps.

AI-Mindmaps converts any entered UPSC topic into a dynamic, multi-tier interactive node tree with expand/collapse animations, color-coded levels, cloud saving, and export options.

---

## 2. Core Capabilities & Feature Matrix

| Feature | Description | Visual / UI Behavior |
|---|---|---|
| **Recursive Tree Visualizer** | Interactive visual node tree rendered with smooth physics-based expanding animations. | `MapNodeVisualizer` with Framer Motion `AnimatePresence` |
| **Tiered Color Coding** | Distinct color palettes and font weights per depth level (Root, Concept, Branch, Sub-branch, Leaf). | Level-0 (Amber Gradient), Level-1 (Slate Bold), Level-2+ (White Card) |
| **Interactive Collapse / Expand** | Click any parent node to collapse or expand its child branches with node-count indicators. | Child count badge on active nodes |
| **Cloud Mindmap Library** | Save generated mindmaps directly to your personal cloud library in Firestore for anytime access. | **Save Mindmap** button & Firestore sync |
| **Instant Export / Download** | Export visual mindmaps as PNG images or structured markdown outlines for offline printing. | **Download** action icon |
| **Dynamic Topic Decomposition** | Enter any broad topic to automatically decompose it into Causes, Provisions, Challenges, and Solutions. | Structured hierarchical JSON prompt generator |

---

## 3. Architecture & Technical Pipeline

```mermaid
graph TD
    User([UPSC Aspirant]) --> Input[Enter Topic: e.g., 'Governor's Discretionary Powers']
    Input --> Client[AI-Mindmaps UI]
    Client --> CreditCheck[Deduct Generation Credit]
    CreditCheck --> API[/api/mindmaps/generate]
    API --> LLMPrompt[Hierarchical JSON Synthesizer Prompt]
    LLMPrompt --> LLM[Google Gemini 2.0 / OpenAI Model]
    LLM --> JSONValidator[Validate Recursive MindmapNode Schema]
    JSONValidator --> Client
    Client --> TreeVisualizer[MapNodeVisualizer Component]
    
    subgraph User Interactions
        TreeVisualizer --> ToggleNode[Click Node to Expand / Collapse]
        TreeVisualizer --> SaveCloud[Save Mindmap to Firestore]
        SaveCloud --> CloudDB[(Firestore: user_mindmaps)]
    end
```

### Technical Components:
- **Client Route**: `src/app/mindmaps/page.tsx`
- **Data Layer**: `src/lib/mindmap.ts` (`saveMindmap`, `fetchUserMindmaps`, `UserMindmap`)
- **Visual Engine**: Recursive React Component with `framer-motion` spring animations

---

## 4. Data Models & Schemas

### TypeScript Interfaces: `MindmapNode` & `UserMindmap`
```typescript
export interface MindmapNode {
  id?: string;
  title: string;
  level?: number;
  children?: MindmapNode[];
}

export interface UserMindmap {
  id: string;
  userId: string;
  topic: string;
  rootNode: MindmapNode;
  createdAt: number;
  updatedAt?: number;
}
```

### Sample Mindmap Hierarchy Structure:
```json
{
  "title": "Governor's Discretionary Powers",
  "children": [
    {
      "title": "Constitutional Discretion (Art. 163)",
      "children": [
        { "title": "Reservation of Bill for President (Art. 200)" },
        { "title": "Recommendation of President's Rule (Art. 356)" },
        { "title": "Determining Chief Minister in Hung Assembly" }
      ]
    },
    {
      "title": "Situational Discretion",
      "children": [
        { "title": "Dismissal of Ministry after No-Confidence" },
        { "title": "Dissolution of Legislative Assembly" }
      ]
    },
    {
      "title": "Key Supreme Court Judgments",
      "children": [
        { "title": "S.R. Bommai (1994) — Floor Test Mandatory" },
        { "title": "Nabam Rebia (2016) — Discretion is Narrow" },
        { "title": "Shamsher Singh (1974) — Must Act on Aid & Advice" }
      ]
    },
    {
      "title": "Reform Commissions",
      "children": [
        { "title": "Sarkaria Commission (1988)" },
        { "title": "Punchhi Commission (2010)" },
        { "title": "2nd ARC Recommendations" }
      ]
    }
  ]
}
```

---

## 5. Step-by-Step User Journey

1. **Enter Topic**: Navigate to `/mindmaps`. In the topic input field, type the concept you want to map (e.g., *Inflation Dynamics in India*, *Coastal Regulation Zone (CRZ) Norms*, *Indo-Pacific Geopolitics*).
2. **Generate Visual Map**: Click **Generate Mindmap**. The system parses the topic and renders the interactive node tree within 3–4 seconds.
3. **Interactive Exploration**:
   - The Root concept appears at the center in an amber gradient bubble.
   - Click on child nodes to expand sub-branches or collapse details to declutter the canvas.
4. **Save to Library**: Click **Save Map** to store it in your cloud library for pre-exam revision.
5. **Review Past Mindmaps**: Access the **Saved Mindmaps** drawer at the bottom of the page to reopen previously generated maps instantly.

---

## 6. Visual Revision Strategies for UPSC

> [!TIP]
> **Use for Last 30-Day Revision**: During the final month before Prelims or Mains, reading 500-page textbooks is impossible. Reviewing 50–100 high-yield AI-Mindmaps lets you revise an entire GS paper in under 3 hours.

> [!IMPORTANT]
> **Mains Essay Brainstorming**: When preparing an Essay topic (e.g., *"Technology is a useful servant but a dangerous master"*), generate an AI-Mindmap to brainstorm multi-dimensional arguments (Social, Ethical, Economic, Historical) in under 60 seconds.
