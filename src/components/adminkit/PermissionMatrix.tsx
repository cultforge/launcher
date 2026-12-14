/**
 * Roles × permissions, grouped by category. Roles run left to right by rank
 * (highest first) with their member counts; each cell shows whether the role
 * grants the permission itself, gets it from a base role (inherited), holds
 * everything (owner role), or doesn't have it. Locked roles say why.
 */
import { Fragment, type ReactNode } from "react";
import { Check as CheckIcon, Lock } from "lucide-react";
import { Tooltip } from "@/components/ui/Tooltip";
import { cn } from "@/lib/cn";

export interface MatrixRole {
  id: string;
  name: string;
  color: string;
  rank: number;
  /** Members holding the role, when known. */
  members?: number | null;
  /** Holds every permission (owner role); cells can't change. */
  all?: boolean;
  /** Why the viewer can't change this role (null/undefined = editable). */
  locked?: string | null;
}

export interface MatrixPerm {
  id: string;
  group: string;
  description: string;
  /** Plain name shown above the id, when the catalog has one. */
  label?: string;
}

export function PermissionMatrix({
  roles,
  perms,
  grants,
  inherited,
  inheritedFrom = "@everyone",
  changed,
  onToggle,
  onRoleClick,
  roleAside,
  groupLabels,
  cantGrant,
}: {
  roles: MatrixRole[];
  perms: MatrixPerm[];
  /** Permission ids each role grants itself (draft state). */
  grants: Record<string, string[]>;
  /** Permissions every member has anyway (from the base role). */
  inherited?: string[];
  inheritedFrom?: string;
  /** "roleId:permId" cells that differ from the saved state. */
  changed?: Set<string>;
  onToggle: (roleId: string, permId: string, on: boolean) => void;
  onRoleClick?: (roleId: string) => void;
  roleAside?: (role: MatrixRole) => ReactNode;
  /** Group id -> section title (falls back to the id). */
  groupLabels?: Record<string, string>;
  /** Why the viewer can't switch this permission on for anyone (null = they can). Removing stays allowed. */
  cantGrant?: (permId: string) => string | null;
}) {
  const groups = [...new Set(perms.map((p) => p.group))];
  const base = new Set(inherited ?? []);
  return (
    <div className="overflow-x-auto rounded-lg border border-line">
      <table className="w-full border-separate border-spacing-0 text-left text-[12.5px]">
        <thead>
          <tr>
            <th className="sticky left-0 z-[2] min-w-[300px] rounded-tl-lg border-b border-line bg-ink-1 px-3.5 py-2.5 align-bottom text-[11.5px] font-medium text-fg-3">Permission</th>
            {roles.map((r, i) => (
              <th key={r.id} className={cn("min-w-[112px] border-b border-l border-line bg-ink-1 px-2 py-2 align-bottom", i === roles.length - 1 && "rounded-tr-lg")}>
                <button
                  type="button"
                  disabled={!onRoleClick}
                  onClick={() => onRoleClick?.(r.id)}
                  className="flex w-full flex-col items-center gap-0.5 rounded-md px-1 py-1 text-center enabled:hover:bg-white/[0.04]"
                >
                  <span className="flex max-w-full items-center gap-1.5">
                    <span className="size-2 shrink-0 rounded-full" style={{ background: r.color }} />
                    <span className="truncate text-[12.5px] font-semibold text-fg">{r.name}</span>
                    {r.locked && <Lock className="size-3 shrink-0 text-fg-4" />}
                  </span>
                  <span className="text-[11px] font-normal text-fg-3 tabular">
                    rank {r.rank} · {r.members === null || r.members === undefined ? "— members" : `${r.members} ${r.members === 1 ? "member" : "members"}`}
                  </span>
                  {roleAside?.(r)}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => (
            <Fragment key={g}>
              <tr>
                <td colSpan={roles.length + 1} className="sticky left-0 border-b border-line bg-ink-2/60 px-3.5 py-1.5 text-[11.5px] font-semibold capitalize text-fg-2">
                  {groupLabels?.[g] || g}
                </td>
              </tr>
              {perms
                .filter((p) => p.group === g)
                .map((p) => (
                  <tr key={p.id} className="group/perm hover:bg-white/[0.02]">
                    <td className="sticky left-0 z-[1] border-b border-line bg-void px-3.5 py-2 group-hover/perm:bg-ink-1">
                      {p.label ? (
                        <div className="flex items-baseline gap-2">
                          <span className="text-[12.5px] font-medium text-fg">{p.label}</span>
                          <span className="font-mono text-[10.5px] text-fg-4">{p.id}</span>
                        </div>
                      ) : (
                        <div className="font-mono text-[11.5px] text-fg">{p.id}</div>
                      )}
                      <div className="text-[11.5px] leading-snug text-fg-3">{p.description}</div>
                    </td>
                    {roles.map((r) => {
                      const own = r.all || (grants[r.id] ?? []).includes(p.id);
                      const viaBase = !own && base.has(p.id) && r.name !== inheritedFrom;
                      const dirty = changed?.has(`${r.id}:${p.id}`);
                      return (
                        <td key={r.id} className="border-b border-l border-line px-2 py-2 text-center">
                          <Cell
                            state={r.all ? "all" : own ? "on" : viaBase ? "inherited" : "off"}
                            locked={r.all ? `${r.name} has every permission` : r.locked ?? (own ? null : cantGrant?.(p.id) ?? null)}
                            dirty={dirty}
                            inheritedFrom={inheritedFrom}
                            label={`${p.label ?? p.id} for ${r.name}`}
                            onToggle={() => onToggle(r.id, p.id, !own)}
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Cell({ state, locked, dirty, inheritedFrom, label, onToggle }: { state: "on" | "off" | "inherited" | "all"; locked: string | null; dirty?: boolean; inheritedFrom: string; label: string; onToggle: () => void }) {
  const tip = state === "all" ? locked : state === "inherited" ? `Inherited from ${inheritedFrom}${locked ? ` · ${locked}` : ""}` : locked ?? (state === "on" ? "Granted · click to remove" : "Not granted · click to grant");
  return (
    <Tooltip label={tip ?? ""}>
      <button
        type="button"
        role="checkbox"
        aria-checked={state === "on" || state === "all"}
        aria-label={label}
        disabled={!!locked}
        onClick={onToggle}
        className={cn(
          "relative inline-grid size-[18px] place-items-center rounded-[4px] border transition-colors",
          state === "on" && "border-accent bg-accent text-accent-ink",
          state === "all" && "border-line-2 bg-white/[0.06] text-fg-3",
          state === "inherited" && "border-dashed border-fg-4 text-fg-3",
          state === "off" && "border-line-2 bg-transparent",
          !locked && state !== "on" && "hover:border-fg-3",
          locked && state !== "all" && "cursor-not-allowed opacity-45",
        )}
      >
        {state === "on" && <CheckIcon className="size-3" strokeWidth={3} />}
        {state === "all" && <Lock className="size-2.5" />}
        {state === "inherited" && <CheckIcon className="size-3" strokeWidth={2} />}
        {dirty && <span className="absolute -right-1 -top-1 size-1.5 rounded-full bg-warn ring-2 ring-void" />}
      </button>
    </Tooltip>
  );
}

/** Legend for the matrix cell states. */
export function MatrixLegend({ inheritedFrom = "@everyone" }: { inheritedFrom?: string }) {
  const item = (box: ReactNode, text: string) => (
    <span className="flex items-center gap-1.5">
      {box}
      {text}
    </span>
  );
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-fg-3">
      {item(
        <span className="grid size-3.5 place-items-center rounded-[3px] bg-accent text-accent-ink">
          <CheckIcon className="size-2.5" strokeWidth={3} />
        </span>,
        "Granted",
      )}
      {item(
        <span className="grid size-3.5 place-items-center rounded-[3px] border border-dashed border-fg-4 text-fg-3">
          <CheckIcon className="size-2.5" />
        </span>,
        `Inherited from ${inheritedFrom}`,
      )}
      {item(
        <span className="grid size-3.5 place-items-center rounded-[3px] border border-line-2 bg-white/[0.06] text-fg-3">
          <Lock className="size-2" />
        </span>,
        "Every permission",
      )}
      {item(<span className="size-3.5 rounded-[3px] border border-line-2" />, "Not granted")}
      {item(<span className="size-3.5 rounded-[3px] border border-line-2 opacity-45" />, "Locked (ranked at or above you)")}
      {item(<span className="size-1.5 rounded-full bg-warn" />, "Unsaved")}
    </div>
  );
}
