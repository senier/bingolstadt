import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {SPOTS} from './spots'

/** Google's undocumented keyless Street View embed. If it ever stops working, replace it here. */
export const streetViewUrl = (lat: number, lng: number) =>
  `https://www.google.com/maps?layer=c&cbll=${lat.toFixed(6)},${lng.toFixed(6)}&cbp=12,0,0,0,0&output=svembed`

export class Explorer {
  private readonly map: L.Map
  private readonly dot = L.circleMarker([0, 0], {radius: 9, color: '#fff', weight: 3, fillColor: '#d3352b', fillOpacity: 1})

  constructor(
    private readonly mapEl: HTMLElement,
    private readonly frame: HTMLIFrameElement,
    private readonly changed: () => void
  ) {
    this.map = L.map(mapEl, {worldCopyJump: true, minZoom: 2}).setView([48.7636, 11.4249], 5)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(this.map)
    this.map.on('click', e => {
      const p = e.latlng.wrap()
      this.open(p.lat, p.lng)
    })
    new ResizeObserver(() => this.map.invalidateSize()).observe(mapEl)
  }

  get inStreetView() {
    return !this.frame.hidden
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
  random() {
    const [, lat, lng] = SPOTS[Math.floor(Math.random() * SPOTS.length)]!
    this.map.setView([lat, lng], 16)
    this.open(lat, lng)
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
