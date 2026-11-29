import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { snapshotMock, actionMock, capabilitiesMock, shutdownMock } = vi.hoisted(() => ({
  snapshotMock: vi.fn(),
  actionMock: vi.fn(),
  capabilitiesMock: vi.fn(),
  shutdownMock: vi.fn()
}))

vi.mock('./macos-native/macos-native-provider-client', () => ({
  MacOSNativeProviderClient: class {
    snapshot = snapshotMock
    action = actionMock
    capabilities = capabilitiesMock
    shutdown = shutdownMock
  }
}))

vi.mock('./macos-native/macos-native-provider-transport', () => ({
  isMacOS14OrNewer: () => true
}))

function snapshotResult(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    snapshot: {
      id: 's1',
      app: { name: 'Notes', bundleId: 'com.apple.Notes', pid: 42 },
      window: { id: 7, title: 'Notes', x: 100, y: 200, width: 800, height: 600 },
      treeText: '0 window Notes',
      focusedElementId: null,
      klivCursor: { frames: [[0, 0, 0, 800, 600]], above: [] }
    },
    screenshot: null,
    screenshotStatus: { state: 'skipped', reason: 'no_screenshot_flag' },
    ...extra
  }
}

async function load() {
  vi.resetModules()
  return await import('./index')
}

describe.runIf(process.platform === 'darwin')('computer engine', () => {
  beforeEach(() => {
    snapshotMock.mockResolvedValue(snapshotResult())
    actionMock.mockResolvedValue(snapshotResult({ action: { path: 'accessibility' } }))
    capabilitiesMock.mockResolvedValue({
      provider: 'kliv-helper',
      supports: { actions: { typeTextElement: true } }
    })
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('returns the snapshot without the frame hints and remembers the frames', async () => {
    const { computerSnapshot, computerWindowFrames } = await load()
    const result = await computerSnapshot({ app: 'Notes' })
    expect(result.snapshot).not.toHaveProperty('klivCursor')
    expect(result.snapshot.treeText).toBe('0 window Notes')
    expect(computerWindowFrames(42, 7)?.frames.get(0)).toEqual([0, 0, 800, 600])
  })

  it('runs calls one at a time, in order', async () => {
    const order: string[] = []
    let release: () => void = () => {}
    snapshotMock.mockImplementationOnce(async () => {
      order.push('snapshot start')
      await new Promise<void>((resolve) => (release = resolve))
      order.push('snapshot end')
      return snapshotResult()
    })
    actionMock.mockImplementationOnce(async () => {
      order.push('click')
      return snapshotResult({ action: { path: 'accessibility' } })
    })
    const { computerAction, computerSnapshot } = await load()
    const first = computerSnapshot({ app: 'Notes' })
    const second = computerAction('click', { app: 'Notes', elementIndex: 0 })
    await vi.waitFor(() => expect(order).toEqual(['snapshot start']))
    release()
    await Promise.all([first, second])
    expect(order).toEqual(['snapshot start', 'snapshot end', 'click'])
  })

  it('refuses element typing when the helper cannot do it, with the words the guide looks for', async () => {
    capabilitiesMock.mockResolvedValue({
      provider: 'kliv-helper',
      supports: { actions: { typeTextElement: false } }
    })
    const { computerAction } = await load()
    await expect(
      computerAction('typeText', { app: 'Notes', elementIndex: 3, text: 'hi' })
    ).rejects.toThrow(/without --element-index/)
    expect(actionMock).not.toHaveBeenCalled()
    await expect(computerAction('typeText', { app: 'Notes', text: 'hi' })).resolves.toBeTruthy()
  })

  it('turns a contradicted set-value into an error', async () => {
    actionMock.mockResolvedValue(
      snapshotResult({
        action: {
          path: 'accessibility',
          verification: { state: 'unverified', reason: 'value_mismatch', actualPreview: 'old' }
        }
      })
    )
    const { computerAction } = await load()
    await expect(
      computerAction('setValue', { app: 'Notes', elementIndex: 3, value: 'new' })
    ).rejects.toThrow('after the write the element reads "old"')
  })

  it('keeps going after a failed call', async () => {
    snapshotMock.mockRejectedValueOnce(new Error('gone'))
    const { computerSnapshot } = await load()
    await expect(computerSnapshot({ app: 'Notes' })).rejects.toThrow('gone')
    await expect(computerSnapshot({ app: 'Notes' })).resolves.toBeTruthy()
  })
})
