// @vitest-environment jsdom
//
//  Persistence contracts for TreeCraft, MiniMap, and useTreeCraft
//
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import React, { act, createRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { TreeCraft } from '../src/components/TreeCraft';
import { useTreeCraft } from '../src/hooks/useTreeCraft';
import type {
  TreeNode,
  TreeCraftProps,
  TreeCraftRef,
  StorageAdapter,
  UseTreeCraftReturn,
} from '../src/types';

interface Item {
  label: string;
}

const tree: TreeNode<Item> = {
  id: 'root',
  data: { label: 'Root' },
  children: [
    {
      id: 'c1',
      data: { label: 'Child 1' },
      children: [{ id: 'g1', data: { label: 'Grandchild 1' } }],
    },
    { id: 'c2', data: { label: 'Child 2' } },
  ],
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const flush = () => act(async () => { await sleep(20); });

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  }
  if (typeof globalThis.requestAnimationFrame === 'undefined') {
    globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) =>
      setTimeout(() => cb(Date.now()), 16) as unknown as number) as typeof requestAnimationFrame;
    globalThis.cancelAnimationFrame = ((id: number) => clearTimeout(id)) as typeof cancelAnimationFrame;
  }
  HTMLCanvasElement.prototype.getContext = (() => null) as unknown as HTMLCanvasElement['getContext'];
  if (!HTMLElement.prototype.scrollTo) {
    HTMLElement.prototype.scrollTo = function (opts?: ScrollToOptions | number, y?: number) {
      if (typeof opts === 'object' && opts) {
        if (typeof opts.left === 'number') this.scrollLeft = opts.left;
        if (typeof opts.top === 'number') this.scrollTop = opts.top;
      } else if (typeof opts === 'number') {
        this.scrollLeft = opts;
        if (typeof y === 'number') this.scrollTop = y;
      }
    };
  }
});

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  sessionStorage.clear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function renderTree(props: Partial<TreeCraftProps<Item>> = {}, ref?: React.Ref<TreeCraftRef>) {
  act(() => {
    root.render(
      <TreeCraft<Item>
        ref={ref}
        data={tree}
        renderNode={({ node }) => <span data-testid={`node-${node.id}`}>{node.data.label}</span>}
        {...props}
      />,
    );
  });
}

