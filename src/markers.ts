/**
 * Finds a page element in a picture of the whole browser window. The element is framed by four
 * coloured corner squares; their distance also gives the scale. If they are missing, the wrong
 * window was shared and nothing is used.
 */
export const MARK = 14 // CSS pixels, keep in sync with .marked in style.css

type Box = {x: number; y: number; w: number; h: number}
type Pixels = {data: Uint8ClampedArray; width: number; height: number}

// Relative tests, because screens and window managers shift colours a little.
const magenta = (d: Uint8ClampedArray, i: number) => Math.min(d[i]!, d[i + 2]!) - d[i + 1]! > 110
const lime = (d: Uint8ClampedArray, i: number) => d[i + 1]! - Math.max(d[i]!, d[i + 2]!) > 110

/** Position of a `width`×`height` (CSS pixels) element inside its markers, in picture pixels. */
export const locate = ({data, width: W, height: H}: Pixels, width: number, height: number): Box | null => {
  const at = (x: number, y: number) => (y * W + x) * 4
  const blobs: {cx: number; cy: number; size: number}[] = []
  const inside = (x: number, y: number) => blobs.some(b => Math.abs(x - b.cx) <= b.size / 2 + 2 && Math.abs(y - b.cy) <= b.size / 2 + 2)
  for (let y = 1; y < H; y += 4)
    for (let x = 1; x < W; x += 4) {
      if (!magenta(data, at(x, y)) || inside(x, y)) continue
      let l = x, r = x, t = y, b = y
      while (l > 0 && magenta(data, at(l - 1, y))) l--
      while (r < W - 1 && magenta(data, at(r + 1, y))) r++
      const cx = (l + r) >> 1
      while (t > 0 && magenta(data, at(cx, t - 1))) t--
      while (b < H - 1 && magenta(data, at(cx, b + 1))) b++
      const w = r - l + 1
      const h = b - t + 1
      if (w >= 5 && h >= 5 && w / h > 0.7 && w / h < 1.4) blobs.push({cx: (l + r + 1) / 2, cy: (t + b + 1) / 2, size: (w + h) / 2})
      if (blobs.length > 300) return null
    }
  for (const a of blobs)
    for (const b of blobs) {
      const k = (b.cx - a.cx) / (width + MARK)
      if (k <= 0.2 || Math.abs((b.cy - a.cy) / (height + MARK) / k - 1) > 0.02) continue
      if (Math.abs(a.size / MARK / k - 1) > 0.3 || Math.abs(b.size / MARK / k - 1) > 0.3) continue
      if (!lime(data, at(Math.floor(b.cx), Math.floor(a.cy))) || !lime(data, at(Math.floor(a.cx), Math.floor(b.cy)))) continue
      // One pixel in from the edge, so no marker colour bleeds into the picture.
      return {x: a.cx + (MARK / 2) * k + 1, y: a.cy + (MARK / 2) * k + 1, w: width * k - 2, h: height * k - 2}
    }
  return null
}
