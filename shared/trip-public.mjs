// The public travel snapshot.
//
// The admin owns the source itinerary, including dates, notes and tentative
// stops. The public site gets a deliberately boring, date-free copy: places in
// route order and their coordinates for the map. It is built from the source
// data, but the browser never receives anything that can turn back into a
// schedule, and the output does not change with the current date.

/** A stop may be part of the public snapshot only once it is no longer tentative. */
export function isPublishable(stop) {
  return stop?.tentative !== true;
}

function placeFields(stop) {
  return {
    name: stop.name,
    country: stop.country,
    cc: stop.cc,
    lat: stop.lat,
    lon: stop.lon,
  };
}

/** Reduce the authenticated itinerary to the permanent public snapshot. */
export function publicTrip(tripData) {
  return {
    stops: tripData.stops.filter(isPublishable).map(placeFields),
  };
}
