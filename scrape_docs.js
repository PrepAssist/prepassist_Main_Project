const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({ headless: 'new' });
  const page = await browser.newPage();
  await page.goto('https://www.leadnest.ai/documentation/api-reference', { waitUntil: 'networkidle0' });
  
  // Extract all text content from the main article/body area
  const content = await page.evaluate(() => {
    // try to find the main content div, otherwise body
    const main = document.querySelector('main') || document.querySelector('.docs-content') || document.body;
    return main.innerText;
  });
  
  console.log(content.substring(0, 5000));
  await browser.close();
})();
