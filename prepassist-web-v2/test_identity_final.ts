require('dotenv').config({path: '.env.local'});
import { generateUPSCIdentity } from './src/lib/ai/google-embeddings';

async function test() {
  try {
    console.log("Testing Google API with updated credits...");
    const vector = await generateUPSCIdentity("The Supreme Court of India is the highest judicial forum.");
    console.log("SUCCESS! Vector length generated:", vector.length);
    if (vector.length === 3072) {
      console.log("Dimension is 3072, perfectly matching Pinecone!");
    } else {
      console.log("Warning: Dimension mismatch. Got", vector.length);
    }
  } catch (e: any) {
    console.error("Failed:", e.message);
  }
}
test();
