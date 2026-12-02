import { db, ensureSignedIn } from "./firebase.js";
import {
  collection, doc, setDoc, updateDoc, serverTimestamp, Timestamp
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";


let points = [];
try { points = JSON.parse(localStorage.getItem("points")) || []; } catch (e) {}
let watchId = null;
let lastTs = 0;

let tripRef = null;
let tripPoints = 0;

function showCloudError(e) {
  document.getElementById("msg").textContent = "Cloud upload error: " + e.message;
}

const stations = [
  "Malahide",
  "Portmarnock",
  "Clongriffin",
  "Howth",
  "Sutton",
  "Bayside",
  "Howth Junction & Donaghmede",
  "Kilbarrack",
  "Raheny",
  "Harmonstown",
  "Killester",
  "Clontarf Road",
  "Dublin Connolly",
  "Tara Street",
  "Dublin Pearse",
  "Grand Canal Dock",
  "Lansdowne Road",
  "Sandymount",
  "Sydney Parade",
  "Booterstown",
  "Blackrock",
  "Seapoint",
  "Salthill & Monkstown",
  "Dun Laoghaire",
  "Sandycove & Glasthule",
  "Glenageary",
  "Dalkey",
  "Killiney",
  "Shankill",
  "Woodbrook",
  "Bray",
  "Greystones"
];

const fromDropdown = document.querySelector("#fromStation");
const toDropdown = document.querySelector("#toStation");

for (const station of stations) {
  fromDropdown.add(new Option(station, station));
  toDropdown.add(new Option(station, station));
}
document.getElementById("count").textContent = points.length;

function save() {
  try { localStorage.setItem("points", JSON.stringify(points)); }
  catch (e) { document.getElementById("msg").textContent = "Phone storage full - download the CSV now."; }
}

// yyyy-mm-dd hh:mm:ss in local time
function formatTime(ts) {
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

// convert points saved before the format change (ISO, e.g. 2026-10-21T11:29:23.495Z)
for (const p of points) {
  if (p.time && p.time.includes("T")) p.time = formatTime(Date.parse(p.time));
}
save();

function onPosition(pos) {
  const c = pos.coords;
  document.getElementById("speed").textContent = c.speed == null ? "--" : (c.speed * 3.6).toFixed(0);
  document.getElementById("acc").textContent = Math.round(c.accuracy) + " m";

  if (pos.timestamp - lastTs < document.getElementById("interval").value * 1000) return;
  lastTs = pos.timestamp;
  points.push({
    time: formatTime(pos.timestamp),
    from_station: fromDropdown.value,
    to_station: toDropdown.value,
    lat: c.latitude,
    lon: c.longitude,
    accuracy_m: c.accuracy,
    speed_mps: c.speed,
  });
  save();
  if (tripRef) {
    tripPoints++;
    setDoc(doc(collection(tripRef, "points")), {
      gps_time: Timestamp.fromMillis(pos.timestamp), 
      server_time: serverTimestamp(),
      lat: c.latitude,
      lon: c.longitude,
      accuracy_m: c.accuracy,
      speed_mps: c.speed,
    }).catch(showCloudError);
  }
  document.getElementById("count").textContent = points.length;
}

document.getElementById("start").onclick = async () => {
  if (!navigator.geolocation) { document.getElementById("msg").textContent = "No geolocation in this browser."; return; }
  if (!fromDropdown.value || !toDropdown.value) { document.getElementById("msg").textContent = "Pick both stations first."; return; }
  document.getElementById("start").disabled = true;
  document.getElementById("lastTrip").disabled = true;   // leaving the page would stop the recording
  document.getElementById("viewMap").hidden = true;   // the old trip's link

  try {
    const user = await ensureSignedIn();
    tripRef = doc(collection(db, "trips"));
    tripPoints = 0;
    setDoc(tripRef, {
      // Each phone gets its own anonymous uid, so with several people riding at once
      // the cloud side can tell whose trip is whose. Replayed trips set simulated: true.
      uid: user.uid,
      simulated: false,
      from_station: fromDropdown.value,
      to_station: toDropdown.value,
      interval_s: Number(document.getElementById("interval").value),
      started_at: serverTimestamp(),
    }).catch(showCloudError);
  } catch (e) {
    tripRef = null;               // keep recording locally even if sign-in fails
    showCloudError(e);
  }

  watchId = navigator.geolocation.watchPosition(onPosition,
    (err) => { document.getElementById("msg").textContent = "GPS error: " + err.message; },
    { enableHighAccuracy: true, maximumAge: 0 });
  document.getElementById("stop").disabled = false;
  if (tripRef) document.getElementById("msg").textContent = "Recording + uploading - keep the screen on.";
};


document.getElementById("stop").onclick = () => {
  navigator.geolocation.clearWatch(watchId);
  if (tripRef) {
    updateDoc(tripRef, { ended_at: serverTimestamp(), point_count: tripPoints }).catch(showCloudError);
    // ended_at is what sets off the analysis, so offer a link to this trip's map
    const mapButton = document.getElementById("viewMap");
    mapButton.onclick = () => { location.href = "map.html?trip=" + mapButton.dataset.trip; };
    mapButton.dataset.trip = tripRef.id;
    mapButton.hidden = false;
    tripRef = null;
  }

  document.getElementById("start").disabled = false;
  document.getElementById("lastTrip").disabled = false;
  document.getElementById("stop").disabled = true;
  document.getElementById("msg").textContent = "Stopped.";
};

// map.html with no ?trip= shows the most recent analysed trip
document.getElementById("lastTrip").onclick = () => { location.href = "map.html"; };

document.getElementById("download").onclick = () => {
  const cols = ["time", "from_station", "to_station", "lat", "lon", "accuracy_m", "speed_mps"];
  const lines = [cols.join(",")].concat(
    points.map((p) => cols.map((k) => (p[k] == null ? "" : `"${String(p[k]).replace(/"/g, '""')}"`)).join(","))
  );
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
  a.download = "gps_" + new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-") + ".csv";
  a.click();
};

document.getElementById("clear").onclick = () => {
  if (!confirm("Delete all saved points? Download the CSV first.")) return;
  points = [];
  save();
  document.getElementById("count").textContent = 0;
};