import 'dart:math' as math;

/// Fare rules shared by the Ride and Parcel screens.
///
/// These match the estimates Meera Foodi used before the redesign (v1.4):
///  * ride: `round5(base + perKm × km)`
///  * parcel: `round5(base + 14 × km)`
/// Distances come from the Worker `/v1/route` endpoint; the time shown comes
/// from that route when available and falls back to the vehicle speed.
int mfRound5(num value) => (value / 5).round() * 5;

int mfRideFare({required num base, required num perKm, required double km}) => mfRound5(base + perKm * km);

/// Per-kilometre charge applied to parcel deliveries.
const double mfParcelPerKm = 14;

int mfParcelFare({required num base, required double km}) => mfRound5(base + km * mfParcelPerKm);

int mfFallbackRideMinutes(num speedKmh, double km) {
  if (speedKmh <= 0) return 5;
  return math.max(5, (km / speedKmh * 60).round() + 3);
}

int mfFallbackParcelMinutes(double km) => math.max(12, (km / 18 * 60).round() + 8);

/// Rounds a distance to one decimal place for display and fare maths.
double mfRoundKm(double km) => (km * 10).round() / 10;
