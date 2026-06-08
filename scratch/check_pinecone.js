require('dotenv').config({ path: '.env.local' });
const { Pinecone } = require('@pinecone-database/pinecone');

async function check() {
  const apiKey = process.env.PINECONE_API_KEY;
  if (!apiKey) {
    console.error("PINECONE_API_KEY is missing in .env.local");
    return;
  }

  const pc = new Pinecone({ apiKey });
  
  const indexes = ['current-affairs', 'knowledge-base', 'cloud-vault', 'reference-materials'];
  
  for (const idxName of indexes) {
    try {
      const index = pc.index(idxName);
      const stats = await index.describeIndexStats();
      console.log(`Index: ${idxName}`);
      console.log(`  Total record count: ${stats.totalRecordCount}`);
      console.log(`  Dimensions: ${stats.dimension}`);
      if (stats.namespaces) {
        console.log(`  Namespaces:`, JSON.stringify(stats.namespaces, null, 2));
      }
    } catch(e) {
      console.log(`Index: ${idxName} - Describe error: ${e.message}`);
    }
  }
}

check().catch(console.error);
