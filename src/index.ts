// 
//  react-treecraft — Public API
// 

// Main component
export { TreeCraft } from './components/TreeCraft';

// Optional companion components
export { TreeSearch } from './components/TreeSearch';
export type { TreeSearchProps } from './components/TreeSearch';
export { MiniMap } from './components/MiniMap';
export { DefaultCollapseBtn } from './components/DefaultCollapseBtn';
export { TreeConnector } from './components/TreeConnector';
export { TreeExport } from './components/TreeExport';

// State management hook
export { useTreeCraft } from './hooks/useTreeCraft';

// Utility functions (tree-helpers) — power users can import directly
export {
  generateId,
  toArray,
  annotate,
  findNode,
  getPath,
  collectDescendantIds,
  collectAllIds,
  addChildNode,
  removeNode,
  updateNodeData,
  moveNode,
  flattenTree,
  buildTree,
} from './utils/tree-helpers';

// Export utilities
export {
  exportToSvg,
  exportToPng,
  exportToJson,
  importFromJson,
  readJsonFile,
  downloadSvg,
  downloadPng,
  downloadJson,
  downloadFile,
} from './utils/export';

// Full TypeScript types
export type {
  TreeNode,
  InternalNode,
  RenderNodeProps,
  RenderCollapseBtnProps,
  TreeCraftProps,
  TreeCraftRef,
  TreeCraftTheme,
  PersistStorageType,
  StorageAdapter,
  TreeCraftPersistOptions,
  TreeCraftPersistProp,
  UseTreeCraftPersistOptions,
  UseTreeCraftPersistProp,
  UseTreeCraftOptions,
  UseTreeCraftReturn,
  AnimationPreset,
  Orientation,
  MiniMapPosition,
  MiniMapProps,
  DropPosition,
  NodeMoveEvent,
  CanDropFn,
  ConnectorType,
  ConnectorPattern,
  ExportFormat,
  SvgExportOptions,
  PngExportOptions,
  JsonExportOptions,
  TreeExportProps,
} from './types';
