const fs = require('fs');
const c = fs.readFileSync('functions/index.js', 'utf8');
const m = c.match(/exports\.\w+/g);
console.log('Local exports:', m);
