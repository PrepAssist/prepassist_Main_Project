export function getExtractorApiUrl(): string {
  let url = (process.env.EXTRACTOR_API_URL || process.env.NEXT_PUBLIC_EXTRACTOR_API_URL || process.env.NEXT_PUBLIC_API_URL || '').trim();
  if (!url || url.includes('127.0.0.1') || url.includes('localhost')) {
    url = 'https://prepassist-extractor-848376794933.asia-south1.run.app';
  }
  return url.replace(/\/+$/, '');
}
