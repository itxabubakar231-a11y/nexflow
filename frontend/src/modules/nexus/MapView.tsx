import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type KeyboardEvent,
} from 'react';
import { Minus, Plus, Maximize, ChevronDown, ChevronLeft, ChevronRight, Hand } from 'lucide-react';
import { arrange, connector, dimensions } from './layout';
import { Node } from './Node';
import type { Edge, Entity, Key } from './graph';

type Camera = { x: number; y: number; zoom: number };
const origin = { x: 0, y: 0, zoom: 1 };
type Props = {
  root: Entity;
  others: Entity[];
  edges: Edge[];
  selected: Key;
  pick: (n: Entity) => void;
  page: number;
  pages: number;
  turn: (p: number) => void;
  reset: number;
  showDetails: () => void;
};
export function MapView({
  root,
  others,
  edges,
  selected,
  pick,
  page,
  pages,
  turn,
  reset,
  showDetails,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, resize] = useState({ w: 800, h: 640 });
  const [camera, set] = useState<Camera>(origin);
  const [touchPan, enablePan] = useState(false);
  const [dragging, drag] = useState(false);
  const start = useRef<{ id: number; x: number; y: number; camera: Camera } | null>(null);
  const [hover, over] = useState<Key>();
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([{ contentRect: r }]) =>
      resize({ w: r.width, h: r.height })
    );
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  const small = size.w < 570;
  const { width, height } = dimensions(small);
  const placed = useMemo(() => arrange(root, others, edges, small), [root, others, edges, small]);
  const byKey = new Map(placed.map((p) => [p.node.key, p]));
  const focus = hover && byKey.has(hover) ? hover : selected;
  const near = new Set(
    edges.flatMap((e) => (e.from === focus ? [e.to] : e.to === focus ? [e.from] : []))
  );
  const maxX = Math.max(...placed.map((p) => Math.abs(p.x))) + width / 2;
  const maxY = Math.max(...placed.map((p) => Math.abs(p.y))) + height / 2;
  const fit = Math.max(
    0.2,
    Math.min(
      small ? 1.08 : 1.13,
      (size.w - (small ? 24 : 56)) / (2 * maxX),
      (size.h - 105) / (2 * maxY)
    )
  );
  const scale = fit * camera.zoom;
  const cx = size.w / 2,
    cy = size.h / 2 - 6;
  const world = `translate(${cx + camera.x}px,${cy + camera.y}px) scale(${scale})`;
  const signature = placed.map((p) => p.node.key).join();
  useLayoutEffect(() => {
    set(origin);
    start.current = null;
    drag(false);
    enablePan(false);
    over(undefined);
  }, [signature, reset, small]);
  function zoomBy(mult: number, x = 0, y = 0) {
    set((c) => {
      const zoom = Math.max(0.55, Math.min(3.5, c.zoom * mult));
      return { zoom, x: x + ((c.x - x) * zoom) / c.zoom, y: y + ((c.y - y) * zoom) / c.zoom };
    });
  }
  useEffect(() => {
    const el = ref.current!;
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      zoomBy(
        Math.exp(-Math.sign(e.deltaY) * 0.12),
        e.clientX - rect.left - rect.width / 2,
        e.clientY - rect.top - rect.height / 2 + 6
      );
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);
  function down(e: PointerEvent<HTMLDivElement>) {
    if (e.pointerType === 'touch' && !touchPan) return;
    if (!e.isPrimary || e.button !== 0 || (e.target as Element).closest('button')) return;
    start.current = { x: e.clientX, y: e.clientY, id: e.pointerId, camera };
    e.currentTarget.setPointerCapture(e.pointerId);
    drag(true);
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const d = start.current;
    if (!d || d.id !== e.pointerId) return;
    set({ ...d.camera, x: d.camera.x + e.clientX - d.x, y: d.camera.y + e.clientY - d.y });
  }
  function stop() {
    start.current = null;
    drag(false);
  }
  function keys(e: KeyboardEvent) {
    const pan: Record<string, number[]> = {
      ArrowLeft: [48, 0],
      ArrowRight: [-48, 0],
      ArrowUp: [0, 48],
      ArrowDown: [0, -48],
    };
    if (Object.hasOwn(pan, e.key)) {
      const [x, y] = pan[e.key];
      set((c) => ({ ...c, x: c.x + x, y: c.y + y }));
    } else if (['+', '='].includes(e.key)) zoomBy(1.2);
    else if (e.key === '-') zoomBy(1 / 1.2);
    else if (e.key === '0' || e.key === 'Home') set(origin);
    else return;
    e.preventDefault();
  }
  return (
    <div
      className="nx-map"
      ref={ref}
      role="group"
      aria-label="Relationship map. Arrow keys pan. Plus and minus zoom. Zero fits all visible records."
      tabIndex={0}
      data-small={small}
      data-pan={touchPan}
      data-touch={navigator.maxTouchPoints > 0}
      data-dragging={dragging}
      onKeyDown={keys}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={stop}
      onLostPointerCapture={stop}
      onPointerCancel={stop}
    >
      <div className="nx-canvas" style={{ transform: world }}>
        <svg className="nx-lines" width="1" height="1" aria-hidden="true">
          {edges.map((e) => {
            const a = byKey.get(e.from)!,
              b = byKey.get(e.to)!;
            const { x, y, u, v, d } = connector(a, b, small);
            const hot = e.from === focus || e.to === focus;
            return (
              <g
                key={e.from + e.to}
                data-active={hot}
                data-secondary={a.slot !== 6 && b.slot !== 6}
              >
                <path d={d} />
                <circle cx={x} cy={y} r="3.7" />
                <circle cx={u} cy={v} r="3.7" />
              </g>
            );
          })}
        </svg>
        {placed.map(({ x, y, node: n, slot }) => (
          <div
            className="nx-position"
            key={n.key}
            style={{
              width,
              height,
              transform: `translate(${x - width / 2}px,${y - height / 2}px)`,
            }}
            onMouseEnter={() => over(n.key)}
            onMouseLeave={() => over(undefined)}
            onFocus={(e) => {
              if (!e.target.matches(':focus-visible')) return;
              if (
                Math.abs(camera.x + x * scale) + (width * scale) / 2 > cx - 10 ||
                Math.abs(camera.y + y * scale) + (height * scale) / 2 > cy - 48
              )
                set((c) => ({ ...c, x: -x * scale, y: -y * scale }));
            }}
          >
            <Node
              node={n}
              root={slot === 6}
              selected={n.key === selected}
              related={near.has(n.key) || n.key === focus}
              onSelect={() => pick(n)}
            />
          </div>
        ))}
      </div>
      <div className="nx-map-caption">
        <span>
          <i />
          {placed.length} record{placed.length === 1 ? '' : 's'}
        </span>
        <span>
          {edges.length} connection{edges.length === 1 ? '' : 's'}
        </span>
      </div>
      {pages > 1 && (
        <div className="nx-pager nx-control">
          <button aria-label="Previous connections" disabled={!page} onClick={() => turn(page - 1)}>
            <ChevronLeft />
          </button>
          {page + 1} / {pages}
          <button
            aria-label="Next connections"
            disabled={page + 1 >= pages}
            onClick={() => turn(page + 1)}
          >
            <ChevronRight />
          </button>
        </div>
      )}
      <div className="nx-control nx-zoom">
        <button
          onClick={() => zoomBy(1 / 1.2)}
          aria-label="Zoom out"
          disabled={camera.zoom <= 0.55}
        >
          <Minus />
        </button>
        <output aria-label="Zoom">{Math.round(scale * 100)}%</output>
        <button onClick={() => zoomBy(1.2)} aria-label="Zoom in" disabled={camera.zoom >= 3.5}>
          <Plus />
        </button>
        <button aria-label="Fit to view" title="Fit to view (0)" onClick={() => set(origin)}>
          <Maximize />
        </button>
      </div>
      <span className="nx-pan">
        <Hand /> Drag to pan
      </span>
      <button
        className="nx-touch nx-tool"
        aria-pressed={touchPan}
        aria-label="Drag map by touch"
        onClick={() => enablePan((v) => !v)}
      >
        <Hand />
        {touchPan ? 'Done' : 'Pan'}
      </button>
      <button className="nx-jump nx-tool" onClick={showDetails}>
        Details <ChevronDown />
      </button>
    </div>
  );
}
