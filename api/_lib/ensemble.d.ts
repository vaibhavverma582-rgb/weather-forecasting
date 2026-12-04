import type { AtlasSnapshot } from '../../src/types.ts';

export declare function buildLiveSnapshot(): Promise<AtlasSnapshot>;
export declare function getSnapshot(forceRefresh?: boolean): Promise<AtlasSnapshot>;
