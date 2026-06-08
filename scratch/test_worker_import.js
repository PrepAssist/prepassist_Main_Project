try {
  console.log('Attempting to import from pdf-parse/worker and pdf-parse...');
  const { CanvasFactory } = require('pdf-parse/worker');
  const { PDFParse } = require('pdf-parse');
  
  console.log('Imports successful!');
  console.log('CanvasFactory:', typeof CanvasFactory);
  console.log('PDFParse:', typeof PDFParse);
  
  const parser = new PDFParse({ data: Buffer.from([]), CanvasFactory });
  console.log('Parser instantiated successfully with CanvasFactory!');
} catch (err) {
  console.error('Test failed:', err);
}
