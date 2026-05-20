/**
 * Language detection for Beauty Bar chatbot.
 * Detects: Arabic (ar), Franco-Arabic (franco), English (en).
 * Rules: respond ONLY in the detected language — never mix.
 */

const ARABIC_RE = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/
const FRANCO_WORDS = [
  'ana', 'enta', 'enti', 'mesh', 'msh', '3ayez', '3ayz', 'momken', 'mumkin',
  'ezay', 'ezzay', 'keda', 'leeh', 'leh', 'el', 'law', 'ba2a', 'ya3ni',
  'y3ni', 'bas', 'kaman', 'howa', 'heya', 'fe', 'fi', 'mn', 'men', 'ely',
  'illi', 'dah', 'di', 'da', 'gamed', 'gamda', 'tamam', 'mashi', 'aywa',
  'la2', 'la2a', 'shokran', 'ahlan', 'salam', 'sabah', 'masa', 'habibi',
  'habibti', '7abibi', '7abibti', 'betaa3', 'bta3', '3ala', '7aga',
  'awel', 'awal', 'akher', 'a5er', '3andak', '3andek', 'lazem', '2ader',
  'ma3lesh', 'm3lsh', '5alas', 'khalas', 'tab', 'tayeb',
]

export type DetectedLanguage = 'ar' | 'franco' | 'en'

export function detectLanguage(text: string): DetectedLanguage {
  if (!text?.trim()) return 'ar' // default

  const cleaned = text.toLowerCase().trim()

  // Check for Arabic script characters
  if (ARABIC_RE.test(cleaned)) return 'ar'

  // Check for Franco-Arabic words (Arabizi)
  const words = cleaned.split(/\s+/)
  const francoHits = words.filter((w) =>
    FRANCO_WORDS.some((f) => w === f || w.startsWith(f)),
  )
  // If 30%+ of words match Franco patterns, it's Franco
  if (francoHits.length >= Math.max(1, words.length * 0.3)) return 'franco'

  // Check for numbers used as letters (3=ع, 7=ح, 2=ء, 5=خ) — strong Franco signal
  if (/[2357]/.test(cleaned) && /[a-z]/i.test(cleaned)) {
    const francoLetterCount = (cleaned.match(/[2357]/g) ?? []).length
    if (francoLetterCount >= 2) return 'franco'
  }

  return 'en'
}

export function getLanguageInstruction(lang: DetectedLanguage): string {
  switch (lang) {
    case 'ar':
      return 'RESPOND IN EGYPTIAN ARABIC (عامية مصرية) ONLY. Zero English words. Do not mix languages.'
    case 'franco':
      return 'RESPOND IN FRANCO-ARABIC (Arabizi) ONLY. Use Latin letters with numbers for Arabic sounds (3=ع, 7=ح, 2=ء, 5=خ). Zero English or Arabic script.'
    case 'en':
      return 'RESPOND IN ENGLISH ONLY. Do not mix with Arabic or Franco.'
  }
}
