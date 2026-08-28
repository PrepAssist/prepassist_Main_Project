const fs = require('fs');
const path = '/Users/praneeth/Desktop/PrepAssist-dashboard/Website/src/app/syllabus/page.tsx';
let content = fs.readFileSync(path, 'utf8');

const oldLogic = `      const words = item.name.trim().split(/\\s+/);
      const stopWords = new Set(["the", "a", "an", "in", "on", "of", "for", "to", "with", "and", "is", "are", "&", "vs"]);
      let firstWord = words.find(w => !stopWords.has(w.toLowerCase().replace(/[^a-z0-9]/g, ''))) || words[0] || item.name;
      let topicName = firstWord.charAt(0).toUpperCase() + firstWord.slice(1).toLowerCase();
      topicName = topicName.replace(/[^a-zA-Z0-9-]/g, '');
      if (!topicName) topicName = "Other";`;

const newLogic = `      let topicName = item.topic || item.name;`;

if (content.includes(oldLogic)) {
  content = content.replace(oldLogic, newLogic);
  fs.writeFileSync(path, content, 'utf8');
  console.log("Updated page.tsx to use item.topic directly from the database.");
} else {
  console.log("Could not find the lexical clustering logic in page.tsx.");
}
