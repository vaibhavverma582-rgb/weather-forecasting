/* Point forecasts over public-domain Natural Earth terrain and coastlines. */
(() => {
  "use strict";
  const ns = "http://www.w3.org/2000/svg";
  const terrainUrl = new URL("india-terrain.webp", document.currentScript.src).href;
  const px = lon => 380 + (lon - 82.5) * 12.8;
  const py = lat => (39 - lat) * 14;
  const layers = {
    temp: {unit:"°C", color:"#a75526"},
    rain: {unit:"mm", color:"#087674"},
    wind: {unit:"km/h", color:"#4b5790"}
  };
  const labelPositions = {
    mumbai:"left", ahmedabad:"left", bengaluru:"left",
    guwahati:"right", chennai:"right", kolkata:"right"
  };
  const countryLabels = [
    ["PAKISTAN",67.5,30.1], ["CHINA",91.6,34.9], ["NEPAL",83.9,28.65],
    ["INDIA",79.7,23.4], ["MYANMAR",97.5,21.4], ["SRI LANKA",83.0,7.3]
  ];

  function element(type, attrs = {}, value) {
    const item = document.createElementNS(ns,type);
    for (const [key,val] of Object.entries(attrs)) item.setAttribute(key,val);
    if (value !== undefined) item.textContent = value;
    return item;
  }

  const cache=new Map();
  let zoom=1, centerX=380, centerY=237, timer;
  window.drawAtlasMap = function(container,cities,selectedIndex,values,metric,onSelect,onPoint,date,onPlace,selectedLow) {
    const layer=layers[metric], selected=cities[selectedIndex];
    const compact=container.clientWidth<540;
    const base=compact?{x:163,y:15,w:440,h:460}:{x:0,y:0,w:760,h:475};
    const view={w:base.w/zoom,h:base.h/zoom};
    view.x=zoom===1?base.x:Math.max(0,Math.min(760-view.w,centerX-view.w/2));
    view.y=zoom===1?base.y:Math.max(0,Math.min(475-view.h,centerY-view.h/2));
    function redraw(){window.drawAtlasMap(container,cities,selectedIndex,values,metric,onSelect,onPoint,date,onPlace,selectedLow);}
    document.getElementById("zoomIn").onclick=()=>{
      if(zoom===1){centerX=px(selected.lon);centerY=py(selected.lat);}
      zoom=Math.min(64,zoom*2);redraw();
    };
    document.getElementById("zoomOut").onclick=()=>{zoom=Math.max(1,zoom/2);redraw();};
    document.getElementById("zoomIn").disabled=zoom===64;
    document.getElementById("zoomOut").disabled=zoom===1;
    const svg = element("svg",{
      viewBox:[view.x,view.y,view.w,view.h].join(" "),width:"100%",height:"100%",
      role:"group","aria-label":"India forecast map, clickable city forecasts"
    });
    svg.style.cssText = "display:block;width:100%;height:auto;background:#b5d5d5;font-family:inherit";
    svg.append(element("title",{},"India forecast stations"),element("image",{
      href:terrainUrl,x:0,y:0,width:760,height:475
    }));
    const grid = element("g",{stroke:"#527c77","stroke-opacity":".14","stroke-dasharray":"2 6"});
    for (let lon=60;lon<=105;lon+=5) grid.append(element("line",{x1:px(lon),x2:px(lon),y1:0,y2:475}));
    for (let lat=5;lat<=40;lat+=5) grid.append(element("line",{x1:0,x2:760,y1:py(lat),y2:py(lat)}));
    svg.append(grid);
    let start,dragged=false;
    svg.style.touchAction=zoom>1?"none":"pan-y";
    svg.addEventListener("pointerdown",e=>{start=[e.clientX,e.clientY];dragged=false;});
    svg.addEventListener("pointerup",e=>{
      if(!start || zoom===1)return;
      const dx=e.clientX-start[0],dy=e.clientY-start[1];
      if(Math.hypot(dx,dy)<5)return;
      dragged=true;
      const scale=svg.getScreenCTM().a;
      centerX=view.x+view.w/2-dx/scale;centerY=view.y+view.h/2-dy/scale;
      redraw();
    });
    svg.style.cursor="crosshair";
    svg.addEventListener("click",event=>{
      if(dragged || event.target.closest('[role="button"]')) return;
      const point=new DOMPoint(event.clientX,event.clientY).matrixTransform(svg.getScreenCTM().inverse());
      onPoint(39-point.y/14,82.5+(point.x-380)/12.8);
    });
    for (const [label,lon,lat] of countryLabels) {
      const india = label === "INDIA";
      svg.append(element("text",{x:px(lon),y:py(lat),"text-anchor":"middle",
        "font-weight":india?700:600,"font-size":india?17:11,
        "letter-spacing":india?4.8:2.2,fill:india?"#77866c":"#83937e"},label));
    }
    for (const [label,lon,lat] of [["Arabian Sea",67.7,14],["Bay of Bengal",89.2,14.7]]) {
      svg.append(element("text",{x:px(lon),y:py(lat),"text-anchor":"middle",fill:"#588080",
        "font-family":"Georgia,serif","font-style":"italic","font-size":16},label));
    }

    const shown=[], occupied=[];
    const candidates=[[selected,true],...window.indiaPlaces.map(([id,name,lat,lon])=>[{id:"geo-"+id,name,lat,lon},false])];
    const fontScale=1/zoom;
    for(const [place,active] of candidates){
      const x=px(place.lon),y=py(place.lat);
      if(x<view.x || y<view.y || x>view.x+view.w || y>view.y+view.h)continue;
      const label=place.name.length>16?place.name.slice(0,15)+"…":place.name;
      const width=Math.max(metric==="temp"?100:60,label.length*6.4+12)*fontScale,height=28*fontScale;
      const left=Math.min(Math.max(x-width/2,view.x),view.x+view.w-width);
      const top=Math.min(Math.max(y-height/2,view.y),view.y+view.h-height);
      if(occupied.some(r=>left<r[0]+r[2]+2*fontScale && left+width+2*fontScale>r[0] && top<r[1]+r[3]+2*fontScale && top+height+2*fontScale>r[1]))continue;
      occupied.push([left,top,width,height]);
      shown.push({place,active,label,left,top,width:width/fontScale});
    }
    const pending=[];
    let count=0;
    for(const {place,active,label,left,top,width} of shown){
      const entry=cache.get(place.id);
      const idx=entry?.daily?.time?.indexOf(date)??-1;
      const field={temp:"temperature_2m_max",rain:"precipitation_sum",wind:"wind_speed_10m_max"}[metric];
      const value=active?values[selectedIndex]:entry?.daily?.[field]?.[idx];
      if(!active && (!entry || Date.now()-entry.time>entry.ttl))pending.push(place);
      if(Number.isFinite(value))count++;
      const group=element("g",{transform:"translate("+left+" "+top+") scale("+fontScale+")",role:"button",tabindex:0,"aria-label":place.name});
      const low=active?selectedLow:entry?.daily?.temperature_2m_min?.[idx];
      const number=v=>Number.isFinite(v)?v.toFixed(1):"—";
      const reading=metric==="temp"?number(value)+" / "+number(low)+" °C":number(value)+" "+layer.unit;
      group.append(element("title",{},place.name+" · "+reading),element("rect",{width,height:28,rx:4,fill:active?"#124b49":"#fffffa",stroke:"#93afa4","stroke-width":0.7}),
        element("text",{x:5,y:11,"font-size":10,fill:active?"white":"#29483f"},label),
        element("text",{x:5,y:24,"font-size":12,"font-weight":700,fill:active?"white":layer.color},reading));
      const pick=()=>active?onSelect(selectedIndex):onPlace({...place,label:place.name});
      group.onclick=pick;group.onkeydown=e=>{if(["Enter"," "].includes(e.key)){e.preventDefault();pick();}};
      group.style.cursor="pointer";svg.append(group);
    }
    document.getElementById("coverage").textContent=count+" / "+shown.length+" visible readings · "+zoom+"×";
    container.replaceChildren(svg);
    clearTimeout(timer);
    if(pending.length)timer=setTimeout(async()=>{
      const params=new URLSearchParams({latitude:pending.map(p=>p.lat).join(","),longitude:pending.map(p=>p.lon).join(","),
        daily:"temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max",timezone:"Asia/Kolkata",forecast_days:7});
      try{
        const r=await fetch("https://api.open-meteo.com/v1/forecast?"+params,{signal:AbortSignal.timeout(12000)});
        if(!r.ok)throw Error();
        const data=await r.json(),rows=Array.isArray(data)?data:[data];
        pending.forEach((p,i)=>cache.set(p.id,{daily:rows[i]?.daily,time:Date.now(),ttl:900000}));
      }catch{pending.forEach(p=>cache.set(p.id,{daily:cache.get(p.id)?.daily,time:Date.now(),ttl:30000}));}
      if(svg.isConnected)redraw();
    },250);
  };
})();
