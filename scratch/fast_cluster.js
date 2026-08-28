const admin = require("firebase-admin");
const serviceAccount = require("../gcp-key.json");
admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore();

async function run() {
  const snap = await db.collection("upsc_keywords").get();
  const items = [];
  snap.docs.forEach(d => {
    const data = d.data();
    let occ = (data.totalOccurrences || 0) + (data.totalPrelimsCount || 0) + (data.totalMainsCount || 0) + (data.totalQuizSeriesCount || 0);
    items.push({ id: d.id, kw: data.keyword, occ, cat: data.category || "General" });
  });

  // Sort alphabetically so similar keywords are adjacent
  items.sort((a,b) => a.kw.localeCompare(b.kw));

  const updates = [];
  let currentGroupTag = "";
  let currentGroupWeight = 0;
  let groupIndex = 1;
  
  // A helper to generate a nice tag from the first item in the group
  const makeTag = (kw) => {
    const words = kw.replace(/[^a-zA-Z0-9\s]/g, '').split(/\s+/).filter(w=>w.length>3);
    if(words.length === 0) return "#" + kw.replace(/[^a-zA-Z0-9]/g, '');
    let tag = words.slice(0, 2).map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join('');
    return "#" + tag;
  };

  items.forEach((item, index) => {
    if (currentGroupWeight > 350 || !currentGroupTag) {
       currentGroupTag = makeTag(item.kw);
       // If the tag already exists or is too generic, append something to make it unique-ish
       // Actually, it's fine if multiple chunks get similar names, but we want distinct accordion headers.
       // So we ensure it's distinct by appending a suffix if needed. (Wait, let's just use the Category + some thematic word).
       currentGroupTag = "#" + item.cat.replace(/[^a-zA-Z0-9]/g, '') + "_" + makeTag(item.kw).substring(1);
       currentGroupWeight = 0;
    }
    
    // SubTopic: just use the first 2 words of the keyword
    let words = item.kw.replace(/[^a-zA-Z0-9\s-]/g, '').split(/\s+/);
    let subTopic = words.slice(0, 2).join(' ');
    
    updates.push({ id: item.id, groupTag: currentGroupTag, topic: subTopic });
    currentGroupWeight += item.occ;
  });

  console.log(`Writing ${updates.length} updates to Firestore...`);
  const batch = db.batch();
  updates.forEach(u => {
    const ref = db.collection("upsc_keywords").doc(u.id);
    batch.update(ref, { groupTag: u.groupTag, topic: u.topic });
  });
  await batch.commit();
  console.log("Done!");
}
run();
