export interface ParsedNetCDFGrid {
  version: number;
  dimensions: Record<string, number>;
  variableNames: string[];
  targetVariable: string;
  lats: number[];
  lons: number[];
  values: Float32Array;
  rows: number;
  cols: number;
  min: number;
  max: number;
  validCount: number;
  byteLength: number;
}

interface NCVariable {
  name: string;
  dimIds: number[];
  attrs: Record<string, unknown>;
  type: number;
  vsize: number;
  begin: number;
}

const NC_BYTE = 1;
const NC_CHAR = 2;
const NC_SHORT = 3;
const NC_INT = 4;
const NC_FLOAT = 5;
const NC_DOUBLE = 6;

function pad4(n: number): number {
  return (4 - (n % 4)) % 4;
}

/**
 * Minimal NetCDF-3 Classic / 64-bit Offset parser (CDF\x01 / CDF\x02)
 * for decoding UCAR THREDDS and HYCOM NCSS grid subsets directly in the browser.
 */
export function parseNetCDF3(
  buffer: ArrayBuffer,
  preferredVar?: string
): ParsedNetCDFGrid {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 16 || bytes[0] !== 0x43 || bytes[1] !== 0x44 || bytes[2] !== 0x46) {
    throw new Error('Response is not a valid NetCDF-3 (CDF) binary stream');
  }
  const version = bytes[3];
  if (version !== 1 && version !== 2) {
    throw new Error(`Unsupported NetCDF version (${version}); expected CDF-1 or CDF-2`);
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

  const readAttrValue = (ncType: number, count: number): unknown => {
    if (ncType === NC_CHAR) {
      const str = decoder.decode(bytes.subarray(offset, offset + count)).replace(/\0+$/, '');
      offset += count + pad4(count);
      return str;
    }
    const vals: number[] = [];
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
    const consumed = offset - start;
    offset += pad4(consumed);
    return vals.length === 1 ? vals[0] : vals;
  };

  const readAttrList = (): Record<string, unknown> => {
    const tag = readUint32();
    const count = readUint32();
    const attrs: Record<string, unknown> = {};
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

  // Dimension list
  const dimTag = readUint32();
  const dimCount = readUint32();
  const dims: { name: string; length: number; isUnlimited: boolean }[] = [];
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

  // Global attributes
  readAttrList();

  // Variable list
  const varTag = readUint32();
  const varCount = readUint32();
  const vars: NCVariable[] = [];
  if (varTag !== 0) {
    for (let i = 0; i < varCount; i++) {
      const name = readString();
      const ndims = readUint32();
      const dimIds: number[] = [];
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

  const readNumericVariable = (v: NCVariable): number[] => {
    const isRecordVar = v.dimIds.length > 0 && dims[v.dimIds[0]]?.isUnlimited;
    const elemSizes: Record<number, number> = {
      [NC_BYTE]: 1,
      [NC_CHAR]: 1,
      [NC_SHORT]: 2,
      [NC_INT]: 4,
      [NC_FLOAT]: 4,
      [NC_DOUBLE]: 8,
    };
    const elemSize = elemSizes[v.type] ?? 4;
    const totalElems = v.dimIds.reduce((acc, id, idx) => {
      if (idx === 0 && isRecordVar) return acc; // read first time slice for 2D/3D record vars
      return acc * Math.max(1, dims[id]?.length ?? 1);
    }, 1);

    const out: number[] = new Array(totalElems);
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
      if (pos + elemSize > buffer.byteLength) {
        out[i] = NaN;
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
        (Number.isFinite(fillVal) && Math.abs(raw - fillVal) < 1e-6) ||
        Math.abs(raw) > 1e15
      ) {
        out[i] = NaN;
      } else {
        out[i] = raw * scaleFactor + addOffset;
      }
    }
    return out;
  };

  const latVar = vars.find((v) => /^lat/i.test(v.name));
  const lonVar = vars.find((v) => /^lon/i.test(v.name));
  const lats = latVar ? readNumericVariable(latVar) : [];
  const lons = lonVar ? readNumericVariable(lonVar) : [];

  const dataVar =
    (preferredVar ? vars.find((v) => v.name === preferredVar) : undefined) ??
    vars.find(
      (v) =>
        v.dimIds.length >= 2 &&
        !/^(lat|lon|time|reftime|height|isobaric|depth)/i.test(v.name)
    ) ??
    vars[vars.length - 1];

  if (!dataVar) {
    throw new Error('No gridded data variable found in NetCDF subset');
  }

  const rawValues = readNumericVariable(dataVar);
  const rows = lats.length || (dataVar.dimIds.length >= 2 ? dims[dataVar.dimIds[dataVar.dimIds.length - 2]]?.length ?? 1 : 1);
  const cols = lons.length || (dataVar.dimIds.length >= 1 ? dims[dataVar.dimIds[dataVar.dimIds.length - 1]]?.length ?? 1 : 1);

  const sliceLen = rows * cols;
  const values = new Float32Array(sliceLen);
  let min = Infinity;
  let max = -Infinity;
  let validCount = 0;

  for (let i = 0; i < sliceLen; i++) {
    const val = i < rawValues.length ? rawValues[i] : NaN;
    values[i] = val;
    if (Number.isFinite(val)) {
      if (val < min) min = val;
      if (val > max) max = val;
      validCount++;
    }
  }

  const dimensions: Record<string, number> = {};
  for (const d of dims) dimensions[d.name] = d.length;

  return {
    version,
    dimensions,
    variableNames: vars.map((v) => v.name),
    targetVariable: dataVar.name,
    lats,
    lons,
    values,
    rows,
    cols,
    min: Number.isFinite(min) ? min : 0,
    max: Number.isFinite(max) ? max : 0,
    validCount,
    byteLength: buffer.byteLength,
  };
}
