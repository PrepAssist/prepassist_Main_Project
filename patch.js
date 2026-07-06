const fs = require('fs');

function fixRoute(filepath) {
    if (!fs.existsSync(filepath)) return;
    let content = fs.readFileSync(filepath, 'utf8');
    
    // Replace the pythonFormData creation with arrayBuffer -> Blob approach
    const searchStr = `
    const pythonFormData = new FormData();
    pythonFormData.append("file", file);`;
    
    const replaceStr = `
    const arrayBuffer = await file.arrayBuffer();
    const blob = new Blob([arrayBuffer], { type: file.type });
    const pythonFormData = new FormData();
    pythonFormData.append("file", blob, file.name);`;
    
    content = content.replace(searchStr, replaceStr);
    fs.writeFileSync(filepath, content, 'utf8');
}

fixRoute('/Users/praneeth/Desktop/prepassist/Website/src/app/api/xray-process-file/route.ts');
fixRoute('/Users/praneeth/Desktop/prepassist/Website/src/app/api/admin/xray-pdf-parse/route.ts');
fixRoute('/Users/praneeth/Desktop/prepassist/Website/src/app/api/admin/xray-image-parse/route.ts');
