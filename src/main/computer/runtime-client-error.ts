// Adapted from Orca (MIT License, Copyright (c) 2026 Lovecast Inc.); see LICENSE at the repository root.
/** An error from the computer-use engine, with a stable code (see COMPUTER_ERROR_CODES). */
export class RuntimeClientError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'RuntimeClientError'
    this.code = code
  }
}
