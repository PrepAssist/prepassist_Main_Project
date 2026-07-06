const fs = require('fs');
const path = '/Users/praneeth/Desktop/prepassist/Website/src/app/evaluate/page.tsx';
let content = fs.readFileSync(path, 'utf8');

if (!content.includes('simulatedProgress')) {
    content = content.replace(
        'const [isEvaluating, setIsEvaluating] = useState(false);',
        'const [isEvaluating, setIsEvaluating] = useState(false);\n  const [simulatedProgress, setSimulatedProgress] = useState(0);'
    );
    
    // In handleEvaluate, set interval
    content = content.replace(
        'setIsEvaluating(true);',
        'setIsEvaluating(true);\n    setSimulatedProgress(0);\n    const progressInterval = setInterval(() => {\n      setSimulatedProgress(prev => {\n        const remaining = 95 - prev;\n        return prev + remaining * 0.1;\n      });\n    }, 500);\n    // @ts-ignore\n    window.evalProgressInterval = progressInterval;'
    );
    
    // On success / error
    content = content.replace(
        'setIsEvaluating(false);',
        'clearInterval(window.evalProgressInterval);\n      setSimulatedProgress(100);\n      setTimeout(() => setIsEvaluating(false), 500);'
    );
    
    // There might be multiple setIsEvaluating(false) in catch
    content = content.replace(
        /setIsEvaluating\(false\);/g,
        'clearInterval(window.evalProgressInterval);\n      setIsEvaluating(false);'
    );
    
    // Add progress bar UI
    const uiOld = '<div className="w-32 h-32 rounded-full border-[4px] border-[#F97316]/20 border-t-[#F97316] animate-spin mb-8 shadow-md" />';
    const uiNew = `<div className="w-full max-w-md bg-[#F97316]/20 h-4 rounded-full overflow-hidden mb-8 border border-[#F97316]/30">
                    <div className="bg-[#F97316] h-full transition-all duration-300 ease-out flex items-center justify-end px-2" style={{ width: \`\${Math.max(5, simulatedProgress)}%\` }}>
                       <span className="text-[10px] font-black text-white">{Math.round(simulatedProgress)}%</span>
                    </div>
                </div>`;
    content = content.replace(uiOld, uiNew);
    
    fs.writeFileSync(path, content, 'utf8');
    console.log("Patched evaluate");
} else {
    console.log("Already patched");
}
