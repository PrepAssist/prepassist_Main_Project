import { generateUPSCIdentity } from '../src/lib/ai/google-embeddings.js';
async function test() {
   const emb = await generateUPSCIdentity("hello world");
   console.log("dim:", emb.length);
}
test();
