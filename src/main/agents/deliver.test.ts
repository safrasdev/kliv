import { describe, expect, it } from 'vitest'
import { deliveryText, fillCommand, readSendState, ttyOf, CLI_SCRIPT } from './deliver'

describe('putting a question into the real chat', () => {
  it('fills the send command: the chat name and a key, each one argument', () => {
    expect(fillCommand(['send', '--to', '{chat}', '--key', '{key}'], { chat: 'Max Bot', key: 'kliv:3' })).toEqual([
      'send',
      '--to',
      'Max Bot',
      '--key',
      'kliv:3'
    ])
  })

  it('reads whether it was sent', () => {
    expect(readSendState('', 0)).toBe('sent')
    expect(readSendState('log line\n{"state":"sent","name":"Max"}\n', 0)).toBe('sent')
    expect(readSendState('{"state":"none","chats":[]}', 0)).toBe('none')
    expect(readSendState('{"state":"closed"}', 0)).toBe('failed')
    expect(readSendState('', 1)).toBe('failed')
  })

  it('writes the question on one line, with the screen, where they point, and how to answer back', () => {
    const text = deliveryText({ n: 3, question: 'is this ok?', notes: 'cursor at the top', shot: '/s/3.jpg', cli: '/k/kliv' })
    expect(text).not.toContain('\n')
    expect(text).toContain('QUESTION: is this ok?')
    expect(text).toContain('/s/3.jpg')
    expect(text).toContain('cursor at the top')
    expect(text).toContain('"/k/kliv" say --ask 3')
  })

  it('reads the terminal of a process', () => {
    expect(ttyOf('ttys005\n')).toBe('/dev/ttys005')
    expect(ttyOf('??\n')).toBeNull()
    expect(ttyOf('')).toBeNull()
  })

  it('installs a kliv command that needs only sh and curl', () => {
    expect(CLI_SCRIPT).toMatch(/^#!\/bin\/sh/)
    expect(CLI_SCRIPT).toContain('curl')
    expect(CLI_SCRIPT).not.toMatch(/python|node /)
  })
})