describe('TreeCraft state persistence', () => {
  it('persists and restores zoom/pan transform in localStorage via string key', async () => {
    const key = 'tc-zoom-persist';
    renderTree({ zoomable: true, persist: key });
    await flush();

    const viewport = container.querySelector('.tc-viewport') as HTMLElement;
    act(() => {
      viewport.dispatchEvent(
        new WheelEvent('wheel', { deltaY: -120, clientX: 0, clientY: 0, bubbles: true, cancelable: true }),
      );
    });

    // Wait past GESTURE_SETTLE_MS (400ms)
    await act(async () => { await sleep(460); });

    const raw = localStorage.getItem(key);
    expect(raw).toBeTruthy();
    const saved = JSON.parse(raw!);
    expect(saved.version).toBe(1);
    expect(saved.transform.scale).toBeGreaterThan(1);
    const savedScale = saved.transform.scale;

    // Remount fresh instance with same key
    act(() => root.unmount());
    root = createRoot(container);
    renderTree({ zoomable: true, persist: key });
    await flush();

    const canvas = container.querySelector('.tc-canvas') as HTMLElement;
    expect(canvas.style.transform).toContain(`scale(${savedScale})`);
  });

  it('persists and restores native viewport scroll when zoomable is false', async () => {
    const key = 'tc-scroll-persist';
    renderTree({ zoomable: false, persist: key });
    await flush();

    const viewport = container.querySelector('.tc-viewport') as HTMLElement;
    Object.defineProperty(viewport, 'scrollLeft', { value: 140, writable: true, configurable: true });
    Object.defineProperty(viewport, 'scrollTop', { value: 85, writable: true, configurable: true });
    act(() => {
      viewport.dispatchEvent(new Event('scroll'));
    });

    await act(async () => { await sleep(300); });
    const saved = JSON.parse(localStorage.getItem(key)!);
    expect(saved.scroll).toEqual({ left: 140, top: 85 });

    // Fresh mount should apply saved scroll
    act(() => root.unmount());
    root = createRoot(container);
    renderTree({ zoomable: false, persist: key });
    await flush();

    const freshViewport = container.querySelector('.tc-viewport') as HTMLElement;
    expect(freshViewport.scrollLeft).toBe(140);
    expect(freshViewport.scrollTop).toBe(85);
  });

  it('persists collapse, selection, and MiniMap state in sessionStorage', async () => {
    const key = 'tc-session-all';
    renderTree({
      persist: { key, storage: 'session' },
      selectable: true,
      selectPath: true,
      miniMap: true,
    });
    await flush();

    // Collapse c1 via its toggle button
    const c1Wrapper = container.querySelector('[data-tc-node-id="c1"]')?.closest('.tc-branch') as HTMLElement;
    const collapseBtn = c1Wrapper.querySelector('.tc-collapse-btn') as HTMLButtonElement;
    act(() => collapseBtn.click());

    // Select c2
    const c2Node = container.querySelector('[data-tc-node-id="c2"] .tc-node-inner') as HTMLElement;
    act(() => c2Node.click());

    // Cycle MiniMap position & minimize
    const cornerBtn = container.querySelector('.tc-minimap__actions button:first-child') as HTMLButtonElement;
    const minBtn = container.querySelector('.tc-minimap__actions button:last-child') as HTMLButtonElement;
    act(() => cornerBtn.click());
    act(() => minBtn.click());
    await flush();

    expect(localStorage.getItem(key)).toBeNull();
    const saved = JSON.parse(sessionStorage.getItem(key)!);
    expect(saved.collapsedIds).toContain('c1');
    expect(saved.selectedIds).toEqual(expect.arrayContaining(['root', 'c2']));
    expect(saved.miniMap).toEqual({ position: 'bottom-left', minimized: true });

    // Fresh mount restores all of them
    act(() => root.unmount());
    root = createRoot(container);
    renderTree({
      persist: { key, storage: 'session' },
      selectable: true,
      selectPath: true,
      miniMap: true,
    });
    await flush();

    expect(container.querySelector('[data-tc-node-id="g1"]')).toBeNull();
    expect(container.querySelector('.tc-minimap--bottom-left')).toBeTruthy();
    expect(container.querySelector('.tc-minimap--minimized')).toBeTruthy();
    expect(
      container.querySelector('[data-tc-node-id="c2"]')?.classList.contains('tc-node-wrapper--selected'),
    ).toBe(true);
  });

  it('supports a custom StorageAdapter and respects slice opt-out flags', async () => {
    const store = new Map<string, string>();
    const customAdapter: StorageAdapter = {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => { store.set(k, v); },
      removeItem: (k) => { store.delete(k); },
    };

    renderTree({
      persist: {
        key: 'custom-key',
        storage: customAdapter,
        selection: false,
        collapse: true,
      },
      selectable: true,
    });
    await flush();

    const c2Node = container.querySelector('[data-tc-node-id="c2"] .tc-node-inner') as HTMLElement;
    act(() => c2Node.click());
    await flush();

    const saved = JSON.parse(store.get('custom-key')!);
    expect(saved.selectedIds).toBeUndefined();
    expect(saved.collapsedIds).toEqual([]);
  });

  it('invalidates stored state when version changes and clamps out-of-range scale', async () => {
    const key = 'tc-version-check';
    localStorage.setItem(
      key,
      JSON.stringify({
        version: 1,
        transform: { scale: 999, x: 50, y: -30 },
        collapsedIds: ['c1'],
      }),
    );

    // Same version clamps scale to max 4
    renderTree({ zoomable: true, persist: { key, version: 1 } });
    await flush();
    const canvas = container.querySelector('.tc-canvas') as HTMLElement;
    expect(canvas.style.transform).toContain('scale(4)');

    // Bumped version discards version 1 state
    act(() => root.unmount());
    root = createRoot(container);
    renderTree({ zoomable: true, persist: { key, version: 2 } });
    await flush();
    const freshCanvas = container.querySelector('.tc-canvas') as HTMLElement;
    expect(freshCanvas.style.transform).toContain('scale(1)');
    expect(container.querySelector('[data-tc-node-id="g1"]')).toBeTruthy();
  });

  it('respects controlled props over persisted values', async () => {
    const key = 'tc-controlled-wins';
    localStorage.setItem(
      key,
      JSON.stringify({
        version: 1,
        collapsedIds: ['c1'],
        selectedIds: ['c2'],
      }),
    );

    renderTree({
      persist: key,
      collapsedIds: [],
      selectedIds: ['c1'],
      selectable: true,
    });
    await flush();

    // g1 remains visible because controlled collapsedIds=[] wins
    expect(container.querySelector('[data-tc-node-id="g1"]')).toBeTruthy();
    expect(
      container.querySelector('[data-tc-node-id="c1"]')?.classList.contains('tc-node-wrapper--selected'),
    ).toBe(true);
    expect(
      container.querySelector('[data-tc-node-id="c2"]')?.classList.contains('tc-node-wrapper--selected'),
    ).toBe(false);
  });

  it('resets stored view on resetView() and wipes all stored state on clearPersistedState()', async () => {
    const key = 'tc-ref-methods';
    const ref = createRef<TreeCraftRef>();
    localStorage.setItem(
      key,
      JSON.stringify({
        version: 1,
        transform: { scale: 2, x: 40, y: 60 },
        collapsedIds: ['c1'],
      }),
    );

    renderTree({ zoomable: true, persist: key }, ref);
    await flush();

    act(() => ref.current?.resetView());
    await flush();

    const afterReset = JSON.parse(localStorage.getItem(key)!);
    expect(afterReset.transform).toBeUndefined();
    expect(afterReset.collapsedIds).toEqual(['c1']);

    act(() => ref.current?.clearPersistedState());
    expect(localStorage.getItem(key)).toBeNull();
  });

  it('handles corrupted JSON and blocked storage gracefully without throwing', async () => {
    const key = 'tc-corrupt';
    localStorage.setItem(key, '{not-valid-json');
    expect(() => renderTree({ persist: key })).not.toThrow();
    await flush();

    const throwingAdapter: StorageAdapter = {
      getItem: () => { throw new Error('SecurityError'); },
      setItem: () => { throw new Error('QuotaExceededError'); },
      removeItem: () => { throw new Error('SecurityError'); },
    };

    act(() => root.unmount());
    root = createRoot(container);
    expect(() =>
      renderTree({ persist: { key: 'blocked', storage: throwingAdapter } }),
    ).not.toThrow();
    await flush();
  });
});

