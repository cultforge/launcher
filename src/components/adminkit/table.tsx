/**
 * Data tables for both admin surfaces: dense rows, sortable headers,
 * selection with a bulk bar, ⋯ row menus, pagination and loading / error /
 * empty states inside the table. The toolbar pieces (search, filter chips)
 * sit above it.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Ellipsis, RefreshCw, Search, TriangleExclamationPoint, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Menu, type MenuItem } from "@/components/ui/Overlay";
import { cn } from "@/lib/cn";
import { Check, DOT, SkeletonBar, type KitTone } from "./bits";

export interface Column<T> {
  id: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  /** px, or any CSS width ("22%"). Omit to share the rest. */
  width?: number | string;
  /** Makes the column sortable. */
  sort?: (row: T) => string | number | null | undefined;
  align?: "left" | "right";
  className?: string;
}

export type SortState = { id: string; dir: "asc" | "desc" } | null;

export interface DataTableProps<T> {
  label: string;
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  empty?: { title: string; body?: ReactNode; action?: ReactNode };
  defaultSort?: SortState;
  /** Controlled selection; omit both to hide the checkbox column. */
  selected?: Set<string>;
  onSelectedChange?: (next: Set<string>) => void;
  canSelect?: (row: T) => boolean;
  onRowClick?: (row: T) => void;
  /** Row shown as open (drawer). */
  activeKey?: string | null;
  rowMenu?: (row: T) => MenuItem[];
  /** Status edge on the left of a row. */
  rowTone?: (row: T) => KitTone | undefined;
  rowClassName?: (row: T) => string | undefined;
  /** Rows per page; 0 shows everything. */
  pageSize?: number;
  /** Extra footer content (e.g. "Load older"). */
  footer?: ReactNode;
  /** Total known to the server, when more exist than were loaded. */
  total?: number | null;
  skeleton?: number;
  className?: string;
  /** No outer border (inside a Panel). */
  bare?: boolean;
  /** Hide the "x of y" footer when there is one page. */
  quietFooter?: boolean;
}

function compare(a: unknown, b: unknown) {
  if (a === b) return 0;
  if (a === null || a === undefined || a === "") return 1;
  if (b === null || b === undefined || b === "") return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });
}

