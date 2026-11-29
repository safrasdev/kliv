import { describe, expect, it } from 'vitest'
import {
  Heard,
  changesSetting,
  isHandsOff,
  isSecretField,
  riskOfKey,
  riskOfPress
} from './guide-guard'

describe('pressing', () => {
  it('asks before it sends, spends, deletes or saves', () => {
    for (const label of [
      'button Send',
      'button Place order',
      'menu item Delete…',
      'link Sign out',
      'button Save changes',
      'button Create account',
      'toggle button Approve',
      'container Pay now'
    ]) {
      expect(riskOfPress(label), label).not.toBeNull()
    }
  })
  it('opens, looks and focuses freely', () => {
    for (const label of [
      'tab Orders',
      'link Sent',
      'button Next',
      'text field Reply, Secondary Actions: confirm',
      'cell Saved searches',
      'link Reports',
      'button Settings',
      'text field Send to',
      'heading Posts'
    ]) {
      expect(riskOfPress(label), label).toBeNull()
    }
  })
})

describe('keys', () => {
  it('asks before Return sends something', () => {
    expect(riskOfKey('Return', 'text area Message')).not.toBeNull()
    expect(riskOfKey('cmd+Return', 'search text field')).not.toBeNull()
    expect(riskOfKey('cmd+w', '')).not.toBeNull()
    expect(riskOfKey('Return', 'text field Address and search bar')).toBeNull()
    expect(riskOfKey('Tab', '')).toBeNull()
    expect(riskOfKey('Backspace', 'text field Name')).toBeNull()
  })
})

describe('never', () => {
  it('types secrets, works in a terminal, or opens the private page', () => {
    expect(isSecretField('secure text field Password')).toBe(true)
    expect(isSecretField('text field Business name')).toBe(false)
    expect(isHandsOff('Terminal')).toBe(true)
    expect(isHandsOff('Brave Browser')).toBe(false)
    expect(isHandsOff('System Settings')).toBe(false)
  })
  it('opens and walks through System Settings, but never switches a setting', () => {
    expect(changesSetting('System Settings', 'outline row Storage')).toBe(false)
    expect(changesSetting('System Settings', 'button General')).toBe(false)
    expect(changesSetting('System Settings', 'search field Search')).toBe(false)
    expect(changesSetting('System Settings', 'switch Wi-Fi')).toBe(true)
    expect(changesSetting('System Settings', 'pop up button Appearance')).toBe(true)
    expect(changesSetting('System Settings', 'checkbox Show in menu bar')).toBe(true)
    expect(changesSetting('Safari', 'checkbox Remember me')).toBe(false)
  })
})

describe('what he asked for', () => {
  const heard = new Heard()
  heard.add('Set an alarm for 9 AM, do it')
  heard.add('yes and turn on snooze')
  it('goes without a question when the AI quotes his words', () => {
    expect(heard.asked('set an alarm for 9 AM')).toBe(true)
    expect(heard.asked('turn on snooze')).toBe(true)
  })
  it('asks when the words are not his, or too few', () => {
    expect(heard.asked('delete all alarms')).toBe(false)
    expect(heard.asked('set')).toBe(false)
    expect(heard.asked('larm for')).toBe(false)
    expect(heard.asked(undefined)).toBe(false)
  })
})
