export function getExtractorApiUrl(): string {
  const isBrowser = typeof window !== 'undefined';
  const isLocalBrowser = isBrowser && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  // Case 1: Running in local browser (localhost:3000) -> connect to local backend
  if (isLocalBrowser) {
    return "http://127.0.0.1:8000";
  }

  const isProduction = process.env.NODE_ENV === 'production' || process.env.VERCEL_ENV === 'production' || process.env.K_SERVICE !== undefined;

  // Case 2: Running in local Node dev server (next dev) -> connect to local backend
  if (!isBrowser && !isProduction) {
    return (process.env.EXTRACTOR_API_URL || "http://127.0.0.1:8000").replace(/\/+$/, '');
  }

  // Case 3: Live production (prepassist.in or production server) -> ALWAYS Cloud Run
  let url = (process.env.EXTRACTOR_API_URL || process.env.NEXT_PUBLIC_EXTRACTOR_API_URL || process.env.NEXT_PUBLIC_API_URL || "").trim();
  if (!url || url.includes('127.0.0.1') || url.includes('localhost')) {
    url = "https://prepassist-extractor-848376794933.europe-west1.run.app";
  }

  return url.replace(/\/+$/, '');
}
