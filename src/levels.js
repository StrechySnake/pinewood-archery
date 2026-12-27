// d: distance (m), az: bearing off the lane (deg), face: see physics FACES. wind.dir: degrees the wind blows toward (0 = left to right, 90 = toward the archer, -90 = away).
const T = (d, face, az = 0) => ({ d, face, az });
export const LEVELS = [
  { id: 'sight-in', name: 'Sighting in', note: '18 m, still air. The first three arrows fit the sight to you.', station: 'lane', light: 'morning', targets: [T(18, 't80')], ends: 3, sighters: 1, wind: { u: 0.3, dir: 10, gust: .2 }, stars: [36, 45, 53] },
  { id: 'thirty', name: 'Thirty metres', note: 'An 80 cm face and a light breeze.', station: 'lane', light: 'midday', targets: [T(30, 't80')], ends: 4, wind: { u: 1.3, dir: 15, gust: .3 }, stars: [72, 90, 106] },
  { id: 'clearing', name: 'Across the clearing', note: '40 m with a steady crosswind. Aim off, or wind the sight.', station: 'lane', light: 'midday', targets: [T(40, 't80')], ends: 4, wind: { u: 3.0, dir: 180, gust: .22 }, stars: [66, 84, 102] },
  { id: 'mist', name: 'Morning mist', note: '50 m on the big face. Mist lies in the lane.', station: 'lane', light: 'mist', targets: [T(50, 't122')], ends: 4, wind: { u: 1.8, dir: -20, gust: .35 }, stars: [72, 92, 108] },
  { id: 'hollow', name: 'The hollow', note: 'Marked field targets, shot downhill and across the dip.', station: 'hollow', light: 'morning', targets: [T(24, 'f60', -7), T(38, 'f80', 6), T(60, 'f80', 0)], ends: 3, wind: { u: 1.2, dir: 0, gust: .4 }, stars: [22, 32, 42], rotate: true },
  { id: 'unmarked', name: 'Unmarked', note: 'Nobody tells you the distance. Judge it and set your sight.', station: 'hollow', light: 'golden', targets: [T(29, 'f60', 7), T(46, 'f80', -5), T(18, 'f60', -9), T(55, 'f80', 3)], ends: 4, wind: { u: 1.8, dir: 160, gust: .4 }, stars: [26, 38, 50], rotate: true, unmarked: true },
  { id: 'sixty', name: 'Sixty in gusts', note: '60 m. Wait for the lull or shoot through it.', station: 'lane', light: 'overcast', targets: [T(60, 't122')], ends: 4, wind: { u: 3.2, dir: 25, gust: .65 }, stars: [66, 86, 104] },
  { id: 'seventy', name: 'Seventy', note: 'The Olympic distance, with a quartering headwind.', station: 'lane', light: 'midday', targets: [T(70, 't122')], ends: 6, wind: { u: 3.0, dir: 140, gust: .35 }, stars: [96, 126, 153] },
  { id: 'last-light', name: 'Last light', note: '70 m, low sun, strong gusts, two minutes an end.', station: 'lane', light: 'golden', targets: [T(70, 't122')], ends: 6, wind: { u: 4.6, dir: 165, gust: .55, swing: .5 }, stars: [84, 114, 144], clock: 120 },
  { id: 'final', name: 'The final', note: 'A 70 m match. Win an end for 2 points; first to 6 takes gold.', station: 'lane', light: 'golden', targets: [T(70, 't122')], ends: 5, wind: { u: 2.8, dir: 10, gust: .5, swing: .4 }, clock: 120, match: { sigma: .175 }, stars: [6, 6, 6] },
];
export const RANGE = { id: 'range', name: 'Open range', station: 'lane', light: 'midday', ends: 99, free: true, wind: { u: 2, dir: 0, gust: .35 }, stars: [] };
