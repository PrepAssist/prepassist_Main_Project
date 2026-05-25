import { QdrantClient } from '@qdrant/js-client-rest';

const url = process.env.QDRANT_URL;
const apiKey = process.env.QDRANT_API_KEY;

if (!url || !apiKey) {
  console.warn("Qdrant credentials missing. Vector search will be disabled.");
}

export const qdrant = new QdrantClient({
    url: url || '',
    apiKey: apiKey || '',
});

/**
 * Ensures a collection exists in Qdrant with the specified vector dimensions.
 * Optimized for OpenAI/Google embeddings (typically 1536 or 3072).
 */
export const ensureCollection = async (collectionName: string, vectorSize: number = 3072) => {
    try {
        const collections = await qdrant.getCollections();
        const exists = collections.collections.some((c) => c.name === collectionName);
        
        if (exists) {
            // Check if dimensions match
            const info = await qdrant.getCollection(collectionName);
            const currentSize = (info.config.params.vectors as any)?.size;
            
            if (currentSize !== vectorSize) {
                console.warn(`Dimension Mismatch for ${collectionName}: Current ${currentSize}d, Requested ${vectorSize}d. Recreating...`);
                await qdrant.deleteCollection(collectionName);
                await qdrant.createCollection(collectionName, {
                    vectors: {
                        size: vectorSize,
                        distance: 'Cosine',
                    },
                });
            }
        } else {
            console.log(`Creating Qdrant Collection: ${collectionName} (${vectorSize}d)...`);
            await qdrant.createCollection(collectionName, {
                vectors: {
                    size: vectorSize,
                    distance: 'Cosine',
                },
            });
        }
    } catch (error) {
        console.error(`Qdrant Collection Error [${collectionName}]:`, error);
    }
};
