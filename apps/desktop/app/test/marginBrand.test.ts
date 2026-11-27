import { afterEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Yogurt's own tests run with MARGIN_UNBRANDED (vitest.config.ts); this one checks the app as people see it.
const branded = async () => {
  vi.resetModules()
  vi.stubEnv('MARGIN_UNBRANDED', '')
  return { brand: await import('../src/shared/brand'), i18n: await import('../src/shared/i18n') }
}
afterEach(() => { vi.unstubAllEnvs(); vi.resetModules() })

describe('Margin, as people see it', () => {
  it('names itself Margin in the interface, in every language, with values filled in', async () => {
    const { brand, i18n } = await branded()
    expect(brand.BRAND).toBe('Margin')
    expect(i18n.t('About Yogurt')).toBe('About Margin')
    expect(i18n.t('Recorded with {app}', { app: 'Yogurt' })).toBe('Recorded with Margin')
    i18n.setLanguage('ja')
    expect(i18n.t('About Yogurt')).toContain('Margin')
    expect(i18n.t('About Yogurt')).not.toContain('Yogurt')
    i18n.setLanguage('en')
  })

  it('names itself Margin to AI apps over MCP', async () => {
    const { createMcp } = await branded().then(() => import('../src/main/mcp/server'))
    const { openStore } = await import('../src/main/store')
    const mcp = createMcp({ store: openStore(':memory:'), enabled: () => true, changesEnabled: () => false, me: () => '', version: '0', app: {} as never, audio: async () => [] })
    const init = await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }) as { result: { serverInfo: { name: string }; instructions: string } }
    expect(init.result.serverInfo.name).toBe('margin')
    expect(init.result.instructions).not.toContain('Yogurt')
    const list = await mcp.handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' }) as { result: { tools: Array<{ description: string }> } }
    expect(list.result.tools.some((t) => t.description.includes('Yogurt'))).toBe(false)
    const refused = await mcp.handle({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'rename_meeting', arguments: {} } }) as { result: { content: Array<{ text: string }> } }
    expect(refused.result.content[0].text).toMatch(/^Margin /)
  })

  it('ships as Margin, with no update feed (never Yogurt\'s releases)', () => {
    const config = readFileSync(join(__dirname, '../electron-builder.yml'), 'utf8')
    expect(config).toMatch(/^appId: app\.margin\.desktop$/m)
    expect(config).toMatch(/^productName: Margin$/m)
    expect(config).toMatch(/^publish: null$/m)
    expect(config).not.toMatch(/Description: Yogurt/)
    expect(JSON.parse(readFileSync(join(__dirname, '../package.json'), 'utf8')).productName).toBe('Margin')
  })
})
