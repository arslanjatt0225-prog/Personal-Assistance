// Lightweight no-op event logger (replaces removed third-party analytics SDK).
export async function trackEvent(_name: string, _params?: Record<string, string | number | boolean>) {
  // Intentionally no external tracking to keep personal data strictly private.
}
