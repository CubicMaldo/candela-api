import { useCallback } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

export function Mark({ size = 28 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 60 60" aria-hidden="true" className="mark">
      <path
        d="M48.68 15.41C42.45 7.44 31.85 4.3 22.28 7.59C12.72 10.88 6.3 19.89 6.3 30C6.3 40.12 12.72 49.12 22.28 52.41C31.85 55.7 42.45 52.56 48.68 44.59"
        fill="none" stroke="currentColor" strokeWidth="10.2" strokeLinecap="round"
      />
      <circle cx="48.68" cy="15.41" r="7.65" fill="var(--brasa)" />
    </svg>
  )
}

export function Logo() {
  return <span className="logo"><Mark /> Candela</span>
}

const DAY = 24 * 60 * 60 * 1000

export function isLive(place) {
  return Boolean(place.last_checkin_at) && Date.now() - new Date(place.last_checkin_at) < DAY
}

const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'

export function PlaceMap({ places, onSelect, className = '', interactive = true }) {
  const mount = useCallback(node => {
    if (!node) return
    const map = L.map(node, {
      zoomControl: interactive,
      scrollWheelZoom: false,
      dragging: interactive,
      doubleClickZoom: interactive,
      attributionControl: true,
    })
    L.tileLayer(TILES, { attribution: '© OpenStreetMap', maxZoom: 19 }).addTo(map)

    let active = null
    const markers = places.filter(p => p.is_active).map(p => {
      const live = isLive(p)
      const radius = 6 + Math.min(p.total_checkins, 12)
      if (live) {
        L.circleMarker([p.latitude, p.longitude], {
          radius: radius * 2.4, stroke: false, fillColor: '#e3884a', fillOpacity: 0.14, interactive: false,
        }).addTo(map)
      }
      const marker = L.circleMarker([p.latitude, p.longitude], {
        radius,
        color: live ? '#e3884a' : '#a8a39c',
        weight: 1.5,
        fillColor: live ? '#e3884a' : '#262422',
        fillOpacity: live ? 0.85 : 0.9,
      }).addTo(map)
      marker.bindTooltip(`${p.name} · ${p.total_checkins} check-ins`, { direction: 'top', offset: [0, -radius] })
      marker.on('click', () => {
        active?.setStyle({ weight: 1.5 })
        marker.setStyle({ weight: 4 })
        active = marker
        onSelect?.(p)
      })
      return marker
    })

    if (markers.length) map.fitBounds(L.featureGroup(markers).getBounds(), { padding: [32, 32] })
    else map.setView([11.0, -74.81], 13)

    return () => map.remove()
  }, [places, onSelect, interactive])

  return <div ref={mount} className={`map ${className}`} role="region" aria-label="Mapa de lugares de Barranquilla" />
}
