import { generateUPSCIdentity } from './src/lib/ai/google-embeddings';

async function test() {
  try {
    const vector = await generateUPSCIdentity("Hello World");
    console.log("Vector length:", vector.length);
  } catch (e) {
    console.log("Error generating vector:", e.message);
  }
}
test();
