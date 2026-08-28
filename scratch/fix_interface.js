const fs = require('fs');
const path = '/Users/praneeth/Desktop/PrepAssist-dashboard/Website/src/app/syllabus/page.tsx';
let content = fs.readFileSync(path, 'utf8');

const oldInterface = `interface KeywordItem {
  id: string;
  name: string;
  topic?: string;
  paper?: "GS1" | "GS2" | "GS3" | "GS4" | "General";
  category?: string;
  totalOccurrences: number; // total available questions (e.g. 40)
  totalPrelimsCount: number; // total in Prelims Bank
  totalMainsCount: number; // total in Mains Bank
  isHighYield?: boolean;
  groupTag?: string;
  rawItems?: KeywordItem[];
}`;

const newInterface = `interface KeywordItem {
  id: string;
  name: string;
  topic?: string;
  paper?: "GS1" | "GS2" | "GS3" | "GS4" | "General";
  category?: string;
  totalOccurrences: number; // total available questions (e.g. 40)
  totalPrelimsCount: number; // total in Prelims Bank
  totalMainsCount: number; // total in Mains Bank
  totalQuizSeriesCount?: number;
  isHighYield?: boolean;
  groupTag?: string;
  rawItems?: KeywordItem[];
}`;

if (content.includes(oldInterface)) {
  content = content.replace(oldInterface, newInterface);
  fs.writeFileSync(path, content, 'utf8');
  console.log("Updated KeywordItem interface");
} else {
  console.log("Could not find KeywordItem interface");
}
