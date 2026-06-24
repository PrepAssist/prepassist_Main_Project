const fs = require('fs');
const env = fs.readFileSync('.env.local', 'utf8');
const orMatch = env.match(/OPENROUTER_API_KEY=(.*)/);

const prompt = `
         You are a UPSC Metadata Architect. Your task is to verify if potential updates are TRULY related to a study note using a flexible Metadata Array strategy.
         
         ### STUDY NOTE (Master Metadata):
         Title: upsc_core_foundations_guide
         Content: The UPSC Core Foundations Guide teaches the essentials of constitutional framework, polity, and history. It explains how to approach current affairs and how to integrate dynamic updates into core subjects.
         
         ### CANDIDATE UPDATES (Metadata Pool):
         [ID: 0] upsc_raw_data_matching_guide
         Source/Tags: Personal Vault
         Content: The Raw Data Matching Guide shows how raw inputs like daily newspapers and unorganized notes should be ingested into the cloud vault and mapped to corresponding syllabus nodes.
         
         ### FLEXIBLE MATCHING PROTOCOL (75% RELEVANCE):
         1. **Multi-Category Mapping**: Check for overlaps in the metadata array.
         2. **Broad-to-Specific Bridge**: Allow flexible subject mapping but only if specific content overlap is 75% or higher.
         3. **Snippet Synthesis**: Extract ONLY the specific 1-3 sentences that represent the updated data or factual point.
         4. **Source Verification**: Ensure the source is correctly identified.
         
         OUTPUT ONLY A VALID JSON ARRAY. Format: [{"id": 0, "snippet": "Specific metadata-aligned data point..."}]
`;

fetch('https://openrouter.ai/api/v1/chat/completions', {
   method: 'POST',
   headers: { 'Authorization': 'Bearer ' + orMatch[1].trim(), 'Content-Type': 'application/json' },
   body: JSON.stringify({ model: 'openai/gpt-4o-mini', messages: [{role: 'user', content: prompt}], temperature: 0.1 })
}).then(r => r.json()).then(d => console.log('AI Reply:', d.choices[0].message.content)).catch(console.error);
