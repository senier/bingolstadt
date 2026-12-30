/**
 * Fallback for the "Random spot" button when coverage cannot be read. All are ordinary streets with
 * Google's own pictures: at landmarks, the embed often picks a single visitor
 * photo from which you cannot walk anywhere.
 */
export const SPOTS: [name: string, lat: number, lng: number][] = [
  ['Ingolstadt', 48.776, 11.423],
  ['Dresden', 51.069, 13.756],
  ['Munich', 48.16, 11.586],
  ['Hamburg', 53.5496, 9.962],
  ['Vienna', 48.205, 16.3385],
  ['London', 51.5178, -0.064],
  ['Dublin', 53.3438, -6.2596],
  ['Amsterdam', 52.3625, 4.872],
  ['Brussels', 50.83, 4.356],
  ['Paris', 48.8698, 2.3078],
  ['Barcelona', 41.3809, 2.1735],
  ['Lisbon', 38.727, -9.135],
  ['Rome', 41.875, 12.525],
  ['Naples', 40.8478, 14.256],
  ['Athens', 37.992, 23.731],
  ['Bucharest', 44.4323, 26.1063],
  ['Reykjavik', 64.143, -21.913],
  ['Tromsø', 69.6496, 18.956],
  ['New York', 40.8075, -73.946],
  ['New Orleans', 29.928, -90.1],
  ['Las Vegas', 36.1126, -115.1728],
  ['Mexico City', 19.4, -99.17],
  ['Rio de Janeiro', -22.969, -43.186],
  ['Cape Town', -33.938, 18.469],
  ['Nairobi', -1.2841, 36.8233],
  ['Accra', 5.5471, -0.2012],
  ['Tokyo', 35.705, 139.649],
  ['Kyoto', 35.0037, 135.7751],
  ['Hong Kong', 22.3193, 114.1694],
  ['Bangkok', 13.737, 100.56]
]
