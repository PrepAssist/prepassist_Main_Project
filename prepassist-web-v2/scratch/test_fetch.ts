import { fetchAffairsByDate } from './src/lib/currentAffairs';
async function run() {
  const data = await fetchAffairsByDate("2025-06-01");
  console.log("Data length:", data.length);
}
run().catch(console.error);
