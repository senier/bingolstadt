/** Where Google has Street View: the blue lines, and the nearest one to a click. */

/** Google's undocumented coverage tiles (transparent, blue lines). Replace here if they stop working. */
export const COVERAGE_URL = 'https://mt{s}.google.com/vt?lyrs=svv%7Ccb_client:apiv3&style=40,18&x={x}&y={y}&z={z}'
export const COVERAGE_HOSTS = '0123'
export const COVERAGE_MAX_ZOOM = 18

const SIZE = 256
/** Opacity of each pixel of a tile. */
export type Alpha = Uint8Array
export type TileSource = (z: number, x: number, y: number) => Promise<Alpha>
export type LatLng = {lat: number; lng: number}

/** Web Mercator pixel coordinates at a zoom level. */
export const toPixel = ({lat, lng}: LatLng, z: number) => {
  const n = SIZE * 2 ** z
  const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180)
  return {x: ((lng + 180) / 360) * n, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n}
}
export const toLatLng = (x: number, y: number, z: number): LatLng => {
  const n = SIZE * 2 ** z
  return {lat: (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI, lng: (x / n) * 360 - 180}
}

/** Nearest covered pixel within `radius` pixels, or null. */
const nearestPixel = async (tile: TileSource, z: number, px: number, py: number, radius: number) => {
  const n = 2 ** z
  const range = (v: number) => {
    const a = Math.floor((v - radius) / SIZE)
    return Array.from({length: Math.floor((v + radius) / SIZE) - a + 1}, (_, i) => a + i)
  }
  let best: {x: number; y: number} | null = null
  let bestD = radius * radius
  const rows = range(py).filter(ty => ty >= 0 && ty < n)
  await Promise.all(
    rows.flatMap(ty =>
      range(px).map(async tx => {
        const alpha = await tile(z, ((tx % n) + n) % n, ty)
        const x0 = tx * SIZE
        const y0 = ty * SIZE
        const fromX = Math.max(0, Math.floor(px - radius - x0))
        const toX = Math.min(SIZE - 1, Math.ceil(px + radius - x0))
        const toY = Math.min(SIZE - 1, Math.ceil(py + radius - y0))
        for (let y = Math.max(0, Math.floor(py - radius - y0)); y <= toY; y++)
          for (let x = fromX; x <= toX; x++) {
            if (alpha[y * SIZE + x]! < 100) continue
            const d = (x0 + x + 0.5 - px) ** 2 + (y0 + y + 0.5 - py) ** 2
            if (d < bestD) {
              bestD = d
              best = {x: x0 + x + 0.5, y: y0 + y + 0.5}
            }
          }
      })
    )
  )
  return best as {x: number; y: number} | null
}

/**
 * The covered street nearest to a click at the given map zoom, or null if none is close.
 * On a zoomed-out map one pixel is kilometres wide, so the match is refined level by level.
 */
export const nearestCovered = async (tile: TileSource, at: LatLng, zoom: number, radius = 40): Promise<LatLng | null> => {
  let z = Math.max(0, Math.min(COVERAGE_MAX_ZOOM, Math.round(zoom)))
  let p = toPixel(at, z)
  let hit = await nearestPixel(tile, z, p.x, p.y, radius)
  if (!hit) return null
  while (z < COVERAGE_MAX_ZOOM) {
    const step = Math.min(2, COVERAGE_MAX_ZOOM - z)
    z += step
    p = {x: hit.x * 2 ** step, y: hit.y * 2 ** step}
    // Zoomed-out coverage is drawn as blobs far wider than the street, so look further if needed.
    hit = (await nearestPixel(tile, z, p.x, p.y, 64)) ?? (await nearestPixel(tile, z, p.x, p.y, 400))
    if (!hit) return null
  }
  return toLatLng(hit.x, hit.y, z)
}

/** False where the browser scrambles canvas contents to prevent fingerprinting. */
export const canvasReadable = () => {
  const c = document.createElement('canvas')
  c.width = c.height = 8
  const g = c.getContext('2d', {willReadFrequently: true})
  if (!g) return false
  g.fillStyle = 'rgb(200,40,90)'
  g.fillRect(0, 0, 8, 8)
  const d = g.getImageData(0, 0, 8, 8).data
  for (let i = 0; i < d.length; i += 4)
    if (Math.abs(d[i]! - 200) > 8 || Math.abs(d[i + 1]! - 40) > 8 || Math.abs(d[i + 2]! - 90) > 8) return false
  return true
}

const cache = new Map<string, Promise<Alpha>>()
export const loadTile: TileSource = (z, x, y) => {
  const key = `${z}/${x}/${y}`
  let tile = cache.get(key)
  if (!tile) {
    tile = (async () => {
      const img = new Image()
      img.crossOrigin = 'anonymous'
      img.src = COVERAGE_URL.replace('{s}', COVERAGE_HOSTS[(x + y) % 4]!).replace('{x}', `${x}`).replace('{y}', `${y}`).replace('{z}', `${z}`)
      await img.decode()
      const alpha = new Uint8Array(SIZE * SIZE)
      if (img.naturalWidth < SIZE) return alpha // a 1×1 image means "nothing here"
      const c = document.createElement('canvas')
      c.width = c.height = SIZE
      const g = c.getContext('2d', {willReadFrequently: true})!
      g.drawImage(img, 0, 0, SIZE, SIZE)
      const {data} = g.getImageData(0, 0, SIZE, SIZE)
      for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3]!
      return alpha
    })()
    tile.catch(() => cache.delete(key))
    cache.set(key, tile)
    if (cache.size > 200) cache.delete(cache.keys().next().value!)
  }
  return tile
}
