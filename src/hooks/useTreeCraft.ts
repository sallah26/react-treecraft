// 
//  react-treecraft — useTreeCraft Hook
//  The built-in state manager. Zero boilerplate for consumers.
// 
import { useState, useCallback, useEffect, useMemo } from 'react';
import {
  exportToJson,
  downloadJson as downloadJsonUtil,
  importFromJson,
} from '../utils/export';
import {
  resolveStorage,
  readPersistedEnvelope,
  writePersistedEnvelope,
  removePersistedEnvelope,
  sanitizeStringArray,
  type UseTreeCraftPersistedState,
} from '../utils/storage';
import type {
  TreeNode,
  UseTreeCraftOptions,
  UseTreeCraftReturn,
  DropPosition,
  JsonExportOptions,
} from '../types';
import {
  toArray,
  generateId,
  findNode,
  getPath,
  addChildNode,
  removeNode as removeNodeUtil,
  updateNodeData,
  moveNode as moveNodeUtil,
  flattenTree,
  collectAllIds,
} from '../utils/tree-helpers';

function isValidTreeData<T>(raw: unknown): raw is TreeNode<T> | TreeNode<T>[] {
  if (Array.isArray(raw)) {
    return raw.every((n) => n && typeof n === 'object' && typeof (n as TreeNode<T>).id === 'string');
  }
  return Boolean(raw && typeof raw === 'object' && typeof (raw as TreeNode<T>).id === 'string');
}