describe('useTreeCraft persistence', () => {
  it('persists and restores data, collapsedIds, and selectedIds, and clears via clearPersistedState()', async () => {
    const key = 'hook-persist-test';
    let hookApi!: UseTreeCraftReturn<Item>;

    function Harness({ storageType = 'local' as const }: { storageType?: 'local' | 'session' }) {
      hookApi = useTreeCraft<Item>({
        initialData: tree,
        persist: { key, storage: storageType },
      });
      return null;
    }

    act(() => root.render(<Harness />));
    await flush();

    act(() => {
      hookApi.addChild('c2', { label: 'Added Child' }, 'c2-new');
      hookApi.collapse('c1');
      hookApi.select('c2-new');
    });
    await flush();

    const saved = JSON.parse(localStorage.getItem(key)!);
    expect(saved.collapsedIds).toEqual(['c1']);
    expect(saved.selectedIds).toEqual(['c2-new']);
    expect(JSON.stringify(saved.data)).toContain('c2-new');

    // Remount fresh hook instance
    act(() => root.unmount());
    root = createRoot(container);
    act(() => root.render(<Harness />));
    await flush();

    expect(hookApi.find('c2-new')?.data.label).toBe('Added Child');
    expect(hookApi.collapsedIds.has('c1')).toBe(true);
    expect(hookApi.selectedIds.has('c2-new')).toBe(true);

    act(() => hookApi.clearPersistedState());
    expect(localStorage.getItem(key)).toBeNull();
  });
});
