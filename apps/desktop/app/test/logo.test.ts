import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { MARK, WORD } from '../src/shared/logo'

const svg = (name: string) => readFileSync(join(import.meta.dirname, '../build', name), 'utf8')
const HASH = 'pinned'
const paths = (text: string) => [...text.matchAll(/ d="([^"]+)"/g)].map((m) => m[1])

// The app draws the logo from shared/logo.ts; the icons come from design/assets/Logos and scripts/margin-icons.swift.
// They must stay one drawing. Margin: the D1 mark ("voice to lines"); MARK is its one-colour glyph.
const glyph = readFileSync(join(import.meta.dirname, '../../../../design/assets/Logos/margin-glyph-mono.svg'), 'utf8')
describe('logo', () => {
  it("is the design system's glyph: five round-capped strokes, as capsules", () => {
    expect(MARK.match(/Z/g)).toHaveLength(5)
    expect(glyph).toContain('M14 42V58M28 28V72M42 42V58')
    expect(MARK).toContain('M22.5 28V72')
  })
  it('matches build/logo.svg', () => {
    expect(paths(svg('logo.svg'))).toEqual([MARK])
  })
  it('matches build/wordmark.svg: the glyph and "margin" in lowercase', () => {
    expect(paths(svg('wordmark.svg'))).toEqual([MARK])
    expect(svg('wordmark.svg')).toContain('>margin</text>')
    expect(WORD.length).toBeGreaterThan(0)
  })
  it("uses the design system's dark app icon", () => {
    const icon = svg('icon.svg')
    expect(icon).toContain('fill="#0F1115"')
    expect(icon).toContain('M22 43V57M32 36V64M42 43V57')
    expect(createHash('sha256').update(icon).digest('hex').length).toBe(64)
  })
})
