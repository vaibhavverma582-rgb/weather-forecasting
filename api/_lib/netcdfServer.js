// Server-side NetCDF-3 Classic / 64-bit Offset decoder (CDF\x01 / CDF\x02)
// Decodes real UCAR THREDDS (GFS, WW3) and HYCOM NCSS gridded binary responses.

const NC_BYTE = 1;
const NC_CHAR = 2;
const NC_SHORT = 3;
const NC_INT = 4;
const NC_FLOAT = 5;
const NC_DOUBLE = 6;

function pad4(n) {
  return (4 - (n % 4)) % 4;
}

export function decodeNetCDF3(buffer, requestedVars) {
  const bytes =
    buffer instanceof Uint8Array
      ? buffer
      : new Uint8Array(buffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  if (bytes.length < 16 || bytes[0] !== 0x43 || bytes[1] !== 0x44 || bytes[2] !== 0x46) {
    throw new Error('Upstream payload is not a valid NetCDF-3 (CDF) stream');
  }
  const version = bytes[3];
  if (version !== 1 && version !== 2) {
    throw new Error(`Unsupported NetCDF version (${version})`);
  }

  let offset = 4;
  const decoder = new TextDecoder('ascii');

  const readUint32 = () => {
    const val = view.getUint32(offset, false);
    offset += 4;
    return val;
  };

  const readInt64AsNumber = () => {
    const hi = view.getUint32(offset, false);
    const lo = view.getUint32(offset + 4, false);
    offset += 8;
    return hi * 0x100000000 + lo;
  };

  const readString = () => {
    const len = readUint32();
    const str = decoder.decode(bytes.subarray(offset, offset + len));
    offset += len + pad4(len);
    return str;
  };

  const readAttrValue = (ncType, count) => {
    if (ncType === NC_CHAR) {
      const str = decoder.decode(bytes.subarray(offset, offset + count)).replace(/\0+$/, '');
      offset += count + pad4(count);
      return str;
    }
    const vals = [];
    const start = offset;
    for (let i = 0; i < count; i++) {
      if (ncType === NC_BYTE) {
        vals.push(view.getInt8(offset));
        offset += 1;
      } else if (ncType === NC_SHORT) {
        vals.push(view.getInt16(offset, false));
        offset += 2;
      } else if (ncType === NC_INT) {
        vals.push(view.getInt32(offset, false));
        offset += 4;
      } else if (ncType === NC_FLOAT) {
        vals.push(view.getFloat32(offset, false));
        offset += 4;
      } else if (ncType === NC_DOUBLE) {
        vals.push(view.getFloat64(offset, false));
        offset += 8;
      }
    }
    offset += pad4(offset - start);
    return vals.length === 1 ? vals[0] : vals;
  };

  const readAttrList = () => {
    const tag = readUint32();
    const count = readUint32();
    const attrs = {};
    if (tag === 0 && count === 0) return attrs;
    for (let i = 0; i < count; i++) {
      const name = readString();
      const ncType = readUint32();
      const nelems = readUint32();
      attrs[name] = readAttrValue(ncType, nelems);
    }
    return attrs;
  };

  const numrecs = readUint32();

  const dimTag = readUint32();
  const dimCount = readUint32();
  const dims = [];
  if (dimTag !== 0) {
    for (let i = 0; i < dimCount; i++) {
      const name = readString();
      const rawLen = readUint32();
      dims.push({
        name,
        length: rawLen === 0 ? numrecs : rawLen,
        isUnlimited: rawLen === 0,
      });
    }
  }

  const globalAttrs = readAttrList();

  const varTag = readUint32();
  const varCount = readUint32();
  const vars = [];
  if (varTag !== 0) {
    for (let i = 0; i < varCount; i++) {
      const name = readString();
      const ndims = readUint32();
      const dimIds = [];
      for (let d = 0; d < ndims; d++) {
        dimIds.push(readUint32());
      }
      const attrs = readAttrList();
      const type = readUint32();
      const vsize = readUint32();
      const begin = version === 2 ? readInt64AsNumber() : readUint32();
      vars.push({ name, dimIds, attrs, type, vsize, begin });
    }
  }

  const elemSizes = {
    [NC_BYTE]: 1,
    [NC_CHAR]: 1,
    [NC_SHORT]: 2,
    [NC_INT]: 4,
    [NC_FLOAT]: 4,
    [NC_DOUBLE]: 8,
  };

  const readNumericVariable = (v) => {
    const isRecordVar = v.dimIds.length > 0 && dims[v.dimIds[0]]?.isUnlimited;
    const elemSize = elemSizes[v.type] ?? 4;
    const totalElems = v.dimIds.reduce((acc, id, idx) => {
      if (idx === 0 && isRecordVar) return acc;
      return acc * Math.max(1, dims[id]?.length ?? 1);
    }, 1);

    const out = new Array(totalElems);
    let pos = v.begin;
    const scaleFactor =
      typeof v.attrs.scale_factor === 'number' ? v.attrs.scale_factor : 1;
    const addOffset =
      typeof v.attrs.add_offset === 'number' ? v.attrs.add_offset : 0;
    const fillVal =
      typeof v.attrs._FillValue === 'number'
        ? v.attrs._FillValue
        : typeof v.attrs.missing_value === 'number'
          ? v.attrs.missing_value
          : NaN;

    for (let i = 0; i < totalElems; i++) {
      if (pos + elemSize > bytes.byteLength) {
        out[i] = null;
        break;
      }
      let raw = NaN;
      if (v.type === NC_FLOAT) raw = view.getFloat32(pos, false);
      else if (v.type === NC_DOUBLE) raw = view.getFloat64(pos, false);
      else if (v.type === NC_SHORT) raw = view.getInt16(pos, false);
      else if (v.type === NC_INT) raw = view.getInt32(pos, false);
      else if (v.type === NC_BYTE) raw = view.getInt8(pos);
      pos += elemSize;

      if (
        !Number.isFinite(raw) ||
        (Number.isFinite(fillVal) && Math.abs(raw - fillVal) < 1e-5) ||
        Math.abs(raw) > 1e15
      ) {
        out[i] = null;
      } else {
        out[i] = raw * scaleFactor + addOffset;
      }
    }
    return out;
  };

  const latVar = vars.find((v) => /^lat/i.test(v.name));
  const lonVar = vars.find((v) => /^lon/i.test(v.name));
  const timeVar = vars.find((v) => /^time/i.test(v.name) && v.name !== 'time_run');
  const reftimeVar = vars.find((v) => /^reftime|^time_run/i.test(v.name));

  const lats = latVar ? readNumericVariable(latVar).map((v) => Number(v)) : [];
  const lons = lonVar ? readNumericVariable(lonVar).map((v) => Number(v)) : [];

  const parseTimeVar = (tv) => {
    if (!tv) return null;
    const vals = readNumericVariable(tv);
    const units = typeof tv.attrs.units === 'string' ? tv.attrs.units : '';
    const m = units.match(/^(seconds|minutes|hours|days)\s+since\s+(.+)$/i);
    if (!m || vals.length === 0 || vals[0] === null) return null;
    const baseMs = Date.parse(m[2].trim().replace(' ', 'T').replace(/Z?$/, 'Z'));
    if (!Number.isFinite(baseMs)) return null;
    const mult =
      m[1].toLowerCase() === 'seconds'
        ? 1000
        : m[1].toLowerCase() === 'minutes'
          ? 60_000
          : m[1].toLowerCase() === 'hours'
            ? 3_600_000
            : 86_400_000;
    return new Date(baseMs + vals[0] * mult).toISOString();
  };

  const validTime = parseTimeVar(timeVar);
  const initTime = parseTimeVar(reftimeVar) ?? validTime;

  const decodedVars = {};
  for (const name of requestedVars) {
    const found = vars.find((v) => v.name === name);
    if (found) {
      decodedVars[name] = readNumericVariable(found);
    }
  }

  return {
    lats,
    lons,
    rows: lats.length,
    cols: lons.length,
    validTime,
    initTime,
    globalAttrs,
    vars: decodedVars,
  };
}
