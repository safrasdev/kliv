import { describe, expect, it } from 'vitest'
import { validateComputerProviderActionParams } from './action-validation'

describe('computer action validation', () => {
  it('accepts what the guide sends', () => {
    expect(validateComputerProviderActionParams('click', { app: 'Notes', elementIndex: 2 })).toBe('Notes')
    expect(validateComputerProviderActionParams('click', { app: 'pid:4', x: 10, y: 20 })).toBe('pid:4')
    expect(
      validateComputerProviderActionParams('scroll', { app: 'Notes', x: 1, y: 2, direction: 'down', pages: 0.7 })
    ).toBe('Notes')
    expect(validateComputerProviderActionParams('hotkey', { app: 'Notes', key: 'cmd+a' })).toBe('Notes')
    expect(validateComputerProviderActionParams('pressKey', { app: 'Notes', key: 'Return' })).toBe('Notes')
    expect(validateComputerProviderActionParams('setValue', { app: 'Notes', elementIndex: 1, value: '' })).toBe('Notes')
  })

  it('refuses malformed actions', () => {
    expect(() => validateComputerProviderActionParams('click', { app: 'Notes' })).toThrow(/elementIndex/)
    expect(() => validateComputerProviderActionParams('click', { elementIndex: 1 })).toThrow('Missing app')
    expect(() => validateComputerProviderActionParams('pressKey', { app: 'Notes', key: 'cmd+a' })).toThrow(
      /one key only/
    )
    expect(() =>
      validateComputerProviderActionParams('click', { app: 'Notes', elementIndex: 1, windowId: 1, windowIndex: 0 })
    ).toThrow(/not both/)
  })

  it('refuses system shortcuts unless asked', () => {
    expect(() => validateComputerProviderActionParams('hotkey', { app: 'Notes', key: 'cmd+q' })).toThrow(
      /quit the app/
    )
    expect(() => validateComputerProviderActionParams('hotkey', { app: 'Notes', key: 'Cmd+Shift+Q' })).toThrow(
      /log out/
    )
    expect(
      validateComputerProviderActionParams('hotkey', { app: 'Notes', key: 'cmd+q', allowSystemShortcut: true })
    ).toBe('Notes')
  })
})
