const fs = require('fs');
const path = '/Users/praneeth/Desktop/PrepAssist-dashboard/Website/src/app/syllabus/page.tsx';
let content = fs.readFileSync(path, 'utf8');

content = content.replace(
  `           totalPrelimsCount: 0,
           totalMainsCount: 0,
           groupTag: item.groupTag || "#General",
           rawItems: []`,
  `           totalPrelimsCount: 0,
           totalMainsCount: 0,
           totalQuizSeriesCount: 0,
           groupTag: item.groupTag || "#General",
           rawItems: []`
);

content = content.replace(
  `      topicGroups[topicName].totalOccurrences += (item.totalOccurrences || 1);
      topicGroups[topicName].totalPrelimsCount += (item.totalPrelimsCount || 0);
      topicGroups[topicName].totalMainsCount += (item.totalMainsCount || 0);
      topicGroups[topicName].rawItems!.push(item);
    });`,
  `      topicGroups[topicName].totalOccurrences += (item.totalOccurrences || 0);
      topicGroups[topicName].totalPrelimsCount += (item.totalPrelimsCount || 0);
      topicGroups[topicName].totalMainsCount += (item.totalMainsCount || 0);
      topicGroups[topicName].totalQuizSeriesCount = (topicGroups[topicName].totalQuizSeriesCount || 0) + (item.totalQuizSeriesCount || 0);
      topicGroups[topicName].rawItems!.push(item);
    });`
);

content = content.replace(
  `      const available = Math.max(
        topicSolved,
        topicItem.totalOccurrences ||
          (topicItem.totalPrelimsCount || 0) + (topicItem.totalMainsCount || 0) ||
          1,
      );`,
  `      const available = Math.max(
        topicSolved,
        (topicItem.totalOccurrences || 0) + 
          (topicItem.totalPrelimsCount || 0) + 
          (topicItem.totalMainsCount || 0) + 
          (topicItem.totalQuizSeriesCount || 0) || 1
      );`
);

fs.writeFileSync(path, content, 'utf8');
console.log("Updated page.tsx calculations");
