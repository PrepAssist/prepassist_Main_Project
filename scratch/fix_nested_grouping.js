const fs = require('fs');
const path = '/Users/praneeth/Desktop/PrepAssist-dashboard/Website/src/app/syllabus/page.tsx';
let content = fs.readFileSync(path, 'utf8');

// 1. Add rawItems to KeywordItem interface
if (!content.includes('rawItems?: KeywordItem[]')) {
  content = content.replace(
    '  groupTag?: string;\n}',
    '  groupTag?: string;\n  rawItems?: KeywordItem[];\n}'
  );
}

// 2. Rewrite groupedKeywords useMemo
const groupUseMemoRegex = /const groupedKeywords = useMemo\(\(\) => \{[\s\S]*?\}, \[filteredKeywords, userAttendance\]\);/;

const newGroupUseMemo = `const groupedKeywords = useMemo(() => {
    // 1. Group raw keywords by Lexical Topic first
    const topicGroups: Record<string, KeywordItem> = {};
    
    filteredKeywords.forEach((item: KeywordItem) => {
      const words = item.name.trim().split(/\\s+/);
      const stopWords = new Set(["the", "a", "an", "in", "on", "of", "for", "to", "with", "and", "is", "are", "&", "vs"]);
      let firstWord = words.find(w => !stopWords.has(w.toLowerCase().replace(/[^a-z0-9]/g, ''))) || words[0] || item.name;
      let topicName = firstWord.charAt(0).toUpperCase() + firstWord.slice(1).toLowerCase();
      topicName = topicName.replace(/[^a-zA-Z0-9-]/g, '');
      if (!topicName) topicName = "Other";

      if (!topicGroups[topicName]) {
        topicGroups[topicName] = {
           id: "topic-" + topicName,
           name: topicName,
           paper: item.paper,
           category: item.category,
           totalOccurrences: 0,
           totalPrelimsCount: 0,
           totalMainsCount: 0,
           groupTag: item.groupTag || "#General",
           rawItems: []
        };
      }
      
      topicGroups[topicName].totalOccurrences += (item.totalOccurrences || 1);
      topicGroups[topicName].totalPrelimsCount += (item.totalPrelimsCount || 0);
      topicGroups[topicName].totalMainsCount += (item.totalMainsCount || 0);
      topicGroups[topicName].rawItems!.push(item);
    });

    // 2. Group these Topics into Accordions by groupTag
    const groups: Record<string, KeywordGroup> = {};

    Object.values(topicGroups).forEach((topicItem: KeywordItem) => {
      let groupName = topicItem.groupTag || "Other";
      if (!groupName.startsWith('#') && topicItem.groupTag) {
        groupName = '#' + groupName;
      }

      if (!groups[groupName]) {
        groups[groupName] = {
          id: groupName,
          name: groupName,
          items: [],
          totalSolved: 0,
          totalAvailable: 0,
          isAttempted: false,
          paper: topicItem.paper || "General",
        };
      }

      groups[groupName].items.push(topicItem);

      // Compute topic solved stats
      let topicSolved = 0;
      topicItem.rawItems!.forEach(rawItem => {
        const stats = userAttendance[rawItem.id] || {
          prelimsAttended: 0,
          quizSeriesAttended: 0,
        };
        const solved =
          (stats.prelimsUnlimitedAttended || stats.prelimsAttended || 0) +
          (stats.aiPrelimsAttended || 0) +
          (stats.quizSeriesAttended || 0) +
          (stats.mainsAttended || 0);
        topicSolved += solved;
      });

      const available = Math.max(
        topicSolved,
        topicItem.totalOccurrences ||
          (topicItem.totalPrelimsCount || 0) + (topicItem.totalMainsCount || 0) ||
          1,
      );

      groups[groupName].totalSolved += topicSolved;
      groups[groupName].totalAvailable += available;
      if (topicSolved > 0) groups[groupName].isAttempted = true;
    });

    return Object.values(groups).sort(
      (a, b) => b.totalAvailable - a.totalAvailable,
    );
  }, [filteredKeywords, userAttendance]);`;

content = content.replace(groupUseMemoRegex, newGroupUseMemo);

// 3. Rewrite stats calculation in the right panel
const statsRegex = /const selectedStats = selectedKeyword[\s\S]*?const mainsCount = selectedStats \? \(selectedStats\.mainsAttended \?\? 0\) : 0;/;

const newStatsCalc = `  let prelimsUnlimitedCount = 0;
  let aiPrelimsCount = 0;
  let quizSeriesCount = 0;
  let mainsCount = 0;

  if (selectedKeyword) {
    if (selectedKeyword.rawItems && selectedKeyword.rawItems.length > 0) {
      selectedKeyword.rawItems.forEach(rawItem => {
        const st = userAttendance[rawItem.id] || {};
        prelimsUnlimitedCount += (st.prelimsUnlimitedAttended ?? st.prelimsAttended ?? 0);
        aiPrelimsCount += (st.aiPrelimsAttended ?? 0);
        quizSeriesCount += (st.quizSeriesAttended ?? 0);
        mainsCount += (st.mainsAttended ?? 0);
      });
    } else {
      const st = userAttendance[selectedKeyword.id] || {};
      prelimsUnlimitedCount = (st.prelimsUnlimitedAttended ?? st.prelimsAttended ?? 0);
      aiPrelimsCount = (st.aiPrelimsAttended ?? 0);
      quizSeriesCount = (st.quizSeriesAttended ?? 0);
      mainsCount = (st.mainsAttended ?? 0);
    }
  }`;

content = content.replace(statsRegex, newStatsCalc);

// 4. Update the accordion inner loop to calculate topicSolved using rawItems
const accordionLoopRegex = /const stats = userAttendance\[item\.id\] \|\| \{[\s\S]*?const colors = getPaperColorClasses\(item\.paper\);/g;

const newAccordionLoop = `let totalSolved = 0;
                              if (item.rawItems) {
                                item.rawItems.forEach(rawItem => {
                                  const stats = userAttendance[rawItem.id] || {};
                                  totalSolved += (stats.prelimsUnlimitedAttended || stats.prelimsAttended || 0) + (stats.aiPrelimsAttended || 0) + (stats.quizSeriesAttended || 0) + (stats.mainsAttended || 0);
                                });
                              } else {
                                const stats = userAttendance[item.id] || {};
                                totalSolved = (stats.prelimsUnlimitedAttended || stats.prelimsAttended || 0) + (stats.aiPrelimsAttended || 0) + (stats.quizSeriesAttended || 0) + (stats.mainsAttended || 0);
                              }
                              
                              const totalAvailable = Math.max(totalSolved, (item.totalOccurrences || ((item.totalPrelimsCount || 0) + (item.totalMainsCount || 0)) || 1));
                              const isAttempted = totalSolved > 0;
                              const isSelected = selectedKeyword?.id === item.id;
                              const colors = getPaperColorClasses(item.paper);`;

content = content.replace(accordionLoopRegex, newAccordionLoop);

fs.writeFileSync(path, content, 'utf8');
console.log("Successfully nested grouping logic!");
