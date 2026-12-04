"use strict";
const el=id=>document.getElementById(id);
const cities=AtlasData.cities;
const istNow=()=>new Date(Date.now()+19800000).toISOString().slice(0,13)+":00";
const dayOffset=(day,n)=>new Date(Date.parse(day+"T12:00Z")+n*86400000).toISOString().slice(0,10);
const labelDate=day=>day===istNow().slice(0,10)?"Today":new Date(day+"T12:00Z").toLocaleDateString("en-IN",{weekday:"short",day:"numeric",month:"short",timeZone:"Asia/Kolkata"});
const units={temp:"°C",low:"°C",rain:"mm",wind:"km/h"};
const metricNames={temp:"Maximum temperature",low:"Minimum temperature",rain:"Precipitation",wind:"Maximum wind"};
const format=(v,u)=>Number.isFinite(v)?Number(v.toFixed(1))+" "+u:"Unavailable";
const variables="temperature_2m,weather_code,rain,showers,precipitation_probability,wind_speed_10m,wind_direction_10m,cloud_cover";
const records=new Map();
let city=cities[0],time=istNow(),layer="temp",generation=0,searchSeq=0,marineSeq=0;
let pins=stored("pins"),recent=stored("recent");
function stored(key){
  try{const v=JSON.parse(localStorage.getItem("mausam."+key)||"[]");return Array.isArray(v)?v.filter(p=>typeof p.name==="string"&&Number.isFinite(p.lat)&&Number.isFinite(p.lon)):[];}catch{return [];}
}
function save(key,items){try{localStorage.setItem("mausam."+key,JSON.stringify(items));}catch{}}
function button(label,action){
  const b=document.createElement("button");b.type="button";b.textContent=label;b.onclick=action;return b;
}
function weather(code,night=false){
  if(!Number.isFinite(code))return ["","Condition unavailable"];
  if(code<=1)return [night?"☾":"☀",code===0?"Clear":"Mostly clear"];
  if(code<=3)return ["☁",code===2?"Partly cloudy":"Overcast"];
  if(code<=48)return ["≋","Fog"];
  if(code<=57)return ["☂","Drizzle"];
  if(code<=67)return ["☂","Rain"];
  if(code<=77||code===85||code===86)return ["❄","Snow"];
  if(code<=82)return ["☂","Showers"];
  return ["ϟ","Thunderstorm"];
}
function read(h,k,t=time){return AtlasMap.value(h,t,k);}
function dateOptions(){
  const today=istNow().slice(0,10);
  return Array.from({length:7},(_,i)=>dayOffset(today,i));
}
function changeDay(day){
  time=day===istNow().slice(0,10)?istNow():day+"T12:00";render();
}
function selectPlace(p,remember=true){
  city=cities.find(c=>c.id===p.id||Math.abs(c.lat-p.lat)<.001&&Math.abs(c.lon-p.lon)<.001)||p;
  if(!cities.includes(city))cities.push(city);
  if(remember){recent=[city,...recent.filter(c=>c.id!==city.id)].slice(0,6);save("recent",recent);}
  ++searchSeq;el("placeResults").replaceChildren();el("placeName").value="";el("placeStatus").textContent="";
  refresh();
}
function coordinates(lat,lon){
  if(lat<39-475/14||lat>39||lon<82.5-380/12.8||lon>82.5+380/12.8){el("placeStatus").textContent="Choose a point inside the regional map.";return;}
  lat=Number(lat.toFixed(4));lon=Number(lon.toFixed(4));
  const near=window.indiaPlaces.find(p=>Math.hypot(p[2]-lat,p[3]-lon)<.1);
  const name=near?"Near "+near[1]:lat.toFixed(2)+"°N, "+lon.toFixed(2)+"°E";
  selectPlace({id:"pin-"+lat+","+lon,name,lat,lon});
}
const paintMap=AtlasMap.mount(coordinates,stamp=>{time=stamp;render();});
function updateMap(force=false){
  const record=records.get(city.id);
  const series=layer==="sst"?record?.sea:record?.hourly;
  return paintMap(city,layer,time,read(series,layer),force);
}
async function loadMarine(){
  const seq=++marineSeq;
  if(layer!=="sst"||!AtlasMap.ocean(city.lat,city.lon))return;
  const r=records.get(city.id);
  try{const [h]=await AtlasMap.sample([city],"sea_surface_temperature",istNow().slice(0,10),true,7);
    if(seq===marineSeq){r.sea=h;r.seaError=false;render();}
  }catch{if(seq===marineSeq){r.seaError=true;render();}}
}
let previousCurrentHour=istNow();
function refresh(){
  if(time===previousCurrentHour)time=istNow();
  previousCurrentHour=istNow();
  const p=city,seq=++generation,today=istNow().slice(0,10);
  if(time.slice(0,10)<today)time=istNow();
  const r=records.get(p.id)||{};records.set(p.id,r);
  r.pending=new Set(["daily","hourly","aqi"]);r.errors={};r.seaError=false;
  function settle(key,task){
    task.then(v=>{if(seq===generation){r[key]=v;if(key==="hourly")r.hourlyUpdated=new Date();}})
      .catch(()=>{if(seq===generation)r.errors[key]=true;})
      .finally(()=>{if(seq===generation){r.pending.delete(key);render();}});
  }
  render();
  AtlasData.snapshot(p).then(v=>{if(seq===generation&&!r.daily&&v?.days.some(d=>d.date>=today)){r.daily=v;render();}}).catch(()=>{});
  settle("daily",AtlasData.load(p));
  settle("hourly",AtlasMap.sample([p],variables,today,false,7).then(rows=>rows[0]));
  settle("aqi",AtlasData.airQuality(p));
  loadMarine();
}
function waiting(target,on){target.classList.toggle("skeleton",Boolean(on));}
function render(){
  const r=records.get(city.id)||{},h=r.hourly,dates=dateOptions(),day=time.slice(0,10);
  const d=r.daily?.days.find(v=>v.date===day),temp=read(h,"temp");
  const options=[...new Map([...cities.slice(0,8),...pins,...recent,city].map(p=>[p.id,p])).values()];
  el("city").replaceChildren(...options.map(p=>new Option(p.name,p.id)));el("city").value=city.id;
  el("day").replaceChildren(...dates.map(v=>new Option(labelDate(v),v)));el("day").value=day;
  el("date").textContent=labelDate(day)+" · "+atlasClock(time)+" IST";
  el("mainValue").textContent=Number.isFinite(temp)?Math.round(temp):r.pending?.has("hourly")?"":"N/A";
  waiting(el("mainValue"),!Number.isFinite(temp)&&r.pending?.has("hourly"));
  el("mainUnit").hidden=!Number.isFinite(temp);
  const cond=weather(read(h,"weather_code"),time.slice(11,13)<6||time.slice(11,13)>=19);
  el("mainLabel").textContent=Number.isFinite(temp)?cond.join(" ")+" · "+(time===istNow()?"Current hour":"Forecast hour"):"Hourly air temperature";
  const [name,unit]=AtlasMap.layers[layer], sv=read(layer==="sst"?r.sea:h,layer);
  el("layerReading").textContent=layer==="temp"?"":layer==="sst"&&!AtlasMap.ocean(city.lat,city.lon)?"SST is available over the ocean." : "Open-Meteo point forecast · "+name+" · "+(layer==="sst"&&!r.sea&&!r.seaError?"Loading…":format(sv,unit));
  el("metrics").replaceChildren();
  for(const [label,v,u] of [["Day high",d?.temp,"°C"],["Night low",d?.low,"°C"],["Daily precipitation",d?.rain,"mm"],["Wind this hour",read(h,"wind"),"km/h"]]){
    const row=document.createElement("div");row.className="metric";row.textContent=label;
    const b=document.createElement("b");const pending=r.pending?.has(label.startsWith("Wind")?"hourly":"daily");
    b.textContent=Number.isFinite(v)||!pending?format(v,u):"";waiting(b,pending&&!Number.isFinite(v));row.append(b);el("metrics").append(row);
  }
  const aq=r.aqi?.value;
  const category=aq<=50?"Good":aq<=100?"Moderate":aq<=150?"Unhealthy for sensitive groups":aq<=200?"Unhealthy":aq<=300?"Very unhealthy":"Hazardous";
  el("aqi").textContent=Number.isFinite(aq)?aq+" · "+category:r.pending?.has("aqi")?"":"Unavailable";
  waiting(el("aqi"),!Number.isFinite(aq)&&r.pending?.has("aqi"));
  el("aqiTime").textContent=r.aqi?"CAMS · "+atlasLocalStamp(r.aqi.time)+" IST"+(r.errors?.aqi?" · refresh failed":""):"";
  const alerts=[],prob=read(h,"precipitation_probability"),wind=read(h,"wind");
  if(aq>150)alerts.push("Elevated US AQI · "+aq);
  if(prob>=75)alerts.push(prob+"% precipitation chance at "+atlasClock(time));
  if(wind>=40)alerts.push("Strong winds · "+format(wind,"km/h")+" at "+atlasClock(time));
  el("alerts").textContent=alerts.join("  •  ");
  el("source").textContent=r.errors?.hourly?"Hourly refresh unavailable":r.hourlyUpdated?"Hourly data · Open-Meteo":"Open-Meteo forecast";
  el("updated").textContent=r.hourlyUpdated?"Updated "+atlasInstantStamp(r.hourlyUpdated)+" IST":"";
  const pinned=pins.some(p=>p.id===city.id);el("pin").textContent=pinned?"★ Pinned":"☆ Pin location";el("pin").setAttribute("aria-pressed",pinned);
  el("saved").replaceChildren(...pins.map(p=>button("★ "+p.name,()=>selectPlace(p))));
  updateMap();
  renderComparison(d,r);
  renderTimeline(dates,r);
}
function dailyBlend(day){
  if(!day)return null;
  return {...day,temp:"blendTemp" in day?day.blendTemp:day.temp};
}
function renderComparison(d,r){
  const rows=el("rows");rows.replaceChildren();
  el("comparisonStatus").textContent=city.name+" · "+labelDate(time.slice(0,10))+" · "+(d?r.daily.source||"Open-Meteo":r.pending?.has("daily")?"Loading model runs…":"Model forecast unavailable for this date");
  el("method").textContent=d?r.daily.method:"";el("quality").replaceChildren();
  if(!d)return;
  const models=Object.entries(d.models||{}).filter(([name])=>name!=="IMD");
  const row=(name,values,cls="")=>{
    const tr=rows.insertRow();tr.className=cls;tr.insertCell().textContent=name;
    Object.entries(units).forEach(([key,u])=>{tr.insertCell().textContent=format(values[key],u);});
  };
  models.forEach(([name,v])=>row(name,v));
  if(d.models.IMD)row("IMD guidance",d.models.IMD);
  row("Forecast blend",dailyBlend(d),"blend");
  const details=document.createElement("details"),summary=document.createElement("summary");
  summary.textContent="How the blend is weighted";details.append(summary);
  details.open=weightsOpen;details.ontoggle=()=>{if(details.isConnected)weightsOpen=details.open;};
  for(const [k,label] of Object.entries(metricNames)){
    const ev=r.daily.evaluation?.[k],p=document.createElement("p");
    p.textContent=label+" · "+(ev?.weights?Object.entries(ev.weights).map(([m,w])=>m+" "+Math.round(100*w)+"%").join(" / "):"Equal weights across available models");
    if(Number.isFinite(ev?.mae))p.textContent+=" · Test MAE "+format(ev.mae,units[k])+" across "+ev.n+" days (equal weights "+format(ev.baselineMae,units[k])+")";
    details.append(p);
  }
  const note=document.createElement("p");note.textContent="Weights are fitted per metric against ERA5 reanalysis using previous-day forecasts.";details.append(note);el("quality").append(details);
}
let weightsOpen=true;
function renderTimeline(dates,r){
  const h=r.hourly,day=time.slice(0,10),today=istNow().slice(0,10);
  el("outlook").replaceChildren(...dates.map(v=>{
    const d=dailyBlend(r.daily?.days.find(item=>item.date===v)),code=h?.daily?.weather_code?.[h.daily.time.indexOf(v)];
    const b=button(labelDate(v),()=>changeDay(v)),condition=document.createElement("span"),temps=document.createElement("strong"),rain=document.createElement("small");
    condition.textContent=weather(code).join(" ");temps.textContent=d?format(d.temp,"°C")+" / "+format(d.low,"°C"):r.pending?.has("daily")?"":"Daily data unavailable";
    waiting(temps,!d&&r.pending?.has("daily"));rain.textContent=d?format(d.rain,"mm")+" precip.":"";
    b.append(condition,temps,rain);b.setAttribute("aria-pressed",v===day);return b;
  }));
  const strip=el("hours"),scroll=strip.scrollLeft;
  el("hourTitle").textContent=day===today?"Next 48 hours · IST":labelDate(day)+" · hourly forecast (IST)";
  const times=(h?.time||[]).filter(t=>day===today?t>=istNow():t.startsWith(day)).slice(0,day===today?48:24);
  strip.replaceChildren(...times.map(t=>{
    const b=button((t.endsWith("T00:00")?labelDate(t.slice(0,10))+" ":"")+atlasClock(t),()=>{time=t;render();});
    const v=document.createElement("strong");v.textContent=format(read(h,"temp",t),"°C");b.append(v);b.setAttribute("aria-pressed",t===time);return b;
  }));strip.scrollLeft=scroll;
  if(!times.length)strip.textContent=r.pending?.has("hourly")?"Loading hourly forecast…":"Hourly forecast unavailable.";
}
el("day").onchange=e=>changeDay(e.target.value);
el("city").onchange=e=>selectPlace([...cities,...pins,...recent].find(p=>p.id===e.target.value));
el("pin").onclick=()=>{pins=pins.some(p=>p.id===city.id)?pins.filter(p=>p.id!==city.id):[city,...pins];save("pins",pins);render();};
el("retry").onclick=refresh;
el("coverage").onclick=()=>updateMap(true);
document.querySelectorAll("[data-key]").forEach(b=>b.onclick=()=>{
  layer=b.dataset.key;document.querySelectorAll("[data-key]").forEach(n=>n.setAttribute("aria-pressed",n===b));
  render();loadMarine();
});
const aliases={bangalore:"bengaluru",bombay:"mumbai",madras:"chennai",calcutta:"kolkata"};
function suggestions(places){
  el("placeResults").replaceChildren(...places.slice(0,8).map(p=>button(p.label||p.name,()=>selectPlace(p))));
}
function localSearch(q){
  q=aliases[q]||q;if(!q)return recent;
  return window.indiaPlaces.map(([id,name,lat,lon])=>{
    const n=name.toLowerCase();let i=0;for(const c of n)if(c===q[i])i++;
    const score=n===q?0:n.startsWith(q)?1:n.includes(q)?2:i===q.length?3:9;
    return {id:"geo-"+id,name,lat,lon,score};
  }).filter(p=>p.score<9).sort((a,b)=>a.score-b.score||a.name.length-b.name.length);
}
el("placeName").onfocus=()=>{if(!el("placeName").value)suggestions(recent);};
el("placeName").oninput=e=>{++searchSeq;el("placeStatus").textContent="";suggestions(localSearch(e.target.value.trim().toLowerCase()));};
el("placeForm").onsubmit=async e=>{
  e.preventDefault();const seq=++searchSeq,q=el("placeName").value.trim();
  const coords=q.match(/^([+-]?\d+(?:\.\d+)?)\s*,\s*([+-]?\d+(?:\.\d+)?)$/);
  if(coords){coordinates(+coords[1],+coords[2]);return;}
  const local=localSearch(q.toLowerCase());suggestions(local);
  try{const found=await AtlasData.searchCities(q);if(seq!==searchSeq)return;
    const unique=new Map();
    for(const p of [...found,...local])if(!unique.has(p.id))unique.set(p.id,p);
    suggestions([...unique.values()]);
    el("placeStatus").textContent=found.length||local.length?"Select a place":"No matches.";
  }catch{if(seq===searchSeq)el("placeStatus").textContent=local.length?"Showing local matches":"Place search unavailable.";}
};
renderCyclone(el("cyclone"));refresh();
setInterval(()=>{if(!document.hidden){updateMap(true);refresh();}},900000);
