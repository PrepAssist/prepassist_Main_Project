import * as dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { generateUPSCIdentity } from '../src/lib/ai/google-embeddings';

async function test() {
   const emb = await generateUPSCIdentity("hello world");
   console.log("dim:", emb.length);
}
test();
