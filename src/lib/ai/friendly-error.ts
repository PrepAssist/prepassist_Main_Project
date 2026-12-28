export function friendlyAiHttpError(
  status: number,
  detail?: string,
  fallback = 'Request failed'
): string {
  if (
    status === 429 ||
    status === 503 ||
    /resource_exhausted|quota|rate.?limit|overloaded|unavailable/i.test(detail || '')
  ) {
    return 'AI servers are busy right now. Please try again in a few minutes.';
  }
  if (status >= 500) {
    return 'Server is temporarily under maintenance. Please try again shortly.';
  }
  return detail || fallback;
}
