// Shared language helpers (server + client safe)
export const LANG_LABEL = { en: 'English', hi: 'हिंदी', gu: 'ગુજરાતી' };

// Detect language from the script of a text: Gujarati / Devanagari / else English
export function detectLangFromText(text = '') {
  const s = String(text);
  const gu = (s.match(/[઀-૿]/g) || []).length;
  const hi = (s.match(/[ऀ-ॿ]/g) || []).length;
  if (gu === 0 && hi === 0) return 'en';
  return gu >= hi ? 'gu' : 'hi';
}

// Map an ISO code from speech-to-text to our 3 languages
export function normalizeLang(code = '', text = '') {
  const c = String(code).toLowerCase();
  const byScript = detectLangFromText(text);
  if (byScript !== 'en') return byScript;
  if (c.startsWith('gu')) return 'gu';
  if (c.startsWith('hi')) return 'hi';
  return 'en';
}
