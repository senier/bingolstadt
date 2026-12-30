import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {COVERAGE_HOSTS, COVERAGE_MAX_ZOOM, COVERAGE_URL, canvasReadable, loadTile, nearestCovered, randomCovered} from './coverage'
import {SPOTS} from './spots'

/** Google's undocumented keyless Street View embed. If it ever stops working, replace it here. */
export const streetViewUrl = (lat: number, lng: number) =>
  `https://www.google.com/maps?layer=c&cbll=${lat.toFixed(6)},${lng.toFixed(6)}&cbp=12,0,0,0,0&output=svembed`

export class Explorer {
  private readonly map: L.Map
  private dropping = false
  private next: Promise<{lat: number; lng: number}> | null = null
  private readonly dot = L.circleMarker([0, 0], {radius: 9, color: '#fff', weight: 3, fillColor: '#d3352b', fillOpacity: 1})

  constructor(
    private readonly mapEl: HTMLElement,
    private readonly frame: HTMLIFrameElement,
    private readonly changed: () => void,
    private readonly notify: (msg: string) => void
  ) {
    this.map = L.map(mapEl, {worldCopyJump: true, minZoom: 2}).setView([48.7636, 11.4249], 5)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(this.map)
    L.tileLayer(COVERAGE_URL, {
      subdomains: COVERAGE_HOSTS,
      maxNativeZoom: COVERAGE_MAX_ZOOM,
      maxZoom: 19,
      crossOrigin: 'anonymous',
      opacity: 0.8,
      attribution: 'Street View coverage &copy; Google'
    }).addTo(this.map)
    this.map.on('click', e => void this.drop(e.latlng.wrap()))
    new ResizeObserver(() => this.map.invalidateSize()).observe(mapEl)
  }

  get inStreetView() {
    return !this.frame.hidden
  }
  /** Go to the covered street nearest to a click, or stay on the map if there is none. */
  private async drop(at: L.LatLng) {
    if (this.dropping) return
    this.dropping = true
    this.mapEl.classList.add('busy')
    try {
      // If coverage cannot be read, trust the click: the blue lines are still visible.
      let spot: {lat: number; lng: number} | null = at
      if (canvasReadable())
        try {
          spot = await nearestCovered(loadTile, at, this.map.getZoom())
        } catch {
          /* coverage did not load */
        }
      if (this.mapEl.hidden) return
      if (spot) this.open(spot.lat, spot.lng)
      else this.notify('No Street View there. Click on or near a blue line.')
    } finally {
      this.dropping = false
      this.mapEl.classList.remove('busy')
    }
  }
  open(lat: number, lng: number) {
    this.dot.setLatLng([lat, lng]).addTo(this.map)
    this.frame.src = streetViewUrl(lat, lng)
    this.frame.hidden = false
    this.mapEl.hidden = true
    this.changed()
  }
  showMap() {
    this.frame.hidden = true
    this.frame.removeAttribute('src')
    this.mapEl.hidden = false
    this.map.invalidateSize()
    this.changed()
  }
  /** A random covered place anywhere; from a fixed list if coverage cannot be read. */
  private async findRandom() {
    if (canvasReadable())
      try {
        const spot = await randomCovered(loadTile)
        if (spot) return spot
      } catch {
        /* coverage did not load */
      }
    const [, lat, lng] = SPOTS[Math.floor(Math.random() * SPOTS.length)]!
    return {lat, lng}
  }
  /** Look for the next random spot ahead of time, so that the button reacts at once. */
  prepareRandom() {
    this.next ??= this.findRandom()
  }
  async random() {
    if (this.dropping) return
    this.dropping = true
    try {
      this.prepareRandom()
      const {lat, lng} = await this.next!
      this.next = null
      this.map.setView([lat, lng], 15)
      this.open(lat, lng)
      this.prepareRandom()
    } finally {
      this.dropping = false
    }
  }
  async search(query: string) {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(query)}`
    const hits = (await (await fetch(url)).json()) as {boundingbox: [string, string, string, string]}[]
    const box = hits[0]?.boundingbox.map(Number) as [number, number, number, number] | undefined
    if (!box) return false
    this.showMap()
    this.map.fitBounds([[box[0], box[2]], [box[1], box[3]]], {maxZoom: 17})
    return true
  }
}
