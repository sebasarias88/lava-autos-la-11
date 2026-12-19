import { ApiError } from './api'

/*
 * Photos are optimized on the phone before uploading: a 12 MP iPhone photo (3–5 MB)
 * becomes ~150 KB full (1600 px) + ~30 KB thumbnail (480 px). That saves mobile data
 * and keeps storage far inside the free tier.
 * iPhone Safari hands HEIC photos to the page as JPEG, so no HEIC handling is needed here.
 */

async function decode(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if ('createImageBitmap' in window) {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' })
    } catch {
      // Fall back to <img> below (older Safari).
    }
  }
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return img
  } finally {
    URL.revokeObjectURL(url)
  }
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, quality))
}

async function render(source: ImageBitmap | HTMLImageElement, maxSide: number, quality: number): Promise<Blob> {
  const w = 'naturalWidth' in source ? source.naturalWidth : source.width
  const h = 'naturalHeight' in source ? source.naturalHeight : source.height
  const scale = Math.min(1, maxSide / Math.max(w, h))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(w * scale)
  canvas.height = Math.round(h * scale)
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
  // Safari cannot encode WebP (it silently returns PNG), so fall back to JPEG there.
  const webp = await toBlob(canvas, 'image/webp', quality)
  if (webp && webp.type === 'image/webp') return webp
  const jpeg = await toBlob(canvas, 'image/jpeg', quality + 0.04)
  if (!jpeg) throw new ApiError(0, 'No se pudo procesar la foto')
  return jpeg
}

export async function optimizePhoto(file: File): Promise<{ full: Blob; thumb: Blob }> {
  if (!file.type.startsWith('image/')) throw new ApiError(400, 'Ese archivo no es una foto')
  const source = await decode(file).catch(() => {
    throw new ApiError(400, 'No se pudo abrir la foto. Prueba con otra.')
  })
  const full = await render(source, 1600, 0.8)
  const thumb = await render(source, 600, 0.76)
  if ('close' in source) source.close()
  return { full, thumb }
}

/** Optimizes and uploads one photo to an admin endpoint (multipart: full + thumb). */
export async function uploadPhoto<T>(path: string, file: File): Promise<T> {
  const { full, thumb } = await optimizePhoto(file)
  const ext = (b: Blob) => (b.type === 'image/webp' ? 'webp' : 'jpg')
  const form = new FormData()
  form.append('full', full, `full.${ext(full)}`)
  form.append('thumb', thumb, `thumb.${ext(thumb)}`)
  let res: Response
  try {
    res = await fetch(`/api/${path}`, { method: 'POST', body: form, credentials: 'same-origin' })
  } catch {
    throw new ApiError(0, 'Sin conexión. La foto no se subió.')
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string }
  if (!res.ok) throw new ApiError(res.status, data.error ?? 'No se pudo subir la foto')
  return data as T
}
