// [name, lat, lng, half-width of the patch in km]
export const PEAKS = [
  ['Half Dome, California', 37.7459, -119.5332, 3], ['Mount Rainier, Washington', 46.8523, -121.7603, 9], ['Mount Everest, Nepal', 27.9881, 86.925, 10],
  ['Matterhorn, Switzerland', 45.9763, 7.6586, 4.5], ['Mount Fuji, Japan', 35.3606, 138.7274, 11], ['Denali, Alaska', 63.0692, -151.007, 14],
  ['Longs Peak, Colorado', 40.2549, -105.616, 4], ['Mount Hood, Oregon', 45.3735, -121.6959, 8], ['Mount Washington, New Hampshire', 44.2706, -71.3033, 5], ['Kilimanjaro, Tanzania', -3.0674, 37.3556, 14],
].map(([name, lat, lng, km]) => ({ name, lat, lng, km }));
