const fs = require('fs');
const path = '/Users/praneeth/Desktop/prepassist/Website/src/app/api/xray-process-file/route.ts';
let content = fs.readFileSync(path, 'utf8');

content = content.replace(
    "console.error('X-Ray File API Error:', error);",
    "console.error('X-Ray File API Error:', error); require('fs').writeFileSync('/Users/praneeth/Desktop/prepassist/Website/proxy_error.txt', error.stack || error.toString());"
);

fs.writeFileSync(path, content, 'utf8');
