/* CF NetCDF classic reader for fixed-size, single-frame UCAR NCSS subsets. */
const NativeGrid = (() => {
  function decode(buffer) {
    const v=new DataView(buffer), bytes=new Uint8Array(buffer), decoder=new TextDecoder();
    let pos=0;
    const int=()=>{const n=v.getUint32(pos);pos+=4;return n;};
    const align=n=>Math.ceil(n/4)*4;
    function name(){const len=int(),s=decoder.decode(bytes.subarray(pos,pos+len));pos+=align(len);return s;}
    function list(tag,read){
      const type=int(),count=int();
      if(!type&&!count)return [];
      if(type!==tag||count>2048)throw Error("Unexpected NetCDF header");
      return Array.from({length:count},read);
    }
    const widths=[0,1,1,2,4,4,8];
    const methods=["","getInt8","getUint8","getInt16","getInt32","getFloat32","getFloat64"];
    function attrs(){return Object.fromEntries(list(12,()=>{
      const key=name(),type=int(),n=int(),size=widths[type]*n;
      if(!widths[type]||size>buffer.byteLength-pos)throw Error("Invalid NetCDF attribute");
      const val=type===2?decoder.decode(bytes.subarray(pos,pos+n)):v[methods[type]](pos);
      pos+=align(size);return [key,val];
    }));}
    if(int()!==0x43444601||int()!==0)throw Error("Expected fixed-size NetCDF classic grid");
    const dims=list(10,()=>({name:name(),n:int()}));attrs();
    return Object.fromEntries(list(11,()=>{
      const key=name(),nd=int(),axes=Array.from({length:nd},()=>dims[int()]);
      const meta=attrs(),type=int();int();const offset=int();
      const len=axes.reduce((n,a)=>n*a.n,1),width=widths[type];
      if(!width||offset+len*width>buffer.byteLength)throw Error("Truncated forecast grid");
      const data=len>2048?new Float32Array(len):new Float64Array(len);
      for(let i=0;i<len;i++){
        const val=v[methods[type]](offset+i*width);
        data[i]=val===meta._FillValue||val===meta.missing_value||Math.abs(val)>1e30?NaN:val;
      }
      return [key,{meta,data,axes}];
    }));
  }
  const names={u:"u-component_of_wind_",v:"v-component_of_wind_",gust:"Wind_speed_gust_surface",
    temp:"Temperature_",rain:"Precipitation_rate_surface",cloud:"Total_cloud_cover_entire_atmosphere"};
  const root=location.protocol==="file:"?"http://127.0.0.1:8767":location.origin;
  const cache=new Map();
  function timestamp(field){
    const m=/^hours? since (.+)$/i.exec(field?.meta.units||"");
    if(!m||!Number.isFinite(field.data[0]))throw Error("Missing model timestamp");
    return new Date(Date.parse(m[1].replace(/ (\d\d:)/,"T$1").replace(/ UTC$/,"Z"))+field.data[0]*3600000).toISOString();
  }
  function valid(t,product){const step=product==="hycom"?3600000:10800000;return new Date(Math.floor(Date.parse(t+"+05:30")/step)*step).toISOString();}
  async function load(k,t,level,product){
    const date=valid(t,product),upper=level!=="surface",suffix=upper?"isobaric":"height_above_ground";
    const vars=k==="wind"?{u:names.u+suffix,v:names.v+suffix,gust:names.gust}:{[k]:k==="temp"?names.temp+suffix:k==="sst"?"sst":k==="cloud"&&upper?"Total_cloud_cover_isobaric":names[k]};
    const args=new URLSearchParams({north:39,south:5,west:52,east:113,time:date,accept:"netcdf"});
    if(upper||k==="wind"||k==="temp")args.set("vertCoord",upper?Number(level)*100:k==="wind"?10:2);
    Object.values(vars).forEach(v=>args.append("var",v));
    const url=root+"/grids/"+product+"?"+args;
    const old=cache.get(url);
    if(old&&Date.now()-old.at<900000)return old.task;
    const task=(async()=>{
      const r=await fetch(url,{signal:AbortSignal.timeout(35000)});
      if(!r.ok)throw Error("Grid service returned "+r.status);
      const nc=decode(await r.arrayBuffer()),lat=(nc.latitude||nc.lat).data,lon=(nc.longitude||nc.lon).data;
      const ref=Object.values(nc).find(f=>f.meta.standard_name==="forecast_reference_time");
      const clock=Object.values(nc).find(f=>f.meta.standard_name==="time");
      const init=timestamp(ref),frame=timestamp(clock);
      if(frame!==date)throw Error("Requested model frame unavailable");
      const fields={};
      for(const [key,n] of Object.entries(vars)){
        const f=nc[n];
        if(!f||!["lon","longitude"].includes(f.axes.at(-1)?.name)||!["lat","latitude"].includes(f.axes.at(-2)?.name)||f.data.length!==lat.length*lon.length)throw Error("Invalid grid dimensions");
        const z=f.axes.find(a=>a.name.includes("height_above_ground")||a.name.includes("isobaric"));
        if(z&&Math.abs(nc[z.name].data[0]-Number(args.get("vertCoord")))>.01)throw Error("Requested level unavailable");
        const expected={u:"m/s",v:"m/s",gust:"m/s",temp:"K",sst:"degC",rain:"kg.m-2.s-1",cloud:"%"};
        if(f.meta.units!==expected[key] && !(key==="rain"&&["kg/m^2/s","kg m-2 s-1"].includes(f.meta.units)))throw Error("Unsupported "+key+" units: "+f.meta.units);
        fields[key]=f.data;
      }
      const dxGrid=(lon.at(-1)-lon[0])/(lon.length-1),dyGrid=(lat.at(-1)-lat[0])/(lat.length-1);
      function sample(key,y,x){
        const a=fields[key];if(!a)return NaN;
        const col=(x-lon[0])/dxGrid,row=(y-lat[0])/dyGrid;
        if(row<0||col<0||row>lat.length-1||col>lon.length-1)return NaN;
        const j=Math.min(Math.floor(row),lat.length-2),i=Math.min(Math.floor(col),lon.length-2),dx=col-i,dy=row-j,idx=j*lon.length+i;
        return (a[idx]*(1-dx)+a[idx+1]*dx)*(1-dy)+(a[idx+lon.length]*(1-dx)+a[idx+lon.length+1]*dx)*dy;
      }
      function reading(lat,lon){
        if(k==="wind")return Math.hypot(sample("u",lat,lon),sample("v",lat,lon))*3.6;
        const v=sample(k,lat,lon);
        return k==="temp"?v-273.15:k==="rain"?v*3600:v;
      }
      return {init,frame,spacing:Math.abs(dyGrid),dxGrid,dyGrid,lat,lon,fields,reading,sample};
    })();
    cache.set(url,{at:Date.now(),task});
    if(cache.size>12)cache.delete(cache.keys().next().value);
    try{return await task;}catch(e){cache.delete(url);throw e;}
  }
  return {load,valid,decode};
})();
