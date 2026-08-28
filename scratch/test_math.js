const admin = require("firebase-admin");
const serviceAccount = require("../gcp-key.json");
admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore();
db.collection("upsc_keywords").where("groupTag", "==", "#Polity_73rdAmendment").get().then(snap => {
  const firestoreKws = snap.docs.map(d => ({id: d.id, ...d.data()}));
  
  const mapped = firestoreKws.map((k) => ({
    id: k.id,
    name: k.keyword,
    topic: k.topic || k.category || "Extracted",
    paper: k.paper || "General",
    category: k.category || "General",
    totalOccurrences: k.totalOccurrences || (k.totalPrelimsCount || 0) + (k.totalMainsCount || 0) || 1,
    totalPrelimsCount: k.totalPrelimsCount || 0,
    totalMainsCount: k.totalMainsCount || 0,
    totalQuizSeriesCount: k.totalQuizSeriesCount || 0,
    groupTag: k.groupTag || undefined,
  }));

  const topicGroups = {};
  mapped.forEach((item) => {
    let topicName = item.topic || item.name;
    if (!topicGroups[topicName]) {
      topicGroups[topicName] = {
         id: "topic-" + topicName,
         name: topicName,
         totalOccurrences: 0,
         totalPrelimsCount: 0,
         totalMainsCount: 0,
         totalQuizSeriesCount: 0,
         groupTag: item.groupTag || "#General",
         rawItems: []
      };
    }
    topicGroups[topicName].totalOccurrences += (item.totalOccurrences || 0);
    topicGroups[topicName].totalPrelimsCount += (item.totalPrelimsCount || 0);
    topicGroups[topicName].totalMainsCount += (item.totalMainsCount || 0);
    topicGroups[topicName].totalQuizSeriesCount = (topicGroups[topicName].totalQuizSeriesCount || 0) + (item.totalQuizSeriesCount || 0);
    topicGroups[topicName].rawItems.push(item);
  });

  const groups = {};
  Object.values(topicGroups).forEach((topicItem) => {
    let groupName = topicItem.groupTag || "Other";
    if (!groups[groupName]) {
      groups[groupName] = {
        id: groupName, name: groupName, items: [], totalAvailable: 0
      };
    }
    groups[groupName].items.push(topicItem);

    const available = Math.max(
      0,
      (topicItem.totalOccurrences || 0) + 
        (topicItem.totalPrelimsCount || 0) + 
        (topicItem.totalMainsCount || 0) + 
        (topicItem.totalQuizSeriesCount || 0) || 1
    );
    groups[groupName].totalAvailable += available;
  });

  console.log("Groups:", groups);
});
