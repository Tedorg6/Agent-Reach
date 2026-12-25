import { formatBytes } from './format'

/** An error whose message is already written for the person using the app. */
export class FriendlyError extends Error {}

export const storageFullMessage = (needed?: number, available?: number) =>
  needed !== undefined && available !== undefined
    ? `There isn't enough space on this device. This needs ${formatBytes(needed)}, and about ${formatBytes(available)} is free for ClipVault. Free up some space, or delete videos you no longer need, then try again.`
    : `This device has run out of space for ClipVault. Free up some space, or delete videos you no longer need, then try again.`

export function describeError(error: unknown): string {
  if (error instanceof FriendlyError) return error.message
  const name = error instanceof Error || error instanceof DOMException ? error.name : ''
  if (name === 'QuotaExceededError') return storageFullMessage()
  if (name === 'NotReadableError' || name === 'NotFoundError')
    return "The file couldn't be read. It may have been moved, deleted, or not downloaded from the cloud yet. Choose it again."
  if (name === 'InvalidStateError' || name === 'UnknownError')
    return "The browser's storage stopped responding. Close and reopen ClipVault, then try again."
  return 'Something went wrong while saving. Please try again.'
}

export const isAbort = (error: unknown) => error instanceof DOMException && error.name === 'AbortError'