export function useTreeCraft<T = Record<string, unknown>>(
  options: UseTreeCraftOptions<T>,
): UseTreeCraftReturn<T> {
  const [data, setData] = useState<TreeNode<T> | TreeNode<T>[]>(options.initialData);
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set());
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const rawPersist = options.persist;
  const persistKey = typeof rawPersist === 'string' ? rawPersist : rawPersist?.key ?? '';
  const persistStorage = typeof rawPersist === 'object' ? rawPersist?.storage : undefined;
  const persistVersion = typeof rawPersist === 'object' ? rawPersist?.version ?? 1 : 1;
  const persistData = typeof rawPersist === 'object' ? rawPersist?.data ?? true : true;
  const persistCollapse = typeof rawPersist === 'object' ? rawPersist?.collapse ?? true : true;
  const persistSelection = typeof rawPersist === 'object' ? rawPersist?.selection ?? true : true;
  const persistToken = persistKey ? `${persistKey}::${persistVersion}` : '';

  const storageAdapter = useMemo(
    () => (persistKey ? resolveStorage(persistStorage) : null),
    [persistKey, persistStorage],
  );
  const [hydratedToken, setHydratedToken] = useState<string | null>(null);

  // Restore persisted hook state on mount / key change (SSR-safe)
  useEffect(() => {
    if (!persistToken || !storageAdapter) {
      setHydratedToken(null);
      return;
    }
    const saved = readPersistedEnvelope<UseTreeCraftPersistedState<TreeNode<T> | TreeNode<T>[]>>(
      storageAdapter,
      persistKey,
      persistVersion,
    );
    if (saved) {
      if (persistData && isValidTreeData<T>(saved.data)) {
        setData(saved.data);
      }
      if (persistCollapse) {
        const restoredCollapsed = sanitizeStringArray(saved.collapsedIds);
        if (restoredCollapsed) setCollapsedIds(new Set(restoredCollapsed));
      }
      if (persistSelection) {
        const restoredSelected = sanitizeStringArray(saved.selectedIds);
        if (restoredSelected) setSelectedIds(new Set(restoredSelected));
      }
    }
    setHydratedToken(persistToken);
  }, [persistToken, persistKey, persistVersion, storageAdapter, persistData, persistCollapse, persistSelection]);

  // Persist changes once hydrated
  useEffect(() => {
    if (!persistToken || !storageAdapter || hydratedToken !== persistToken) return;
    const payload: UseTreeCraftPersistedState<TreeNode<T> | TreeNode<T>[]> = {
      version: persistVersion,
      ...(persistData ? { data } : {}),
      ...(persistCollapse ? { collapsedIds: [...collapsedIds] } : {}),
      ...(persistSelection ? { selectedIds: [...selectedIds] } : {}),
    };
    writePersistedEnvelope(storageAdapter, persistKey, payload);
  }, [
    persistToken,
    hydratedToken,
    storageAdapter,
    persistKey,
    persistVersion,
    persistData,
    persistCollapse,
    persistSelection,
    data,
    collapsedIds,
    selectedIds,
  ]);

  const clearPersistedState = useCallback(() => {
    if (!persistKey || !storageAdapter) return;
    removePersistedEnvelope(storageAdapter, persistKey);
  }, [persistKey, storageAdapter]);

  const nodes = useCallback(() => toArray(data), [data]);
  const isForest = Array.isArray(data);

  //  Tree Mutations 

  const addChild = useCallback(
    (parentId: string, nodeData: T, id?: string) => {
      const newNode: TreeNode<T> = { id: id ?? generateId(), data: nodeData, children: [] };
      setData((prev) => {
        const arr = toArray(prev);
        const updated = addChildNode(arr, parentId, newNode);
        return isForest ? updated : updated[0];
      });
    },
    [isForest],
  );

  const removeNode = useCallback(
    (id: string) => {
      setData((prev) => {
        const arr = toArray(prev);
        const updated = removeNodeUtil(arr, id);
        return isForest ? updated : updated[0] ?? prev;
      });
      // clean up collapsed/selected state for removed node
      setCollapsedIds((prev) => { const next = new Set(prev); next.delete(id); return next; });
      setSelectedIds((prev) => { const next = new Set(prev); next.delete(id); return next; });
    },
    [isForest],
  );

  const updateNode = useCallback(
    (id: string, partialData: Partial<T>) => {
      setData((prev) => {
        const arr = toArray(prev);
        const updated = updateNodeData(arr, id, partialData);
        return isForest ? updated : updated[0];
      });
    },
    [isForest],
  );

  const moveNode = useCallback(
    (nodeId: string, targetId: string, position: DropPosition = 'inside') => {
      setData((prev) => {
        const arr = toArray(prev);
        const updated = moveNodeUtil(arr, nodeId, targetId, position);
        return isForest ? updated : updated[0] ?? prev;
      });
    },
    [isForest],
  );

  //  Collapse Controls ─

  const collapse = useCallback((id: string) => {
    setCollapsedIds((prev) => new Set(prev).add(id));
  }, []);

  const expand = useCallback((id: string) => {
    setCollapsedIds((prev) => { const next = new Set(prev); next.delete(id); return next; });
  }, []);

  const toggleCollapse = useCallback((id: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);

  const collapseAll = useCallback(() => {
    setCollapsedIds(new Set(collectAllIds(nodes())));
  }, [nodes]);

  const expandAll = useCallback(() => {
    setCollapsedIds(new Set());
  }, []);

  //  Selection Controls 

  const select = useCallback((id: string) => {
    setSelectedIds((prev) => new Set(prev).add(id));
  }, []);

  const deselect = useCallback((id: string) => {
    setSelectedIds((prev) => { const next = new Set(prev); next.delete(id); return next; });
  }, []);

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);

  const clearSelection = useCallback(() => setSelectedIds(new Set()), []);

  //  Queries 

  const find = useCallback(
    (id: string): TreeNode<T> | null => findNode(nodes(), id),
    [nodes],
  );

  const getPathFn = useCallback(
    (id: string): TreeNode<T>[] => getPath(nodes(), id) ?? [],
    [nodes],
  );

  const toFlat = useCallback(
    () => flattenTree(nodes()),
    [nodes],
  );

  //  Export / Import Utilities 

  const exportJson = useCallback(
    (options?: JsonExportOptions) => exportToJson(data, options),
    [data],
  );

  const downloadJson = useCallback(
    (filename?: string, options?: JsonExportOptions) => {
      downloadJsonUtil(data, filename, options);
    },
    [data],
  );

  const importJson = useCallback(
    (jsonString: string) => {
      const imported = importFromJson<T>(jsonString);
      setData(imported);
    },
    [],
  );

  return {
    data,
    setData,
    addChild,
    removeNode,
    updateNode,
    moveNode,
    collapsedIds,
    collapse,
    expand,
    toggleCollapse,
    collapseAll,
    expandAll,
    selectedIds,
    select,
    deselect,
    toggleSelect,
    clearSelection,
    find,
    getPath: getPathFn,
    toFlat,
    exportJson,
    downloadJson,
    importJson,
    clearPersistedState,
  };
}
