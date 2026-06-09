require('dotenv').config({path: '.env.local'});
const { Pinecone } = require("@pinecone-database/pinecone");

async function test() {
  const pc = new Pinecone({ apiKey: process.env.PINECONE_API_KEY });
  const desc = await pc.describeIndex('current-affairs');
  console.log("current-affairs dim:", desc.dimension);
}
test();
