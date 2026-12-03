(() => {
  window.renderCyclone = function (container) {
    const live = document.createElement('article');
    live.innerHTML = '<h3>Live cyclone forecast · North Indian Ocean</h3><p data-status role="status"></p><div data-events></div><p><small>Source: Global Disaster Alert and Coordination System (GDACS). Checks every 15 minutes while open.</small></p><button type="button">Check now</button>';
    container.replaceChildren(live);
    const status = live.querySelector('[data-status]');
    const list = live.querySelector('[data-events]');
    const button = live.querySelector('button');
    async function track(p, target) {
      try {
        const params = new URLSearchParams({eventtype:'TC',eventid:p.eventid,episodeid:p.episodeid});
        const res = await fetch('https://www.gdacs.org/gdacsapi/api/polygons/getgeometry?'+params,
          {cache:'no-store',signal:AbortSignal.timeout(15000)});
        if (!res.ok) throw Error();
        const features = (await res.json()).features;
        const segments = features.filter(f => f.geometry?.type === 'LineString' &&
          f.properties?.forecast === true && f.geometry.coordinates.length >= 2 &&
          f.geometry.coordinates.every(pt => pt.slice(0,2).length===2 && pt.slice(0,2).every(Number.isFinite)));
        if (!segments.length) {target.textContent = 'This advisory contains no forecast track.';return;}
        const points = segments.flatMap(f => f.geometry.coordinates);
        const xs = points.map(pt=>pt[0]), ys = points.map(pt=>pt[1]);
        const xmin=Math.min(...xs), xmax=Math.max(...xs), ymin=Math.min(...ys), ymax=Math.max(...ys);
        const scale=Math.min(410/Math.max(.1,xmax-xmin),170/Math.max(.1,ymax-ymin));
        const xy=([x,y])=>[230+(x-(xmin+xmax)/2)*scale,105-(y-(ymin+ymax)/2)*scale];
        const ns='http://www.w3.org/2000/svg';
        const svg=document.createElementNS(ns,'svg');
        svg.setAttribute('viewBox','0 0 460 210');svg.setAttribute('role','img');
        svg.setAttribute('aria-label','Advisory forecast track, north up');
        svg.style.cssText='display:block;width:100%;max-height:250px;background:#e3f2f1';
        const fixes=features.filter(f=>f.properties?.featuretype==='PointRadii' && f.geometry?.type==='Polygon');
        const rows = new Map();
        for(const f of segments){
          const poly=document.createElementNS(ns,'polyline');
          poly.setAttribute('points',f.geometry.coordinates.map(pt=>xy(pt).join(',')).join(' '));
          poly.setAttribute('fill','none');poly.setAttribute('stroke','#146965');poly.setAttribute('stroke-width','3');
          svg.append(poly);
          const end=f.geometry.coordinates.at(-1);
          const fix=fixes.find(g=>{
            const ring=g.geometry.coordinates[0];
            if(!ring?.length)return false;
            const gx=ring.map(pt=>pt[0]),gy=ring.map(pt=>pt[1]);
            return Math.abs((Math.min(...gx)+Math.max(...gx))/2-end[0])<.02 &&
              Math.abs((Math.min(...gy)+Math.max(...gy))/2-end[1])<.02;
          });
          const label=fix?.properties.polygonlabel || 'Valid time unavailable';
          const [x,y]=xy(end), dot=document.createElementNS(ns,'circle');
          dot.setAttribute('cx',x);dot.setAttribute('cy',y);dot.setAttribute('r','4');dot.setAttribute('fill','#143e52');svg.append(dot);
          rows.set(end.join(','),{key:fix?.properties.key || '',text:label+' · '+end[1].toFixed(1)+'°N, '+end[0].toFixed(1)+'°E'});
        }
        target.replaceChildren(svg);
        const ul=document.createElement('ul');
        for(const row of [...rows.values()].sort((a,b)=>String(a.key).localeCompare(String(b.key)))){
          const li=document.createElement('li');li.textContent=row.text;ul.append(li);
        }
        target.append(ul);
        if(p.severitydata?.severitytext){const wind=document.createElement('p');wind.textContent='Event intensity reported by GDACS: '+p.severitydata.severitytext;target.append(wind);}
      }catch{target.textContent='Track geometry unavailable. The storm advisory is linked above.';}
    }
    async function check() {
      if (button.disabled) return;
      button.disabled = true;
      status.textContent = 'Checking the cyclone feed…';
      list.replaceChildren();
      try {
        const now = new Date();
        const url = new URL('https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH');
        const iso = time => new Date(time).toISOString().slice(0,10);
        url.search = new URLSearchParams({eventlist:'TC',fromdate:iso(+now-30*86400000),todate:iso(now)});
        const response = await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(15000)});
        if (!response.ok) throw Error('Feed unavailable');
        const features = response.status === 204 ? [] : (await response.json()).features;
        const current = features.filter(f => {
          const [lon,lat] = f.geometry?.coordinates || [];
          return String(f.properties?.iscurrent).toLowerCase() === 'true' &&
            lon >= 40 && lon <= 105 && lat >= 0 && lat <= 32;
        });
        const stamp = now.toLocaleString('en-IN',{timeZone:'Asia/Kolkata'});
        status.textContent = (current.length ? 'Current systems in the feed: '+current.length : 'GDACS lists no current cyclone centres in this region.')+' · Checked '+stamp+' IST';
        for (const f of current) {
          const p = f.properties, line = document.createElement('p'), link = document.createElement('a');
          const [lon,lat] = f.geometry.coordinates;
          link.href = 'https://www.gdacs.org/report.aspx?'+new URLSearchParams({eventtype:'TC',eventid:p.eventid,episodeid:p.episodeid});
          link.textContent = 'Open storm track and advisory';
          line.append((p.name || 'Tropical cyclone')+' · '+Number(lat).toFixed(1)+'°N, '+Number(lon).toFixed(1)+'°E · ',link);
          list.append(line);
          const plot=document.createElement('div');plot.textContent='Loading forecast positions…';
          list.append(plot);void track(p,plot);
        }
      } catch {
        status.textContent = 'Live cyclone feed unavailable. Use Check now to retry.';
      } finally { button.disabled = false; }
    }
    button.onclick = check;
    check();
    setInterval(() => { if (!document.hidden) check(); }, 900000);
  };
})();
