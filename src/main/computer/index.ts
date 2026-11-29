// Adapted from Orca (MIT License, Copyright (c) 2026 Lovecast Inc.); see LICENSE at the repository root.
// Kliv's computer-use engine: reads an app window's accessibility tree and acts on it in the background, through
// Kliv Cursor.app (native/kliv-helper), straight from the Electron main process. Calls run one at a time, in order.
import type {
  ComputerActionResult,
  ComputerSnapshotResult
} from '../../shared/computer/computer-use-runtime-types'
import { rejectContradictedComputerAction } from './action-verification'
import { takeComputerWindowFrames } from './computer-window-frames'
import { MacOSNativeProviderClient } from './macos-native/macos-native-provider-client'
import type { NativeActionMethod } from './macos-native/macos-native-provider-contract'
import { isMacOS14OrNewer } from './macos-native/macos-native-provider-transport'
import { RuntimeClientError } from './runtime-client-error'

export { computerWindowFrames } from './computer-window-frames'
export { RuntimeClientError } from './runtime-client-error'
export type {
  ComputerActionResult,
  ComputerSnapshotResult
} from '../../shared/computer/computer-use-runtime-types'

export type ComputerActionMethod = NativeActionMethod

let provider: MacOSNativeProviderClient | null = null
let queueTail: Promise<unknown> = Promise.resolve()
let exitHooked = false

function currentProvider(): MacOSNativeProviderClient {
  if (process.platform !== 'darwin' || !isMacOS14OrNewer()) {
    throw new RuntimeClientError(
      'unsupported_capability',
      'computer use needs macOS 14 or newer'
    )
  }
  if (!provider) {
    provider = new MacOSNativeProviderClient()
  }
  if (!exitHooked) {
    // The helper also quits when its socket hangs up; this makes the quit prompt.
    exitHooked = true
    process.once('exit', shutdownComputer)
  }
  return provider
}

/** One call after another, like a person at one keyboard: an action never overlaps a snapshot. */
function queued<T>(run: () => Promise<T>): Promise<T> {
  const result = queueTail.then(run, run)
  queueTail = result.catch(() => undefined)
  return result
}

/** What is in a window: its accessibility tree (treeText) and, unless noScreenshot, a picture of it. */
export function computerSnapshot(params: unknown): Promise<ComputerSnapshotResult> {
  return queued(async () => {
    const result = await currentProvider().snapshot(params)
    takeComputerWindowFrames(result)
    return result
  })
}

/** Acts on a window in the background; the result carries a fresh snapshot and how the action was delivered. */
export function computerAction(
  method: ComputerActionMethod,
  params: unknown
): Promise<ComputerActionResult> {
  return queued(async () => {
    const client = currentProvider()
    if (
      method === 'typeText' &&
      params &&
      typeof params === 'object' &&
      (params as Record<string, unknown>).elementIndex !== undefined
    ) {
      // Why: a helper without element typing would drop the target and type into whatever field has focus.
      const capabilities = await client.capabilities()
      if (capabilities.supports.actions.typeTextElement !== true) {
        throw new RuntimeClientError(
          'unsupported_capability',
          `${capabilities.provider} cannot type into a specific element (actions.typeTextElement); click the field, then run type-text without --element-index`
        )
      }
    }
    const result = await client.action(method, params)
    takeComputerWindowFrames(result)
    return rejectContradictedComputerAction(result)
  })
}

/** Stops the helper; the next call starts a new one. */
export function shutdownComputer(): void {
  provider?.shutdown()
  provider = null
}
