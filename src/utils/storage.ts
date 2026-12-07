//
//  react-treecraft — Safe Persistence Helpers (localStorage / sessionStorage / custom)
//
import type {
  MiniMapPosition,
  PersistStorageType,
  StorageAdapter,
} from '../types';

export interface ViewTransformSnapshot {
  scale: number;
  x: number;
  y: number;
}

export interface ScrollSnapshot {
  left: number;
  top: number;
}

export interface TreeCraftPersistedState {
  version: number;
  transform?: ViewTransformSnapshot;
  scroll?: ScrollSnapshot;
  collapsedIds?: string[];
  selectedIds?: string[];
  focusedNodeId?: string;
  highlightPath?: string;
  miniMap?: {
    position?: MiniMapPosition;
    minimized?: boolean;
  };
}

export interface UseTreeCraftPersistedState<T = unknown> {
  version: number;
  data?: T;
  collapsedIds?: string[];
  selectedIds?: string[];
}

const VALID_MINIMAP_POSITIONS = new Set<MiniMapPosition>([
  'top-right',
  'bottom-right',
  'top-left',
  'bottom-left',
]);

/**
 * Safely resolve a StorageAdapter from 'local', 'session', or a custom adapter.
 * Returns null in SSR environments or when browser storage is blocked.
 */
export function resolveStorage(
  storage: PersistStorageType | StorageAdapter = 'local',
): StorageAdapter | null {
  if (typeof storage === 'object' && storage !== null) {
    return storage;
  }
  if (typeof window === 'undefined') return null;
  try {
    return storage === 'session' ? window.sessionStorage : window.localStorage;
  } catch {
    return null;
  }
}

export function readPersistedEnvelope<T extends { version: number }>(
  adapter: StorageAdapter | null,
  key: string,
  expectedVersion: number,
): T | null {
  if (!adapter || !key) return null;
  try {
    const raw = adapter.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== 'object' || parsed.version !== expectedVersion) {
      return null;
    }
    return parsed as unknown as T;
  } catch {
    return null;
  }
}

export function writePersistedEnvelope<T extends { version: number }>(
  adapter: StorageAdapter | null,
  key: string,
  payload: T,
): void {
  if (!adapter || !key) return;
  try {
    adapter.setItem(key, JSON.stringify(payload));
  } catch {
    // Ignore quota exceeded / private browsing / read-only storage errors
  }
}

export function removePersistedEnvelope(
  adapter: StorageAdapter | null,
  key: string,
): void {
  if (!adapter || !key) return;
  try {
    adapter.removeItem(key);
  } catch {
    // Ignore restricted storage errors
  }
}

export function sanitizeTransform(raw: unknown): ViewTransformSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj.scale !== 'number' || !Number.isFinite(obj.scale) ||
    typeof obj.x !== 'number' || !Number.isFinite(obj.x) ||
    typeof obj.y !== 'number' || !Number.isFinite(obj.y)
  ) {
    return null;
  }
  return {
    scale: Math.min(4, Math.max(0.15, obj.scale)),
    x: obj.x,
    y: obj.y,
  };
}

export function sanitizeScroll(raw: unknown): ScrollSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj.left !== 'number' || !Number.isFinite(obj.left) ||
    typeof obj.top !== 'number' || !Number.isFinite(obj.top)
  ) {
    return null;
  }
  return {
    left: Math.max(0, obj.left),
    top: Math.max(0, obj.top),
  };
}

export function sanitizeStringArray(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  return raw.filter((v): v is string => typeof v === 'string');
}

export function sanitizeMiniMapPosition(raw: unknown): MiniMapPosition | null {
  if (typeof raw !== 'string') return null;
  return VALID_MINIMAP_POSITIONS.has(raw as MiniMapPosition) ? (raw as MiniMapPosition) : null;
}

