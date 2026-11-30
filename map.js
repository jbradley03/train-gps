import { db, ensureSignedIn } from "./firebase.js";
import {
  collection, doc, query, orderBy, limit, getDocs, onSnapshot
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

// Draws the analysis of ?trip=<id>, or the most recent one

const map = L.map("map").setView([53.35, -6.2], 11);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  attribution: "&copy; OpenStreetMap contributors",
}).addTo(map);

function show(lines) {
  document.getElementById("result").textContent = lines.join("\n");
}

function draw(t) {
  const track = (t.track || []).map((p) => [p.lat, p.lon]);
  if (track.length) {
    L.polyline(track, { color: "blue" }).addTo(map);
    map.fitBounds(track);
  }

  // one green (phone) / orange (API) pair per snapshot; numbers only shown if not too many
  const comps = t.comparisons || [];
  const labelAll = comps.length <= 25;
  comps.forEach((c, i) => {
    const when = c.time.toDate().toLocaleTimeString();
    const popup = `#${i + 1} at ${when}<br>${Math.round(c.distance_m)} m apart`;

    L.polyline([[c.phone_lat, c.phone_lon], [c.api_lat, c.api_lon]], { color: "grey", weight: 1 })
      .addTo(map);
    L.circleMarker([c.phone_lat, c.phone_lon], { radius: 5, color: "green" })
      .bindPopup(popup).addTo(map);
    const apiDot = L.circleMarker([c.api_lat, c.api_lon], { radius: 6, color: "orangered" })
      .bindPopup(popup).addTo(map);
    if (labelAll) apiDot.bindTooltip(String(i + 1), { permanent: true, direction: "right" });
  });

  const lines = [`${t.from_station} to ${t.to_station}: ${t.status}`];
  if (t.status === "matched") {
    lines.push(`Train ${t.train_code}, ${t.delay_last_min} min late`);
    lines.push(`Median distance to the API position: ${Math.round(t.match_distance_median_m)} m`);
  }
  if (t.api_lag_mean_s != null) {
    lines.push(`API reported departures ${t.api_lag_mean_s} s after the train left, on average `
      + `(${t.departures.length} stations)`);
  }
  show(lines);
}

await ensureSignedIn();   // the rules only allow signed-in reads
const tripId = new URLSearchParams(location.search).get("trip");

if (tripId) {
  // wait for the Cloud Function to write it
  show(["Waiting for the analysis of this trip..."]);
  const stopListening = onSnapshot(doc(db, "trip_analysis", tripId), (snap) => {
    if (!snap.exists()) return;
    stopListening();
    draw(snap.data());
  });
} else {
  const snap = await getDocs(query(collection(db, "trip_analysis"), orderBy("analysed_at", "desc"), limit(1)));
  if (snap.empty) show(["No trips analysed yet."]);
  else draw(snap.docs[0].data());
}
