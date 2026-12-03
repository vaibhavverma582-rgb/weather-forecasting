"use strict";
const el = id => document.getElementById(id);
const cities = AtlasData.cities;
const forecasts = new Map();
const fields = {
  temp: ["Maximum temperature", "°C"],
  low: ["Minimum temperature", "°C"],
  rain: ["Daily precipitation", "mm"],
  wind: ["Maximum wind", "km/h"]
};
let selected = 0, metric = "temp", day = 0, loading = false, message = "";
function available(i) { return forecasts.get(cities[i].id); }
function format(v) { return Number.isFinite(v) ? v.toFixed(1) : "—"; }
function dateLabel(s, long = false) {
  return new Date(s + "T12:00:00+05:30").toLocaleDateString("en-IN", {
    weekday: long ? "long" : "short", month: "short", day: "numeric", timeZone: "Asia/Kolkata"
  });
}
function selectCity(i) {
  selected = i; el("city").value = cityKeys[i]; el("mapCity").value = cityKeys[i]; render(); refresh(false);
}
let request = 0;
async function refreshAirQuality(city,seq) {
  el("aqi").textContent="Loading…";
  el("aqiTime").textContent="";
  try {
    const {value,time}=await AtlasData.airQuality(city);
    if(seq!==request) return;
    const bands=[[50,"Good"],[100,"Moderate"],[150,"Unhealthy for sensitive groups"],
      [200,"Unhealthy"],[300,"Very unhealthy"],[Infinity,"Hazardous"]];
    el("aqi").textContent=value+" · "+bands.find(([limit])=>value<=limit)[1];
    el("aqiTime").textContent="CAMS model estimate via Open-Meteo · "+time.replace("T"," ")+" IST";
  } catch {
    if(seq===request) el("aqi").textContent="Unavailable";
  }
}
async function refresh(force) {
  const seq = ++request, i = selected;
  loading = true; message = ""; render();
  void refreshAirQuality(cities[i],seq);
  try {
    const data = await AtlasData.load(cities[i], force);
    if (data?.days?.length) forecasts.set(cities[i].id, data);
    else throw Error("Forecast unavailable");
  } catch { if (request === seq) message = "Live update unavailable"; }
  if (request === seq) { loading = false; render(); }
}
function render() {
  const data = available(selected), days = data?.days || [];
  if (day >= days.length) day = 0;
  const d = days[day];
  el("day").replaceChildren(...days.map((x,i) => new Option(dateLabel(x.date),i)));
  el("day").value = day; el("day").disabled = !d;
  const mapValues = cities.map((_,i) => available(i)?.days.find(x => x.date === d?.date)?.[metric] ?? null);
  drawAtlasMap(el("map"),cities,selected,mapValues,metric,selectCity,(lat,lon)=>{
    chooseCoordinates(lat,lon,true);
  },d?.date,choosePlace,d?.low);
  const [label,unit] = fields[metric];
  el("layerLabel").textContent = (metric==="temp" ? "Max / min temperature" : label) + " · " + unit;
  el("mainValue").textContent = format(d?.[metric]); el("mainUnit").textContent = unit;
  el("mainLabel").textContent = label; el("date").textContent = d ? dateLabel(d.date,true) : "Forecast pending";
  el("metrics").innerHTML = Object.entries(fields).filter(([k]) => k !== metric).map(([k,[l,u]]) =>
    '<div class="metric"><span>'+l+'</span><b>'+format(d?.[k])+' '+u+'</b></div>').join("");
  el("source").textContent = [data?.source,loading ? "Checking live data…" : message].filter(Boolean).join(" · ") || "Data unavailable";
  el("updated").textContent = data?.updated ? [data.provider, data.imd, "Retrieved " + new Date(data.updated).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})+" IST"].filter(Boolean).join(" · ") : "";
  const models = d ? Object.entries(d.models || {}) : [];
  if(d) models.push([d.models?.IMD ? "Selected forecast (IMD temperature)" : "Forecast blend",d]);
  el("rows").replaceChildren(...models.map(([name,values]) => {
    const row = document.createElement("tr");
    [name,...Object.keys(fields).map(k => format(values[k])+" "+fields[k][1])].forEach(v => {
      const cell = row.insertCell(); cell.textContent = v;
    }); return row;
  }));
  el("method").textContent = data?.method || "";
  const retrieval=data?.updated ? new Date(data.updated).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})+" IST" : "";
  el("comparisonStatus").textContent=[cities[selected].name,d?.date,
    loading?"Checking latest model runs…":message,data?.source,retrieval && "Retrieved "+retrieval,
    "Auto-refresh every 15 min"].filter(Boolean).join(" · ");
  const ev = data?.evaluation?.[metric];
  const quality = el("quality");
  quality.textContent = "";
  if (Number.isFinite(ev?.mae)) {
    const title = document.createElement("strong");
    title.textContent = label + " · Learned model weights";
    const weights = document.createElement("div"); weights.className = "weights";
    for (const [name, weight] of Object.entries(ev.weights)) {
      const item = document.createElement("span");
      item.textContent = name + " " + Math.round(weight * 100) + "%";
      weights.append(item);
    }
    const summary = document.createElement("p");
    summary.textContent = "24-hour lead against ERA5 reanalysis. Trained on "+ev.trainN+" days and tested on "+ev.n+" later days ("+ev.testStart+" to "+ev.testEnd+"). Mean absolute error: "+ev.mae.toFixed(2)+" "+unit+" for the blend and "+ev.baselineMae.toFixed(2)+" "+unit+" for the equal-weight baseline. The same weights are used for later forecast days.";
    quality.append(title,weights,summary);
  } else quality.textContent = loading ? "Checking historical model performance…" : "Insufficient historical data for this comparison.";
  el("outlook").replaceChildren(...days.map((x,i) => {
    const b=document.createElement("button"); b.textContent=dateLabel(x.date);
    const v=document.createElement("strong"); v.textContent=metric==="temp" ? "Max "+format(x.temp)+" °C · Min "+format(x.low)+" °C" : format(x[metric])+" "+unit;b.append(v);
    b.setAttribute("aria-pressed",i===day); b.onclick=()=>{day=i;render()};return b;
  }));
}
function directoryPlace([id,name,lat,lon]){
  return {id:"geo-"+id,name,lat,lon,label:name};
}
function chooseCoordinates(lat,lon,mapTap=false){
  let nearest, distanceKm=Infinity;
  const lonScale=Math.cos(lat*Math.PI/180);
  for(const p of window.indiaPlaces){
    const km=111.2*Math.hypot(p[2]-lat,(p[3]-lon)*lonScale);
    if(km<distanceKm){nearest=p;distanceKm=km;}
  }
  if(!nearest || distanceKm>75){
    el("placeStatus").textContent="No nearby Indian place found. Tap closer to a town or search by name.";
    return;
  }
  const place=directoryPlace(nearest);
  if(mapTap){
    choosePlace(place);
    el("placeStatus").textContent="Selected "+place.name+" · "+distanceKm.toFixed(1)+" km from the tapped point.";
  }else{
    const name="Point near "+place.name;
    choosePlace({id:"pin-"+lat+","+lon,name,label:name,lat,lon});
    el("placeStatus").textContent=name+" · Forecast for the entered coordinates.";
  }
}
function choosePlace(place){
  let i=cities.findIndex(c=>c.id===place.id || (!place.id.startsWith("pin-") && c.name.toLowerCase()===place.name.toLowerCase() &&
    Math.abs(c.lat-place.lat)<0.12 && Math.abs(c.lon-place.lon)<0.12));
  if(i<0){
    i=cities.push(place)-1;
    cityKeys[i]=registerLocation(place);
  }
  searchSequence++;el("placeResults").replaceChildren();el("placeStatus").textContent=place.label;
  selectCity(i);
}
const directoryById=new Map(window.indiaPlaces.map(p=>["geo-"+p[0],p]));
const collator = new Intl.Collator("en-IN",{sensitivity:"base",numeric:true});
const selectors=[el("city"),el("mapCity")];
const cityKeys=[];
function registerLocation(place){
  if(directoryById.has(place.id)) return place.id;
  if(!place.id.startsWith("pin-")){
    const match=window.indiaPlaces.find(p=>collator.compare(p[1],place.name)===0 &&
      Math.abs(p[2]-place.lat)<0.12 && Math.abs(p[3]-place.lon)<0.12);
    if(match) return "geo-"+match[0];
  }
  for(const selector of selectors){
    const next=Array.from(selector.options).find(o=>collator.compare(o.text,place.name)>0);
    selector.add(new Option(place.name,place.id),next || null);
  }
  return place.id;
}
const ordered=[...window.indiaPlaces].sort((a,b)=>collator.compare(a[1],b[1]));
for(const selector of selectors){
  const options=document.createDocumentFragment();
  for(const [id,name] of ordered) options.append(new Option(name,"geo-"+id));
  selector.replaceChildren(options);
  selector.onchange=()=>{
    const i=cityKeys.indexOf(selector.value);
    if(i>=0) selectCity(i);
    else choosePlace(directoryPlace(directoryById.get(selector.value)));
  };
}
cities.forEach((c,i)=>{cityKeys[i]=registerLocation(c);});
for(const selector of selectors) selector.value=cityKeys[selected];
let searchSequence = 0;
el("placeName").oninput = () => {
  searchSequence++;
  el("placeResults").replaceChildren();
  el("placeStatus").textContent = "";
};
el("placeForm").onsubmit = async event => {
  event.preventDefault();
  const seq = ++searchSequence;
  const name = el("placeName").value.trim();
  const coords=name.match(/^([+-]?\d+(?:\.\d+)?)\s*,\s*([+-]?\d+(?:\.\d+)?)$/);
  if(coords){chooseCoordinates(Number(coords[1]),Number(coords[2]));return;}
  el("placeResults").replaceChildren();
  if (name.length < 2) {el("placeStatus").textContent="Enter at least two letters.";return;}
  el("placeStatus").textContent = "Searching India…";
  try {
    const matches = await AtlasData.searchCities(name);
    if (seq !== searchSequence) return;
    el("placeStatus").textContent = matches.length ? "Select a location" : "No matches. Try another spelling.";
    for (const place of matches) {
      const b=document.createElement("button"); b.type="button"; b.textContent=place.label;
      b.onclick=()=>choosePlace(place);
      el("placeResults").append(b);
    }
  } catch {
    if(seq===searchSequence) el("placeStatus").textContent="City search unavailable. Check your connection and try again.";
  }
};
el("day").onchange=e=>{day=Number(e.target.value);render()};
document.querySelectorAll("[data-key]").forEach(b=>b.onclick=()=>{
  metric=b.dataset.key; document.querySelectorAll("[data-key]").forEach(x=>x.setAttribute("aria-pressed",x===b));render();
});
renderCyclone(el("cyclone"));
(async()=>{
  await Promise.all(cities.map(async c=>{try{const d=await AtlasData.snapshot(c);if(d?.days?.length)forecasts.set(c.id,d)}catch{}}));
  render(); refresh(false);
  setInterval(() => { if (!document.hidden && !loading) refresh(true); }, 900000);
})();
