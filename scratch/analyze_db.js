const admin = require("firebase-admin");
const serviceAccount = require("./gcp-key.json");
admin.initializeApp({
  credential: admin.credential.cert(serviceAccount)
});
const db = admin.firestore();
db.collection("upsc_keywords").get().then(snap => {
  let occ = 0;
  let items = [];
  snap.docs.forEach(d => {
    const data = d.data();
    items.push({
      id: d.id,
      kw: data.keyword,
      occ: data.totalOccurrences || ((data.totalPrelimsCount || 0) + (data.totalMainsCount || 0)) || 1
    });
  });
  
  // Lexical clustering rules
  const topics = {};
  items.forEach(item => {
    const words = item.kw.trim().split(/\s+/);
    const stopWords = new Set(["the", "a", "an", "in", "on", "of", "for", "to", "with", "and", "is", "are", "&", "vs"]);
    let topicName = "";
    
    // Custom logic to split "Article"
    if (words[0] === "Article" && words[1]) {
      topicName = words[0] + " " + words[1].replace(/[^a-zA-Z0-9-]/g, '');
    } else {
      let firstWord = words.find(w => !stopWords.has(w.toLowerCase().replace(/[^a-z0-9]/g, ''))) || words[0] || item.kw;
      topicName = firstWord.charAt(0).toUpperCase() + firstWord.slice(1).toLowerCase();
      topicName = topicName.replace(/[^a-zA-Z0-9-]/g, '');
    }
    if (!topicName) topicName = "Other";
    
    if (!topics[topicName]) topics[topicName] = { occ: 0, count: 0 };
    topics[topicName].occ += item.occ;
    topics[topicName].count++;
  });
  
  const entries = Object.entries(topics).sort((a,b) => b[1].occ - a[1].occ);
  console.log("Topics > 500:");
  entries.filter(e => e[1].occ > 500).forEach(e => console.log(e[0], e[1].occ));
  
  console.log("\nTopics == 1 occ:");
  const ones = entries.filter(e => e[1].occ === 1);
  console.log("Count of topics with 1 occurrence:", ones.length);
});
