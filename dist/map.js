/* Map coordinates use the projection of the bundled Natural Earth terrain. */
const AtlasMap = (() => {
  const ns = "http://www.w3.org/2000/svg";
  const x = lon => 380 + (lon - 82.5) * 12.8;
  const y = lat => (39 - lat) * 14;
  const ctx = document.createElement("canvas").getContext("2d");
  ctx.canvas.width=1520; ctx.canvas.height=950; ctx.scale(2,2);
  ctx.fill(atlasLand,"evenodd");
  const mask=ctx.getImageData(0,0,1520,950).data;
  const ocean=(lat,lon)=>{
    const i=Math.floor(x(lon)*2),j=Math.floor(y(lat)*2);
    return i>=0 && j>=0 && i<1520 && j<950 && mask[4*(j*1520+i)+3]<128;
  };
  const layers = {
    temp: ["Air temperature", "°C", [0,10,20,30,40], ["#467ad0","#86d6d3","#ffdf65","#f68a28","#a82719"]],
    rain: ["Rainfall · preceding hour", "mm", [0,.1,1,5,10,25], ["#eff7ff","#c6dbef","#9ecae1","#4292c6","#2166ac","#54278f"]],
    wind: ["Wind · flow direction", "km/h", [0,5,10,20,30,45,60], ["#252e66","#315aaf","#168caa","#23934f","#d2ba35","#e66735","#aa2875"]],
    cloud: ["Total cloud cover", "%", [0,25,50,75,100], ["#c0d4ce","#cad4d2","#d9dfe0","#e9eced","#ffffff"]],
    sst: ["Sea surface temperature", "°C", [22,24,26,28,30,32], ["#2548af","#06a5cc","#78d83e","#ffe350","#ff8e28","#bd2f21"]]
  };
  const series = {temp:"temperature_2m",wind:"wind_speed_10m",cloud:"cloud_cover",sst:"sea_surface_temperature"};
  const forecast = "https://api.open-meteo.com/v1/forecast";
  const marine = "https://marine-api.open-meteo.com/v1/marine";
  const batches = new Map();
  function cached(key, fetcher) {
    const old = batches.get(key);
    if (old && Date.now() < old.expires) return old.promise;
    const entry = {expires:Date.now()+900000};
    entry.promise = fetcher().catch(error => { batches.delete(key); throw error; });
    batches.set(key,entry);
    if (batches.size > 180) batches.delete(batches.keys().next().value);
    return entry.promise;
  }
  function sample(points, variables, day, sea=false, days=1,model=null) {
    const args = {latitude:points.map(p=>p.lat).join(","),longitude:points.map(p=>p.lon).join(","),
      hourly:variables,timezone:"Asia/Kolkata",start_date:day,
      end_date:new Date(Date.parse(day+"T12:00Z")+(days-1)*86400000).toISOString().slice(0,10)};
    if(sea) args.cell_selection="sea";
    if(model)args.models=model;
    if(variables.includes("weather_code")) args.daily="weather_code";
    return cached(JSON.stringify(args),async()=>{
      const response=await fetch((sea?marine:forecast)+"?"+new URLSearchParams(args),{signal:AbortSignal.timeout(15000)});
      if(!response.ok) throw Error("Forecast service unavailable");
      const data=await response.json();
      return (Array.isArray(data)?data:[data]).map(v=>({...v.hourly,daily:v.daily}));
    });
  }
  function value(h,t,k) {
    const i=h?.time?.indexOf(t) ?? -1;
    if(k==="rain"){
      const a=h?.rain?.[i], b=h?.showers?.[i];
      return Number.isFinite(a)&&Number.isFinite(b)?a+b:null;
    }
    return h?.[series[k]||k]?.[i] ?? null;
  }
  const node=(tag,attrs={},content)=>{
    const n=document.createElementNS(ns,tag);
    Object.entries(attrs).forEach(([k,v])=>n.setAttribute(k,v));
    if(content!==undefined)n.textContent=content;
    return n;
  };
  function rgb(k,v) {
    const [, ,stops,colors]=layers[k];
    const i=Math.max(0,stops.findLastIndex(s=>s<=v)),j=Math.min(i+1,stops.length-1);
    const f=i===j?0:Math.max(0,(v-stops[i])/(stops[j]-stops[i]));
    return [1,3,5].map(p=>{
      const a=parseInt(colors[i].slice(p,p+2),16),b=parseInt(colors[j].slice(p,p+2),16);
      return Math.round(a+(b-a)*f);
    });
  }
  function mount(selectPoint,setTime){
    const svg=node("svg",{viewBox:"0 0 760 475",role:"group","aria-label":"Interactive India weather map"});
    const base=node("image",{href:"india-terrain.webp",width:760,height:475});
    const field=node("g"),labels=node("g"),dots=node("g"),pin=node("g",{"pointer-events":"none"});
    const boundaries=node("g",{"pointer-events":"none",fill:"none"});
    const coast=document.createElement("canvas");coast.width=1520;coast.height=950;
    const shore=coast.getContext("2d");shore.scale(2,2);shore.strokeStyle="#40594f";shore.lineWidth=.65;shore.stroke(atlasLand);
    boundaries.append(node("image",{href:coast.toDataURL(),width:760,height:475}));
    for(const [key,path] of Object.entries(atlasBoundaries))boundaries.append(node("path",{d:path,stroke:key==="states"?"#586e62":"#394c43","stroke-width":key==="states"?0.55:0.95,"vector-effect":"non-scaling-stroke",opacity:.73}));
    svg.append(base,field,boundaries,labels,dots,pin);
    document.querySelector("#map").replaceChildren(svg);
    for(const [name,lon,lat] of [["INDIA",79,23.7],["PAKISTAN",67,30],["NEPAL",83.6,28.7],["ARABIAN SEA",66,14],["BAY OF BENGAL",88.5,14],["SRI LANKA",82,7]]){
      labels.append(node("text",{x:x(lon),y:y(lat),"text-anchor":"middle",class:"geo-label"},name));
    }
    let zoom=1,left=0,top=0,drag,state,run=0,lastKey="",fieldPoints=[],notice="";
    const control=id=>document.getElementById(id);
    let frameData=null,windData=null,sampledValues=new Map(),activeKind="",playing=0,fetching=false,nativeMode=false;
    const dataset=control("dataset"),level=control("level");
    const choice={};
    function configure(k){
      if(activeKind===k)return;
      activeKind=k;
      const sources=k==="sst"?[["hycom","HYCOM ESPC-D SST"],["marine","Copernicus Marine · sampled"]]:[["gfs25","NOAA GFS 0.25°"],["gfs50","NOAA GFS 0.5°"]];
      if(["temp","cloud","rain"].includes(k))sources.push(["icon","DWD ICON · sampled"]);
      dataset.replaceChildren(...sources.map(([v,n])=>new Option(n,v)));
      dataset.value=choice[k]||sources[0][0];levels(k);
    }
    function levels(k){
      const options=[["surface",({temp:"2 m",wind:"10 m",cloud:"Entire atmosphere",rain:"Surface",sst:"Sea surface"})[k]]];
      if(dataset.value.startsWith("gfs")&&["wind","temp","cloud"].includes(k))for(const h of [850,700,500,250])options.push([String(h),h+" hPa"]);
      level.replaceChildren(...options.map(([v,n])=>new Option(n,v)));level.disabled=options.length===1;
    }
    function rerun(){if(state)update(state.city,state.k,state.t,state.reading,true);}
    dataset.onchange=()=>{choice[state.k]=dataset.value;levels(state.k);rerun();};
    level.onchange=rerun;
    control("opacity").oninput=e=>field.setAttribute("opacity",e.target.value/100);field.setAttribute("opacity",.95);
    control("density").onchange=()=>{if(state?.k==="wind")raster();};
    control("showCities").onchange=()=>paint();
    control("resetView").onclick=()=>{zoom=1;left=0;top=0;view();};
    control("fullscreen").onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await svg.closest(".mapcard").requestFullscreen();}catch{control("placeStatus").textContent="Fullscreen is unavailable in this browser.";}}
    document.addEventListener("fullscreenchange",()=>{control("fullscreen").textContent=document.fullscreenElement?"Exit fullscreen":"Fullscreen";});
    control("locate").onclick=()=>{
      if(!navigator.geolocation){control("placeStatus").textContent="Geolocation unavailable.";return;}
      navigator.geolocation.getCurrentPosition(p=>selectPoint(p.coords.latitude,p.coords.longitude),()=>{control("placeStatus").textContent="Location unavailable. Search for a place or select it on the map.";},{timeout:10000});
    };
    const midnight=()=>new Date(Date.now()+19800000).toISOString().slice(0,10)+"T00:00";
    function seek(hour){const stamp=new Date(Date.parse(midnight()+"Z")+hour*3600000).toISOString().slice(0,16);setTime(stamp);}
    function pause(){clearInterval(playing);playing=0;control("play").textContent="Play";}
    control("scrub").oninput=e=>{pause();seek(Number(e.target.value));};
    control("play").onclick=()=>{if(playing){pause();return;}control("play").textContent="Pause";playing=setInterval(()=>{
      if(fetching||document.hidden)return;
      const n=Number(control("scrub").value)+1;if(n>167){pause();return;}seek(n);
    },1250);};
    function inspector(){
      const {city}=state,lat=city.lat,lon=city.lon;
      let txt=lat.toFixed(3)+"°N, "+lon.toFixed(3)+"°E";
      if(windData){
        const u=windData.sample("u",lat,lon),v=windData.sample("v",lat,lon),gust=windData.sample("gust",lat,lon)*3.6,spd=Math.hypot(u,v)*3.6;
        if(Number.isFinite(spd)){
          const deg=(Math.atan2(-u,-v)*180/Math.PI+360)%360;
          const cardinal=["N","NNE","NE","ENE","E","ESE","SE","SSE","S","SSW","SW","WSW","W","WNW","NW","NNW"][Math.round(deg/22.5)%16];
          txt+=" · GFS wind "+(state.k==="wind"?level.selectedOptions[0].text:"10 m")+" "+spd.toFixed(1)+" km/h"+(spd>.01?" from "+Math.round(deg)%360+"° "+cardinal:" · calm");
        }
        if(Number.isFinite(gust))txt+=" · surface gust "+gust.toFixed(1)+" km/h";
        txt+=" · wind valid "+windData.frame.slice(0,16).replace("T"," ")+" UTC";
      }else txt+=" · GFS wind and gust unavailable";
      control("inspect").textContent=txt;
    }
    const grid=[];
    for(let lat=4;lat<=40;lat+=4)for(let lon=52;lon<=116;lon+=4)grid.push({lat,lon});
    const point=e=>new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
    function view(){
      left=Math.max(0,Math.min(left,760-760/zoom));top=Math.max(0,Math.min(top,475-475/zoom));
      svg.setAttribute("viewBox",[left,top,760/zoom,475/zoom].join(" "));
      svg.style.touchAction=zoom>1?"none":"pan-y";
      document.querySelector("#zoomOut").disabled=zoom===1;
      document.querySelector("#zoomIn").disabled=zoom===8;
      paint();
    }
    for(const [id,f] of [["zoomIn",2],["zoomOut",.5]])document.getElementById(id).onclick=()=>{
      const cx=zoom===1?x(state.city.lon):left+380/zoom,cy=zoom===1?y(state.city.lat):top+237.5/zoom;
      zoom=Math.max(1,Math.min(8,zoom*f));left=cx-380/zoom;top=cy-237.5/zoom;view();
    };
    svg.onpointerdown=e=>{if(e.target.closest("[role=button]"))return;drag={p:point(e),cx:e.clientX,cy:e.clientY};svg.setPointerCapture(e.pointerId);};
    svg.onpointercancel=()=>{drag=null;};
    svg.onpointerup=e=>{
      if(!drag)return;
      const p=point(e),start=drag;drag=null;
      if(Math.hypot(e.clientX-start.cx,e.clientY-start.cy)>5){left+=start.p.x-p.x;top+=start.p.y-p.y;view();return;}
      selectPoint(39-p.y/14,82.5+(p.x-380)/12.8);
    };
    let windFrame=0;
    const motion=window.matchMedia("(prefers-reduced-motion: reduce)");
    motion.addEventListener("change",()=>{if(state?.k==="wind")raster();});
    function drawFlow(samples){
      if(!samples)return;
      // Project physical m/s to map pixels/s. All particles use the same time acceleration.
      function direction(px,py){
        const lat=39-py/14,lon=82.5+(px-380)/12.8;
        const u=samples.sample("u",lat,lon),v=samples.sample("v",lat,lon);
        if(!Number.isFinite(u)||!Number.isFinite(v))return null;
        const factor=14400/111195;
        return [u*12.8*factor/Math.cos(lat*Math.PI/180),-v*14*factor];
      }
      const host=node("foreignObject",{width:760,height:475,"pointer-events":"none"});
      const canvas=document.createElement("canvas");
      canvas.width=760;canvas.height=475;canvas.style.cssText="width:760px;height:475px;display:block";
      host.append(canvas);field.append(host);
      const c=canvas.getContext("2d");
      const seed=()=>({x:Math.random()*760,y:Math.random()*475,life:1+4*Math.random()});
      const particles=Array.from({length:Math.round((svg.clientWidth<550?320:700)*Number(control("density").value))},seed);
      function advance(dt){
        c.globalCompositeOperation="destination-out";
        c.fillStyle="rgba(0,0,0,"+(1-Math.exp(-dt*2.4))+")";
        c.fillRect(0,0,760,475);
        c.globalCompositeOperation="source-over";
        c.lineWidth=1.1;c.lineCap="round";c.strokeStyle="rgba(249,255,248,.81)";
        c.beginPath();
        for(let i=0;i<particles.length;i++){
          const p=particles[i], velocity=direction(p.x,p.y);
          if(!velocity||p.life<=0||p.x<0||p.x>760||p.y<0||p.y>475){particles[i]=seed();continue;}
          c.moveTo(p.x,p.y);
          const mid=direction(p.x+velocity[0]*dt/2,p.y+velocity[1]*dt/2);
          if(!mid){particles[i]=seed();continue;}
          p.x+=mid[0]*dt;p.y+=mid[1]*dt;p.life-=dt;
          c.lineTo(p.x,p.y);
        }
        c.stroke();
      }
      // Seed visible trails immediately, including for reduced-motion users.
      for(let i=0;i<12;i++)advance(.045);
      let last=0;
      function frame(now){
        if(!canvas.isConnected)return;
        if(!document.hidden && now-last>=32){
          advance(Math.min(.065,(now-last)/1000));last=now;
        }
        windFrame=requestAnimationFrame(frame);
      }
      if(!motion.matches)windFrame=requestAnimationFrame(frame);
    }
    function raster(){
      cancelAnimationFrame(windFrame);
      field.replaceChildren();
      if(nativeMode){
        if(!frameData)return;
        const url=ForecastRaster(frameData,state.k,layers[state.k],rgb,svg.clientWidth<550);
        field.append(node("image",{href:url,width:760,height:475,preserveAspectRatio:"none"}));
        if(state.k==="sst")field.append(node("path",{d:atlasLandPath,fill:"#b8b6ae","fill-rule":"evenodd"}));
        if(state.k==="wind")drawFlow(frameData);
        return;
      }
      if(!fieldPoints.length)return;
      const {k,t}=state, samples=new Map();
      for(const p of fieldPoints){
        const v=value(p.h,t,k);
        if(!Number.isFinite(v))continue;
        const key=p.lat+","+p.lon;
        samples.set(key,v);

      }
      sampledValues=samples;
      const canvas=document.createElement("canvas");canvas.width=380;canvas.height=238;
      const c=canvas.getContext("2d"),im=c.createImageData(380,238);
      for(let j=0;j<238;j++)for(let i=0;i<380;i++){
        const lat=39-j*2/14,lon=82.5+(i*2-380)/12.8;
        if(k==="sst"&&!ocean(lat,lon))continue;
        const a=Math.floor(lat/4)*4,b=Math.floor(lon/4)*4,u=(lat-a)/4,v=(lon-b)/4;
        let sum=0,mass=0;
        for(const [dy,dx,w] of [[0,0,(1-u)*(1-v)],[4,0,u*(1-v)],[0,4,(1-u)*v],[4,4,u*v]]){
          const val=samples.get((a+dy)+","+(b+dx));
          if(val!==undefined){sum+=w*val;mass+=w;}
        }
        if(mass<.18)continue;
        const val=sum/mass, offset=4*(j*380+i);
        const band=k==="rain"?layers.rain[2].findLast(stop=>stop<=val):val;
        const color=k==="cloud"?[234,239,243]:rgb(k,band);
        im.data.set([...color,k==="cloud"?Math.round(val*1.95):k==="rain"?(val>=.1?210:0):k==="sst"?245:195],offset);
      }
      c.putImageData(im,0,0);
      if(k==="sst"){c.save();c.scale(.5,.5);c.globalCompositeOperation="destination-out";c.fill(atlasLand,"evenodd");c.restore();}
      field.append(node("image",{href:canvas.toDataURL(),width:760,height:475,preserveAspectRatio:"none",class:"weather-field"}));
      if(k==="sst"){
        const land=document.createElement("canvas");land.width=760;land.height=475;
        const landCtx=land.getContext("2d");landCtx.fillStyle="#b8b6ae";landCtx.fill(atlasLand,"evenodd");
        landCtx.strokeStyle="#6b6e65";landCtx.lineWidth=.7;landCtx.stroke(atlasLand);
        field.append(node("image",{href:land.toDataURL(),width:760,height:475}));
      }

    }
    function sampledReading(lat,lon){
      const a=Math.floor(lat/4)*4,b=Math.floor(lon/4)*4;
      let sum=0,mass=0;
      for(const dy of [0,4])for(const dx of [0,4]){
        const v=sampledValues.get((a+dy)+","+(b+dx));
        const w=(1-Math.abs(lat-a-dy)/4)*(1-Math.abs(lon-b-dx)/4);
        if(Number.isFinite(v)){sum+=v*w;mass+=w;}
      }
      return mass>=.18?sum/mass:NaN;
    }
    function paint(){
      if(!state)return;
      const {k,t,city}=state;
      dots.replaceChildren();pin.replaceChildren();
      const offset=x(city.lon)>left+380/zoom?-14:14;
      const label=node("g",{transform:"translate("+x(city.lon)+" "+y(city.lat)+") scale("+1/zoom+")",
        "text-anchor":offset<0?"end":"start","pointer-events":"none","data-selected-city":city.id});
      label.append(node("text",{x:offset,y:-2,class:"city-name"},city.name));
      const reading=state.k==="sst"&&!ocean(city.lat,city.lon)?NaN:nativeMode?frameData?.reading(city.lat,city.lon):sampledReading(city.lat,city.lon);
      if(Number.isFinite(reading)){
        label.append(node("text",{x:offset,y:11,class:"city-name city-reading"},
          Number(reading.toFixed(1))+" "+layers[k][1]));
      }
      dots.append(label);inspector();
      if(zoom>1&&control("showCities").checked){
        const pixelScale=svg.getScreenCTM()?.a||zoom;
        const occupied=Array.from(labels.children,text=>{
          const r=text.getBBox();return [r.x,r.y,r.x+r.width,r.y+r.height];
        });
        const mark=(cx,cy,width,height)=>[cx,cy-height,cx+width,cy+3];
        const rect=label.getBBox(),sx=x(city.lon),sy=y(city.lat);
        occupied.push([sx+rect.x/zoom,sy+rect.y/zoom,sx+(rect.x+rect.width)/zoom,sy+(rect.y+rect.height)/zoom]);
        let count=0;
        for(const [,name,lat,lon] of window.indiaPlaces){
          const cx=x(lon),cy=y(lat);
          if(name===city.name||cx<left||cy<top||cx>left+760/zoom||cy>top+475/zoom)continue;
          const box=mark(cx,cy,(name.length*7+10)/pixelScale,15/pixelScale);
          if(occupied.some(([l,t,r,b])=>box[0]<r&&box[2]>l&&box[1]<b&&box[3]>t))continue;
          occupied.push(box);dots.append(node("text",{x:cx,y:cy,"font-size":11/pixelScale,fill:"#173c36",stroke:"#fff","stroke-width":2/pixelScale,"paint-order":"stroke","pointer-events":"none"},name));
          if(++count>=30)break;
        }
      }
      pin.append(node("circle",{cx:x(city.lon),cy:y(city.lat),r:11/zoom,fill:"none",stroke:"#173e37","stroke-width":2/zoom}));
      document.querySelector("#coverage").textContent=notice;
    }
    async function update(city,k,t,reading,force=false){
      configure(k);
      nativeMode=dataset.value.startsWith("gfs")||dataset.value==="hycom";
      const previous=state;
      const gridTime=NativeGrid.valid(t,dataset.value);
      const key=[k,dataset.value,level.value,nativeMode?gridTime:t.slice(0,10),nativeMode?"":gridTime].join("/");
      if(previous?.city.id!==city.id&&zoom>1){left=x(city.lon)-380/zoom;top=y(city.lat)-237.5/zoom;}
      state={city,k,t,reading};
      control("scrubTime").textContent=atlasLocalStamp(t);
      control("scrub").value=Math.round((Date.parse(t+"Z")-Date.parse(midnight()+"Z"))/3600000);
      control("validTime").textContent=nativeMode?"Frame "+gridTime.slice(0,16).replace("T"," ")+" UTC":atlasLocalStamp(t)+" IST";
      if(key===lastKey&&!force){view();if(!nativeMode&&previous.t!==t){raster();paint();}return;}
      lastKey=key;cancelAnimationFrame(windFrame);const seq=++run;fieldPoints=[];sampledValues.clear();frameData=null;windData=null;field.replaceChildren();
      fetching=true;view();control("gridMeta").textContent="Loading model metadata…";
      const [name,unit,stops,colors]=layers[k];
      if(k==="rain")layers.rain[1]=nativeMode?"mm/h":"mm";
      document.querySelector("#layerLabel").textContent=k==="rain"&&nativeMode?"Total precipitation rate · mm/h":name+" · "+layers[k][1];
      const legend=document.querySelector("#legend");legend.replaceChildren();
      legend.style.setProperty("--ramp","linear-gradient(to right,"+colors.map((c,i)=>k==="rain"?c+" "+100*i/colors.length+"% "+100*(i+1)/colors.length+"%":c).join(",")+")");
      stops.forEach((s,i)=>{const n=document.createElement("span");n.style.setProperty("--swatch",colors[i]);n.textContent=s+(i===stops.length-1&&k!=="cloud"?"+":"");legend.append(n);});
      base.style.filter=k==="cloud"?"brightness(.76) saturate(.6)":"";
      notice="Loading regional forecast…";paint();
      const product=nativeMode?dataset.value:"gfs25";
      const windTask=NativeGrid.load("wind",t,k==="wind"?level.value:"surface",product==="hycom"?"gfs25":product).then(data=>{
        if(seq===run){windData=data;inspector();}return data;
      });
      windTask.catch(()=>{});
      if(nativeMode){
        try{
          const data=k==="wind"?await windTask:await NativeGrid.load(k,t,level.value,product);
          if(seq!==run)return;
          frameData=data;notice="Native grid · reload";
          const source=k==="sst"?"HYCOM ESPC-D-V02 · "+Math.abs(data.dxGrid).toFixed(2)+"° lon × "+data.spacing.toFixed(2)+"° lat":"NOAA/NCEP GFS via UCAR · "+data.spacing+"°";
          control("gridMeta").textContent=source+" native model grid · "+level.selectedOptions[0].text+" · initialized "+data.init.slice(0,16).replace("T"," ")+" UTC · "+(k==="sst"?"hourly":"3-hour frames")+(k==="wind"?" · particle time ×14,400":"");
          raster();
        }catch(e){
          if(seq!==run)return;notice="Grid unavailable · retry";control("gridMeta").textContent=dataset.selectedOptions[0].text+" · "+e.message+(location.protocol==="file:"?" · Start the local grid server to enable live grids.":"");
        }finally{if(seq===run){fetching=false;paint();}}
        return;
      }
      control("gridMeta").textContent=k==="sst"?"Copernicus Marine SST via Open-Meteo · 0.08° source, 4° display sampling · run time unavailable":"DWD ICON Global via Open-Meteo · ~13 km source, 4° display sampling · run time unavailable";
      const vars=k==="rain"?"rain,showers":k==="wind"?"wind_speed_10m,wind_direction_10m":series[k];
      let failed=false;
      async function load(points){
        for(let i=0;i<points.length;i+=32){
          if(seq!==run)return;
          const chunk=points.slice(i,i+32);
          try{
            const rows=await sample(chunk,vars,t.slice(0,10),k==="sst",1,k==="sst"?null:"icon_global");
            if(seq!==run)return;
            chunk.forEach((p,j)=>fieldPoints.push({...p,h:rows[j]}));
            raster();
            paint();
          }catch{failed=true;break;}
        }
      }
      await load(k==="sst"?grid.filter(p=>ocean(p.lat,p.lon)):grid);
      if(seq===run){fetching=false;const n=fieldPoints.filter(p=>Number.isFinite(value(p.h,state.t,k))).length;
        notice=failed?(n?"Partial coverage · retry":"Regional data unavailable · retry"):n?"Interpolated regional grid":"No regional readings";paint();}
    }
    return update;
  }
  return {mount,sample,value,ocean,layers};
})();
