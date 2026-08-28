const fs = require('fs');
const path = '/Users/praneeth/Desktop/PrepAssist-dashboard/Website/src/app/syllabus/page.tsx';
let content = fs.readFileSync(path, 'utf8');

const oldMapping = `        const mapped: KeywordItem[] = firestoreKws.map((k) => ({
          id: k.id,
          name: k.keyword,
          topic: k.category || "Extracted",
          paper: (k.paper as any) || "General",
          category: k.category || "General",
          totalOccurrences:
            k.totalOccurrences ||
            (k.totalPrelimsCount || 0) + (k.totalMainsCount || 0) ||
            1,
          totalPrelimsCount: k.totalPrelimsCount || 0,
          totalMainsCount: k.totalMainsCount || 0,
          isHighYield: k.isHighYield,
        }));`;

const newMapping = `        const mapped: KeywordItem[] = firestoreKws.map((k) => ({
          id: k.id,
          name: k.keyword,
          topic: (k as any).topic || k.category || "Extracted",
          paper: (k.paper as any) || "General",
          category: k.category || "General",
          totalOccurrences:
            k.totalOccurrences ||
            (k.totalPrelimsCount || 0) + (k.totalMainsCount || 0) ||
            1,
          totalPrelimsCount: k.totalPrelimsCount || 0,
          totalMainsCount: k.totalMainsCount || 0,
          totalQuizSeriesCount: (k as any).totalQuizSeriesCount || 0,
          groupTag: (k as any).groupTag || undefined,
          isHighYield: k.isHighYield,
        }));`;

if (content.includes(oldMapping)) {
  content = content.replace(oldMapping, newMapping);
  fs.writeFileSync(path, content, 'utf8');
  console.log("Updated mapping logic successfully!");
} else {
  console.log("Could not find the mapping logic");
}
