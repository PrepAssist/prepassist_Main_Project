const path = require('path');
const fs = require('fs');

async function test() {
  console.log('Testing pdf-parse import...');
  try {
    const PDFParseModule = require('pdf-parse');
    console.log('Import successful!');
    console.log('PDFParseModule keys:', Object.keys(PDFParseModule));
    
    // Test creating an instance with empty buffer
    const { PDFParse } = PDFParseModule;
    console.log('Attempting to instantiate PDFParse...');
    const parser = new PDFParse({ data: Buffer.from([]) });
    console.log('Instantiation successful!');
  } catch (err) {
    console.error('Error during pdf-parse execution:', err);
  }
}

test();
