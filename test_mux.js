require('dotenv').config({ path: '.env.local' });
const Mux = require('@mux/mux-node');
async function run() {
  const mux = new Mux({
    tokenId: process.env.MUX_TOKEN_ID,
    tokenSecret: process.env.MUX_TOKEN_SECRET,
  });
  console.log("Creating upload...");
  const upload = await mux.video.uploads.create({
    new_asset_settings: { playback_policy: ["public"] },
    cors_origin: "*",
  });
  console.log("Upload URL:", upload.url);
  console.log("Upload ID:", upload.id);
}
run().catch(console.error);
