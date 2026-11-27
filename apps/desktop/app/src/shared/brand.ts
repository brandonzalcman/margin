// Margin: the app's name. Yogurt's own strings still say "Yogurt" (so upstream pulls stay clean) and are renamed where
// they are shown: t() for the interface in every language, the MCP server for AI apps, and a few names in main.
// The brand stays in Latin letters in all 33 of Yogurt's translations, so one replacement covers them.
// MARGIN_UNBRANDED (set for tests in vitest.config.ts): Yogurt's own tests run against Yogurt's words, unchanged.
const unbranded = typeof process !== 'undefined' && !!process.env?.MARGIN_UNBRANDED
export const BRAND = unbranded ? 'Yogurt' : 'Margin'
export const brand = (s: string): string => (unbranded ? s : s.replace(/Yogurt/g, BRAND))
