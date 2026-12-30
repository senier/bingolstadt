import {expect, it} from 'vitest'
import {nearestCovered, randomCovered, toLatLng, toPixel, type TileSource} from '../src/coverage'
import {MARK, locate} from '../src/markers'

// A north-south street at 13.75° E that ends at 51° N, drawn 5 pixels wide at every zoom.
const street: TileSource = async (z, tx, ty) => {
  const a = new Uint8Array(65536)
  const {x, y} = toPixel({lat: 51, lng: 13.75}, z)
  for (let j = 0; j < 256; j++)
    for (let i = 0; i < 256; i++) if (Math.abs(tx * 256 + i + 0.5 - x) <= 2.5 && ty * 256 + j >= y) a[j * 256 + i] = 255
  return a
}
const metresEast = (lng: number) => Math.abs(lng - 13.75) * 70_000

it('converts coordinates both ways', () => {
  const p = toPixel({lat: 51.05, lng: 13.74}, 14)
  const q = toLatLng(p.x, p.y, 14)
  expect([q.lat, q.lng]).toEqual([expect.closeTo(51.05, 6), expect.closeTo(13.74, 6)])
})
it.each([4, 8, 12, 16, 19])('snaps to the street at zoom %i', async z => {
  const p = toPixel({lat: 50.5, lng: 13.75}, Math.min(z, 18))
  const click = toLatLng(p.x + 25, p.y, Math.min(z, 18))
  const hit = await nearestCovered(street, click, z)
  expect(metresEast(hit!.lng)).toBeLessThan(5)
})
it('rejects clicks far from any street', async () => {
  const p = toPixel({lat: 50.5, lng: 13.75}, 12)
  expect(await nearestCovered(street, toLatLng(p.x + 60, p.y, 12), 12)).toBeNull()
})

it('follows a coarse blob to the real street, and rejects a blob without one', async () => {
  // Zoomed out, everything within 60 pixels of the street is drawn as covered.
  const blob = (real: TileSource): TileSource => async (z, tx, ty) => {
    if (z > 8) return real(z, tx, ty)
    const {x} = toPixel({lat: 51, lng: 13.75}, z)
    return new Uint8Array(65536).map((_, i) => (Math.abs(tx * 256 + (i % 256) - x) < 60 ? 255 : 0))
  }
  const p = toPixel({lat: 50.5, lng: 13.75}, 8)
  const click = toLatLng(p.x + 55, p.y, 8)
  expect(metresEast((await nearestCovered(blob(street), click, 8))!.lng)).toBeLessThan(5)
  expect(await nearestCovered(blob(async () => new Uint8Array(65536)), click, 8)).toBeNull()
})

/** A fake screenshot with the framed element at (x, y), scaled by k. */
const picture = (x: number, y: number, w: number, h: number, k: number, corners = true) => {
  const width = 900, height = 700
  const data = new Uint8ClampedArray(width * height * 4).fill(120)
  const rect = (rx: number, ry: number, rw: number, rh: number, c: number[]) => {
    for (let j = Math.round(ry); j < Math.round(ry + rh); j++)
      for (let i = Math.round(rx); i < Math.round(rx + rw); i++) data.set([...c, 255], (j * width + i) * 4)
  }
  const m = MARK * k, M = [245, 20, 250], G = [40, 245, 30]
  rect(x - m - 40, y + 5, 30, 30, M) // a distracting magenta thing
  rect(x + 20, y + 20, 25, 25, M) // ... and one inside the view
  if (corners) {
    rect(x - m, y - m, m, m, M); rect(x + w * k, y + h * k, m, m, M)
    rect(x + w * k, y - m, m, m, G); rect(x - m, y + h * k, m, m, G)
  }
  return {data, width, height}
}
it.each([1, 1.25, 0.6])('finds the marked area at scale %f', k => {
  const r = locate(picture(120, 90, 500, 400, k), 500, 400)!
  expect(Math.abs(r.x - 121)).toBeLessThan(2)
  expect(Math.abs(r.y - 91)).toBeLessThan(2)
  expect(Math.abs(r.w - (500 * k - 2))).toBeLessThan(3)
})
it('finds nothing without the markers', () => expect(locate(picture(120, 90, 500, 400, 1, false), 500, 400)).toBeNull())

it('finds random places on real streets, spread over the world', async () => {
  // A street grid everywhere, drawn 2 pixels wide.
  const streets = new Uint8Array(65536).map((_, i) => (i % 64 < 2 || (i >> 8) % 64 < 2 ? 255 : 0))
  const grid: TileSource = async () => streets
  const spots = await Promise.all(Array.from({length: 40}, () => randomCovered(grid)))
  expect(spots.every(s => s !== null)).toBe(true)
  expect(new Set(spots.map(s => `${s!.lat > 0}${Math.floor(s!.lng / 60)}`)).size).toBeGreaterThan(4)
})
it('does not favour the best-mapped continent', async () => {
  // Europe is fully covered; elsewhere there are only sparse streets.
  let seed = 1
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647 // same numbers every run
  const full = new Uint8Array(65536).fill(255)
  const sparse = new Uint8Array(65536).map((_, i) => (i % 32 < 2 ? 255 : 0))
  const world: TileSource = async (z, tx, ty) => {
    const {lat, lng} = toLatLng((tx + 0.5) * 256, (ty + 0.5) * 256, z)
    const europe = lat > 36 && lat < 70 && lng > -10 && lng < 40
    return europe ? full : sparse
  }
  const spots = await Promise.all(Array.from({length: 200}, () => randomCovered(world, random)))
  const inEurope = spots.filter(s => s && s.lat > 36 && s.lng > -10 && s.lng < 40).length
  expect(inEurope).toBeLessThan(55) // about 33 expected
}, 20_000)
it('gives up when nothing is covered', async () => expect(await randomCovered(async () => new Uint8Array(65536))).toBeNull())
