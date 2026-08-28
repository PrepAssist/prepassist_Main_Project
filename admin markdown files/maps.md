# Curriculum Maps CMS — Admin Documentation

## 1. Overview & Scope
The **Curriculum Maps CMS** (`/admin/maps`) is the relational ontology and cartographic graph management console for PrepAssist AI. UPSC Civil Services preparation requires cross-disciplinary mastery—understanding how physical geography (e.g., *River Drainage Systems*) connects to economic geography (*Dam Projects & Agriculture*), environmental conservation (*Ramsar Wetlands & National Parks*), and constitutional governance (*Inter-State River Water Disputes under Article 262*).

Curriculum Maps visualizes and curates these multi-node conceptual relationships.

---

## 2. Core Capabilities & Feature Matrix

| Feature | Description | Operational Scope |
|---|---|---|
| **Semantic Graph Mapping** | Visualizes interconnected relationships between static syllabus nodes and dynamic topics. | Relational ontology engine |
| **Geography & Cartographic Indexing** | Catalogs national parks, mountain passes, straits, and historical sites with GIS tags. | Map marker taxonomy |
| **Cross-Disciplinary Linkages** | Binds GS-1 Geography concepts directly to GS-2 Inter-State laws and GS-3 Ecology policies. | Dual-node relationship mapper |
| **Taxonomy Maintenance** | Curates parent-child syllabus hierarchies across GS Papers 1 through 4. | Global taxonomy framework |

---

## 3. Conceptual Knowledge Graph Blueprint

```mermaid
graph TD
    GeoRoot[Geography: Peninsular River Systems] --> Topic1[Cauvery River Basin]
    
    Topic1 -->|Ecological Dimension| EcoNode[Nilgiri Biosphere Reserve & Eco-Sensitive Zones]
    Topic1 -->|Constitutional Dimension| LegalNode[Article 262: Inter-State River Water Disputes Act 1956]
    Topic1 -->|Agricultural Dimension| AgriNode[Delta Rice Cropping & Irrigation Distress]
    Topic1 -->|Current Affairs Link| CurrentNode[Cauvery Water Management Authority Orders]

    LegalNode --> GS2[GS-2: Federal Friction Points]
    EcoNode --> GS3[GS-3: Biodiversity Conservation]
    AgriNode --> GS3_2[GS-3: Agriculture & Water Security]
```

---

## 4. Admin Management Guidelines

> [!TIP]
> **Static-to-Dynamic Node Linking**: Whenever adding a new geography node, ensure it is linked to at least one constitutional provision or government body to reinforce student answer framing in Mains.

> [!IMPORTANT]
> **Cartographic Accuracy**: Verify latitude/longitude coordinates and state boundaries against the official Survey of India maps before committing GIS nodes to the database.