export function DataTable<T>({
  label,
  rows,
  columns,
  rowKey,
  loading,
  error,
  onRetry,
  empty,
  defaultSort = null,
  selected,
  onSelectedChange,
  canSelect,
  onRowClick,
  activeKey,
  rowMenu,
  rowTone,
  rowClassName,
  pageSize = 50,
  footer,
  total,
  skeleton = 6,
  className,
  bare,
  quietFooter,
}: DataTableProps<T>) {
  const [sort, setSort] = useState<SortState>(defaultSort);
  const [page, setPage] = useState(0);
  const [cursor, setCursor] = useState(-1);
  const box = useRef<HTMLDivElement>(null);
  const selectable = !!selected && !!onSelectedChange;

  const sortCol = sort ? columns.find((c) => c.id === sort.id && c.sort) : undefined;
  const sorted = sortCol && sort ? [...rows].sort((a, b) => compare(sortCol.sort!(a), sortCol.sort!(b)) * (sort.dir === "asc" ? 1 : -1)) : rows;
  const pages = pageSize > 0 ? Math.max(1, Math.ceil(sorted.length / pageSize)) : 1;
  const at = Math.min(page, pages - 1);
  const shown = pageSize > 0 ? sorted.slice(at * pageSize, at * pageSize + pageSize) : sorted;
  const pickable = selectable ? shown.filter((r) => !canSelect || canSelect(r)) : [];
  const allOn = pickable.length > 0 && pickable.every((r) => selected!.has(rowKey(r)));
  const someOn = pickable.some((r) => selected!.has(rowKey(r)));
  const span = columns.length + (selectable ? 1 : 0) + (rowMenu ? 1 : 0);
  const cur = cursor >= shown.length ? shown.length - 1 : cursor;

  const toggle = (k: string) => {
    if (!selected || !onSelectedChange) return;
    const n = new Set(selected);
    if (n.has(k)) n.delete(k);
    else n.add(k);
    onSelectedChange(n);
  };
  const onSort = (id: string) => {
    setPage(0);
    setSort((s) => (s?.id !== id ? { id, dir: "asc" } : s.dir === "asc" ? { id, dir: "desc" } : null));
  };

  // j/k (arrows) move, Enter opens, x selects, while focus is in the table.
  const live = useRef({ shown, cur, onRowClick, toggle, rowKey });
  useEffect(() => {
    live.current = { shown, cur, onRowClick, toggle, rowKey };
  });
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || e.ctrlKey || e.metaKey || e.altKey) return;
      const L = live.current;
      if (e.key === "j" || e.key === "ArrowDown") {
        e.preventDefault();
        setCursor((c) => Math.min(L.shown.length - 1, c + 1));
      } else if (e.key === "k" || e.key === "ArrowUp") {
        e.preventDefault();
        setCursor((c) => Math.max(0, c - 1));
      } else if (e.key === "Enter" && t === el && L.cur >= 0 && L.shown[L.cur]) {
        L.onRowClick?.(L.shown[L.cur]);
      } else if (e.key === "x" && L.cur >= 0 && L.shown[L.cur]) {
        L.toggle(L.rowKey(L.shown[L.cur]));
      }
    };
    el.addEventListener("keydown", onKey);
    return () => el.removeEventListener("keydown", onKey);
  }, []);

  const firstLoad = loading && !rows.length;
  const failed = !!error && !rows.length;
  const from = sorted.length ? at * (pageSize || sorted.length) + 1 : 0;
  const to = at * (pageSize || sorted.length) + shown.length;
  const showFooter = !!footer || pages > 1 || (!quietFooter && sorted.length > 0);

  return (
    <div ref={box} tabIndex={0} aria-label={label} className={cn("min-w-0 outline-none", !bare && "rounded-lg border border-line", className)}>
      {error && rows.length > 0 && (
        <div className="flex items-center gap-2 border-b border-line bg-bad/[0.05] px-3 py-1.5 text-[12px] text-fg-2">
          <TriangleExclamationPoint className="size-3.5 shrink-0 text-bad" />
          <span className="min-w-0 flex-1 truncate">Showing older data. {error}</span>
          {onRetry && (
            <Button size="xs" variant="ghost" onClick={onRetry}>
              Retry
            </Button>
          )}
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full table-fixed border-separate border-spacing-0 text-left text-[12.5px]">
          <colgroup>
            {selectable && <col style={{ width: 40 }} />}
            {columns.map((c) => (
              <col key={c.id} style={{ width: c.width }} />
            ))}
            {rowMenu && <col style={{ width: 44 }} />}
          </colgroup>
          <thead>
            <tr>
              {selectable && (
                <th className={cn("h-9 border-b border-line bg-ink-1 pl-3.5", !bare && "rounded-tl-lg")}>
                  <Check
                    checked={allOn}
                    indeterminate={!allOn && someOn}
                    disabled={!pickable.length}
                    label="Select all on this page"
                    onChange={(v) => {
                      const n = new Set(selected);
                      for (const r of pickable) {
                        if (v) n.add(rowKey(r));
                        else n.delete(rowKey(r));
                      }
                      onSelectedChange!(n);
                    }}
                  />
                </th>
              )}
              {columns.map((c, i) => {
                const on = sort?.id === c.id;
                return (
                  <th
                    key={c.id}
                    scope="col"
                    aria-sort={on ? (sort!.dir === "asc" ? "ascending" : "descending") : undefined}
                    className={cn(
                      "h-9 border-b border-line bg-ink-1 px-3 text-[11.5px] font-medium text-fg-3",
                      c.align === "right" && "text-right",
                      !bare && i === 0 && !selectable && "rounded-tl-lg",
                      !bare && i === columns.length - 1 && !rowMenu && "rounded-tr-lg",
                    )}
                  >
                    {c.sort ? (
                      <button type="button" onClick={() => onSort(c.id)} className={cn("group inline-flex max-w-full items-center gap-1 hover:text-fg", on && "text-fg", c.align === "right" && "flex-row-reverse")}>
                        <span className="truncate">{c.header}</span>
                        {on ? (
                          sort!.dir === "asc" ? <ArrowUp className="size-3 shrink-0" /> : <ArrowDown className="size-3 shrink-0" />
                        ) : (
                          <ArrowDown className="size-3 shrink-0 opacity-0 group-hover:opacity-40" />
                        )}
                      </button>
                    ) : (
                      <span className="block truncate">{c.header}</span>
                    )}
                  </th>
                );
              })}
              {rowMenu && <th className={cn("h-9 border-b border-line bg-ink-1", !bare && "rounded-tr-lg")} aria-label="Actions" />}
            </tr>
          </thead>
          <tbody>
            {firstLoad ? (
              Array.from({ length: skeleton }, (_, i) => (
                <tr key={`sk-${i}`} aria-busy>
                  {selectable && <td className="h-10 border-b border-line pl-3.5" />}
                  {columns.map((c, j) => (
                    <td key={c.id} className="h-10 border-b border-line px-3">
                      <SkeletonBar width={`${70 - ((i * 13 + j * 17) % 40)}%`} />
                    </td>
                  ))}
                  {rowMenu && <td className="border-b border-line" />}
                </tr>
              ))
            ) : failed ? (
              <tr>
                <td colSpan={span} className="px-4 py-8">
                  <div className="flex flex-col items-center gap-2 text-center">
                    <div className="flex items-center gap-2 text-[13px] font-medium text-fg">
                      <TriangleExclamationPoint className="size-4 text-bad" />
                      Couldn't load {label.toLowerCase()}
                    </div>
                    <div className="max-w-md text-[12px] text-fg-3">{error}</div>
                    {onRetry && (
                      <Button size="xs" variant="secondary" icon={<RefreshCw className="size-3" />} onClick={onRetry}>
                        Retry
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            ) : !shown.length ? (
              <tr>
                <td colSpan={span} className="px-4 py-10">
                  <div className="flex flex-col items-center gap-1 text-center">
                    <div className="text-[13px] font-medium text-fg-2">{empty?.title ?? "Nothing here"}</div>
                    {empty?.body && <div className="max-w-md text-[12px] leading-relaxed text-fg-3">{empty.body}</div>}
                    {empty?.action && <div className="mt-3">{empty.action}</div>}
                  </div>
                </td>
              </tr>
            ) : (
              shown.map((r, i) => {
                const k = rowKey(r);
                const on = selected?.has(k);
                const open = activeKey === k;
                const tone = rowTone?.(r);
                const last = i === shown.length - 1 && !showFooter;
                const cell = cn("h-10 border-b border-line px-3 align-middle", last && "border-b-0");
                return (
                  <tr
                    key={k}
                    onClick={onRowClick ? () => onRowClick(r) : undefined}
                    onMouseEnter={() => cur !== i && setCursor(i)}
                    className={cn(
                      "group/row transition-colors",
                      onRowClick && "cursor-pointer",
                      open ? "bg-white/[0.06]" : on ? "bg-accent/[0.06]" : cur === i ? "bg-white/[0.03]" : "",
                      rowClassName?.(r),
                    )}
                  >
                    {selectable && (
                      <td className={cn(cell, "relative pl-3.5 pr-0")}>
                        {tone && <span className={cn("absolute inset-y-2 left-0 w-[2px] rounded-r", DOT[tone])} />}
                        <Check checked={!!on} disabled={canSelect ? !canSelect(r) : false} label="Select row" onChange={() => toggle(k)} />
                      </td>
                    )}
                    {columns.map((c, j) => (
                      <td key={c.id} className={cn(cell, "relative min-w-0 overflow-hidden text-fg-2", c.align === "right" && "text-right", c.className)}>
                        {!selectable && j === 0 && tone && <span className={cn("absolute inset-y-2 left-0 w-[2px] rounded-r", DOT[tone])} />}
                        {c.cell(r)}
                      </td>
                    ))}
                    {rowMenu && (
                      <td className={cn(cell, "px-1 text-right")} onClick={(e) => e.stopPropagation()}>
                        <RowMenu items={rowMenu(r)} />
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      {showFooter && !firstLoad && !failed && (
        <div className="flex h-10 items-center gap-3 border-t border-line px-3.5 text-[11.5px] text-fg-3">
          <span className="tabular">
            {sorted.length ? `${from.toLocaleString()}–${to.toLocaleString()} of ${sorted.length.toLocaleString()}` : "0 rows"}
            {total && total > rows.length ? ` loaded · ${total.toLocaleString()} in total` : ""}
          </span>
          {loading && <RefreshCw className="size-3 animate-spin" />}
          <div className="flex-1" />
          {footer}
          {pages > 1 && (
            <div className="flex items-center gap-1">
              <span className="mr-1 tabular">
                Page {at + 1} of {pages}
              </span>
              <button type="button" aria-label="Previous page" disabled={at === 0} onClick={() => setPage(at - 1)} className="grid size-6 place-items-center rounded border border-line text-fg-2 hover:bg-white/[0.05] disabled:opacity-30">
                <ChevronLeft className="size-3.5" />
              </button>
              <button type="button" aria-label="Next page" disabled={at >= pages - 1} onClick={() => setPage(at + 1)} className="grid size-6 place-items-center rounded border border-line text-fg-2 hover:bg-white/[0.05] disabled:opacity-30">
                <ChevronRight className="size-3.5" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** The ⋯ menu at the end of a row. */
export function RowMenu({ items, label = "Row actions" }: { items: MenuItem[]; label?: string }) {
  if (!items.length) return null;
  return (
    <Menu
      width={220}
      items={items}
      trigger={({ open, toggle }) => (
        <button
          type="button"
          aria-label={label}
          aria-expanded={open}
          onClick={toggle}
          className={cn("grid size-7 place-items-center rounded-md text-fg-3 transition-colors hover:bg-white/[0.07] hover:text-fg", open ? "bg-white/[0.07] text-fg" : "opacity-60 group-hover/row:opacity-100")}
        >
          <Ellipsis className="size-4" />
        </button>
      )}
    />
  );
}

/* ------------------------------------------------------------------ toolbar */

/** Row above a table: search, filter chips, then actions on the right. */
export function Toolbar({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("flex min-h-8 flex-wrap items-center gap-2", className)}>{children}</div>;
}

export function SearchField({ value, onChange, placeholder, width = 260, autoFocus }: { value: string; onChange: (v: string) => void; placeholder: string; width?: number; autoFocus?: boolean }) {
  return (
    <label className="flex h-8 items-center gap-2 rounded-md border border-line bg-ink-1 px-2.5 transition-colors focus-within:border-accent/60" style={{ width }}>
      <Search className="size-3.5 shrink-0 text-fg-3" />
      <input
        value={value}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        spellCheck={false}
        autoComplete="off"
        className="min-w-0 flex-1 bg-transparent text-[12.5px] text-fg outline-none placeholder:text-fg-4"
      />
      {value && (
        <button type="button" aria-label="Clear search" onClick={() => onChange("")} className="text-fg-3 hover:text-fg">
          <X className="size-3.5" />
        </button>
      )}
    </label>
  );
}

/** Filter chip with a count. */
export function FilterChip({ on, onClick, children, count, tone }: { on: boolean; onClick: () => void; children: ReactNode; count?: number | null; tone?: KitTone }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-[12px] font-medium transition-colors",
        on ? "border-line-2 bg-white/[0.07] text-fg" : "border-line text-fg-3 hover:border-line-2 hover:text-fg-2",
      )}
    >
      {tone && tone !== "neutral" && <span className={cn("size-1.5 rounded-full", DOT[tone])} />}
      {children}
      {count !== undefined && count !== null && <span className={cn("font-mono text-[11px] tabular", on ? "text-fg-2" : "text-fg-4")}>{count}</span>}
    </button>
  );
}

export const ToolbarDivider = () => <span className="mx-0.5 h-5 w-px bg-line" />;

/** Replaces the toolbar while rows are selected. */
export function BulkBar({ count, noun = "selected", onClear, children }: { count: number; noun?: string; onClear: () => void; children: ReactNode }) {
  return (
    <div className="flex h-8 items-center gap-2 rounded-md border border-accent/30 bg-accent/[0.06] pl-3 pr-1">
      <span className="text-[12.5px] font-semibold text-fg tabular">
        {count} {noun}
      </span>
      <span className="mx-1 h-4 w-px bg-line-2" />
      <div className="flex min-w-0 flex-1 items-center gap-1">{children}</div>
      <button type="button" onClick={onClear} className="h-6 rounded px-2 text-[12px] text-fg-3 hover:bg-white/[0.06] hover:text-fg">
        Clear
      </button>
    </div>
  );
}

/** Text + icon cell: avatar/glyph, a name and a second line. */
export function EntityCell({ lead, title, sub, className }: { lead?: ReactNode; title: ReactNode; sub?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex min-w-0 items-center gap-2.5", className)}>
      {lead}
      <div className="min-w-0 leading-tight">
        <div className="truncate text-[12.5px] font-medium text-fg">{title}</div>
        {sub && <div className="truncate text-[11px] text-fg-3">{sub}</div>}
      </div>
    </div>
  );
}
