import { db, ensureSignedIn } from "./firebase.js";
import {
  collection, query, orderBy, limit, getDocs
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

// Draws the most recent result written by the analyse_trip Cloud Function.

const map = L.map("map").setView([53.35, -6.2], 11);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  attribution: "&copy; OpenStreetMap contributors",
}).addTo(map);

function show(lines) {
  document.getElementById("result").textContent = lines.join("\n");
}

await ensureSignedIn();   // the rules only allow signed-in reads
const snap = await getDocs(query(collection(db, "trip_analysis"), orderBy("analysed_at", "desc"), limit(1)));

if (snap.empty) {
  show(["No trips analysed yet."]);
} else {
  const t = snap.docs[0].data();

  const track = (t.track || []).map((p) => [p.lat, p.lon]);
  if (track.length) {
    L.polyline(track, { color: "blue" }).addTo(map);
    map.fitBounds(track);
  }
  // One pair per snapshot, already in time order: where I was (green) and where the
  // API said the train was (orange), joined by a grey line and numbered 1, 2, 3...
  (t.comparisons || []).forEach((c, i) => {
    const when = c.time.toDate().toLocaleTimeString();
    const popup = `#${i + 1} at ${when}<br>${Math.round(c.distance_m)} m apart`;

    L.polyline([[c.phone_lat, c.phone_lon], [c.api_lat, c.api_lon]], { color: "grey", weight: 1 })
      .addTo(map);
    L.circleMarker([c.phone_lat, c.phone_lon], { radius: 5, color: "green" })
      .bindPopup(popup).addTo(map);
    L.circleMarker([c.api_lat, c.api_lon], { radius: 6, color: "orangered" })
      .bindPopup(popup)
      .bindTooltip(String(i + 1), { permanent: true, direction: "right" })
      .addTo(map);
  });

  const lines = [`${t.from_station} to ${t.to_station}: ${t.status}`];
  if (t.status === "matched") {
    lines.push(`Train ${t.train_code}, ${t.delay_last_min} min late`);
    lines.push(`Median distance to the API position: ${Math.round(t.match_distance_median_m)} m`);
  }
  show(lines);
}
