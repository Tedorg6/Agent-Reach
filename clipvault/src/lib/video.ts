import { FriendlyError } from './errors'
import { fileExtension } from './format'
import type { Orientation, VideoMeta } from './types'

const VIDEO_EXTENSIONS = new Set(
  'mp4 m4v mov webm mkv avi wmv flv mpg mpeg 3gp 3g2 ogv mts m2ts ts hevc'.split(' '),
)

const TYPE_BY_EXTENSION: Record<string, string> = {
  mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mkv: 'video/x-matroska',
  avi: 'video/x-msvideo', ogv: 'video/ogg', '3gp': 'video/3gpp',
}

export const isVideoFile = (file: File) =>
  file.type ? file.type.startsWith('video/') : VIDEO_EXTENSIONS.has(fileExtension(file.name))

export const videoType = (file: File) => file.type || TYPE_BY_EXTENSION[fileExtension(file.name)] || 'video/mp4'

export function orientationOf(width: number, height: number): Orientation {
  if (Math.abs(width - height) / Math.max(width, height) <= 0.03) return 'square'
  return height > width ? 'vertical' : 'horizontal'
}

function waitFor(video: HTMLVideoElement, event: string, ms = 15000): Promise<void> {
  return new Promise((resolve, reject) => {
    const done = (fn: () => void) => () => {
      clearTimeout(timer)
      video.removeEventListener(event, ok)
      video.removeEventListener('error', bad)
      fn()
    }
    const ok = done(resolve)
    const bad = done(() => reject(new FriendlyError("This browser can't play this video.")))
    const timer = setTimeout(bad, ms)
    video.addEventListener(event, ok)
    video.addEventListener('error', bad)
  })
}

async function seek(video: HTMLVideoElement, time: number) {
  const seeked = waitFor(video, 'seeked')
  video.currentTime = time
  await seeked
  // Some browsers fire "seeked" just before the new frame can be drawn.
  await new Promise((r) => setTimeout(r, 60))
}

function drawFrame(video: HTMLVideoElement): HTMLCanvasElement {
  const scale = Math.min(1, 720 / Math.min(video.videoWidth, video.videoHeight), 1280 / Math.max(video.videoWidth, video.videoHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(video.videoWidth * scale))
  canvas.height = Math.max(1, Math.round(video.videoHeight * scale))
  canvas.getContext('2d')!.drawImage(video, 0, 0, canvas.width, canvas.height)
  return canvas
}

const toJpeg = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new FriendlyError("Couldn't capture that frame. Try another one."))), 'image/jpeg', 0.82),
  )

function isNearlyBlack(canvas: HTMLCanvasElement): boolean {
  const small = document.createElement('canvas')
  small.width = small.height = 12
  const ctx = small.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(canvas, 0, 0, 12, 12)
  const { data } = ctx.getImageData(0, 0, 12, 12)
  let sum = 0
  for (let i = 0; i < data.length; i += 4) sum += data[i] + data[i + 1] + data[i + 2]
  return sum / (144 * 3) < 14
}

export const captureFrame = async (video: HTMLVideoElement) => toJpeg(drawFrame(video))

/** Reads length and shape, and picks a thumbnail. Rejects if this browser cannot decode the file. */
export async function readVideo(blob: Blob): Promise<{ meta: VideoMeta; thumb: Blob }> {
  const url = URL.createObjectURL(blob)
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  try {
    const loaded = waitFor(video, 'loadedmetadata')
    video.src = url
    video.load()
    await loaded
    if (!video.videoWidth) throw new FriendlyError("This browser can't show the picture in this video.")
    if (!Number.isFinite(video.duration)) {
      // Browser-recorded files often leave the length out. Jumping to the end reveals it.
      await seek(video, 1e7)
      if (!Number.isFinite(video.duration)) throw new FriendlyError("This video's length couldn't be read.")
    }
    const duration = video.duration
    let canvas: HTMLCanvasElement | null = null
    // Skip black opening frames, which make poor thumbnails.
    for (const time of [Math.min(1, duration * 0.1), duration * 0.35, duration * 0.65]) {
      await seek(video, time)
      canvas = drawFrame(video)
      if (!isNearlyBlack(canvas)) break
    }
    const { videoWidth: width, videoHeight: height } = video
    return { meta: { duration, width, height, orientation: orientationOf(width, height) }, thumb: await toJpeg(canvas!) }
  } finally {
    video.removeAttribute('src')
    video.load()
    URL.revokeObjectURL(url)
  }
}
