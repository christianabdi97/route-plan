// Chery Q model. SoC values are fractions 0-1.
export const CHERY_Q = {
  name: 'Chery Q',
  usableKwh: 41,
  dcMaxKw: 85,
  acMaxKw: 11,
  connectorDc: 'CCS2',
  massKg: 1550,
  plugMin: 2,
  stopPenaltyMin: 10, // hidden cost per stop, optimisation only, never displayed
  consumptionFactor: 1.0,
  // [fromSoc, toSoc, kW]
  curve: [[0, 0.3, 80], [0.3, 0.5, 85], [0.5, 0.7, 75], [0.7, 0.8, 55], [0.8, 0.9, 30], [0.9, 1.0, 12]],
};

// Minutes of pure charging (excludes the fixed plug-in time, see car.plugMin).
export function chargeMinutes(car, fromSoc, toSoc, stationKw) {
  if (toSoc <= fromSoc) return 0;
  const cap = stationKw > 0 ? stationKw : car.dcMaxKw;
  let hours = 0;
  for (const [a, b, kw] of car.curve) {
    const lo = Math.max(a, fromSoc), hi = Math.min(b, toSoc);
    if (hi <= lo) continue;
    hours += ((hi - lo) * car.usableKwh) / Math.min(kw, cap, car.dcMaxKw);
  }
  return hours * 60;
}

// kWh per km on flat road at a given speed (before elevation).
export function kwhPerKm(car, speedKmh) {
  return (0.1275 + 2.75e-6 * speedKmh * speedKmh) * (car.consumptionFactor ?? 1);
}
