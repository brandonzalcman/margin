import { describe, expect, it, vi } from 'vitest'
vi.mock('electron', () => ({ Notification: class {} }))
const { notificationIdentity } = await import('../src/main/notificationPermission')

describe('a local ad-hoc Margin.app (scripts/margin-local-app.sh)', () => {
  it('is known to notifications by its code hash', () => {
    const out = 'Executable=/x/Margin.app/Contents/MacOS/Margin\n# designated => cdhash H"3033c5309e5b2a2c265a88b8c0108e250adac781"\n'
    expect(notificationIdentity(out)).toBe('designated => cdhash H"3033c5309e5b2a2c265a88b8c0108e250adac781"')
  })
  it('still turns down anything else', () => {
    expect(notificationIdentity('# designated => cdhash H"not-a-hash"')).toBeNull()
    expect(notificationIdentity('code object is not signed at all')).toBeNull()
  })
})
