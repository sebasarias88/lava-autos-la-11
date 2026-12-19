/** Public URL of a stored vehicle photo (full ≤1600 px, or the small thumbnail). */
export const photoUrl = (key: string, size: 'thumb' | 'full') => `/media/${key}${size === 'thumb' ? '/t' : ''}`
