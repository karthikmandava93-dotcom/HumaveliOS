"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { Employee } from "@/types/domain";

interface OrgNode extends Employee {
  reports: OrgNode[];
}

function buildOrgTree(employees: Employee[]): OrgNode[] {
  const active = employees.filter((e) => e.status !== "Exited");
  const map = new Map<string, OrgNode>();
  active.forEach((emp) => map.set(emp.id, { ...emp, reports: [] }));

  const roots: OrgNode[] = [];
  map.forEach((node) => {
    if (node.managerId && map.has(node.managerId)) {
      map.get(node.managerId)!.reports.push(node);
    } else {
      roots.push(node);
    }
  });
  return roots;
}

function OrgTreeBranch({ node, depth = 0 }: { node: OrgNode; depth?: number }) {
  const [expanded, setExpanded] = React.useState(depth < 2);
  const hasReports = node.reports.length > 0;

  return (
    <div className={depth > 0 ? "ml-6 border-l border-border pl-4 mt-2" : "mt-3"}>
      <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface p-3 shadow-xs hover:border-border-strong transition-colors">
        <div className="flex min-w-0 items-center gap-2.5">
          {hasReports ? (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              aria-label={expanded ? "Collapse reports" : "Expand reports"}
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-border bg-surface-subtle text-muted-foreground hover:text-foreground"
            >
              {expanded ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
            </button>
          ) : (
            <span className="w-6 shrink-0" />
          )}

          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary-soft text-xs font-semibold text-primary">
            {node.fullName
              .split(" ")
              .slice(0, 2)
              .map((p) => p[0])
              .join("")}
          </div>

          <div className="min-w-0">
            <Link
              href={`/app/employees/${node.id}`}
              className="block truncate text-sm font-semibold text-foreground hover:text-primary hover:underline"
            >
              {node.fullName}
            </Link>
            <div className="truncate text-xs text-muted-foreground">
              {node.designation} · {node.department} · {node.location}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {hasReports && (
            <Badge variant="neutral">
              <Users className="h-3 w-3" />
              {node.reports.length}
            </Badge>
          )}
          <Badge variant={node.status === "Active" ? "success" : "warning"}>
            {node.status}
          </Badge>
        </div>
      </div>

      {hasReports && expanded && (
        <div>
          {node.reports.map((child) => (
            <OrgTreeBranch key={child.id} node={child} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  );
}

export function OrgChart({ employees }: { employees: Employee[] }) {
  const roots = React.useMemo(() => buildOrgTree(employees), [employees]);

  if (roots.length === 0) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        No active employees to display in the org chart.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {roots.map((root) => (
        <OrgTreeBranch key={root.id} node={root} />
      ))}
    </div>
  );
}
