const { marked } = require('marked');
const result = marked.parse('hello');
console.log("RESULT TYPE:", typeof result);
if (typeof result === 'object') console.log("IS PROMISE?", result instanceof Promise);
