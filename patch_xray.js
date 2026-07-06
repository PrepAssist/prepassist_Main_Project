const fs = require('fs');
const path = '/Users/praneeth/Desktop/prepassist/Website/src/app/xray-reader/[subject]/page.tsx';
let content = fs.readFileSync(path, 'utf8');

if (!content.includes('simulatedProgress')) {
    content = content.replace(
        'const [loading, setLoading] = useState(false);',
        'const [loading, setLoading] = useState(false);\n  const [simulatedProgress, setSimulatedProgress] = useState(0);'
    );
    
    // In handleFileUpload, set interval
    content = content.replace(
        'setLoading(true);',
        'setLoading(true);\n    setSimulatedProgress(0);\n    const progressInterval = setInterval(() => {\n      setSimulatedProgress(prev => {\n        const remaining = 95 - prev;\n        return prev + remaining * 0.1;\n      });\n    }, 500);\n    // @ts-ignore\n    window.xrayProgressInterval = progressInterval;'
    );
    
    // On success
    content = content.replace(
        'setLoading(false);',
        'clearInterval(window.xrayProgressInterval);\n      setSimulatedProgress(100);\n      setTimeout(() => setLoading(false), 500);'
    );
    
    // On error catch block
    content = content.replace(
        /setLoading\(false\);/g,
        'clearInterval(window.xrayProgressInterval);\n      setLoading(false);'
    );
    
    // UI update
    const uiOld = '<Loader2 className="w-12 h-12 text-[#6366F1] animate-spin" />';
    const uiNew = `<div className="w-full max-w-md bg-[#6366F1]/20 h-4 rounded-full overflow-hidden mb-6 border border-[#6366F1]/30">
                     <div className="bg-[#6366F1] h-full transition-all duration-300 ease-out flex items-center justify-end px-2" style={{ width: \`\${Math.max(5, simulatedProgress)}%\` }}>
                         <span className="text-[10px] font-black text-white">{Math.round(simulatedProgress)}%</span>
                     </div>
                 </div>`;
                 
    if(content.includes(uiOld)) {
        content = content.replace(uiOld, uiNew);
    } else {
        // Find alternative loading UI
        content = content.replace(
            '<p className="mt-4 text-[#6366F1] font-bold">',
            uiNew + '\n            <p className="mt-4 text-[#6366F1] font-bold">'
        );
    }
    
    fs.writeFileSync(path, content, 'utf8');
    console.log("Patched xray");
} else {
    console.log("Already patched xray");
}
