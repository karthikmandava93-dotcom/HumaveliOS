"use client";

import * as React from "react";
import {
  AlertCircle,
  Download,
  Eye,
  History,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import { useAuditLogs } from "@/hooks/use-workspace-data";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import type { AuditLogEntry } from "@/types/domain";
import { formatRelativeTime } from "@/lib/utils";

function sanitizeCsvCell(value: unknown): string {
  const raw = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export default function ActivityLogsPage() {
  const { data: logs = [], isLoading, isError, error } = useAuditLogs();

  const [search, setSearch] = React.useState("");
  const [moduleFilter, setModuleFilter] = React.useState("all");
  const [resultFilter, setResultFilter] = React.useState("all");
  const [selectedLog, setSelectedLog] = React.useState<AuditLogEntry | null>(null);

  const modules = React.useMemo(() => {
    const set = new Set(logs.map((l) => l.module));
    return Array.from(set);
  }, [logs]);

  const filteredLogs = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((entry) => {
      if (moduleFilter !== "all" && entry.module !== moduleFilter) return false;
      if (resultFilter !== "all" && (entry.result ?? "allowed") !== resultFilter) return false;
      if (!q) return true;
      return (
        entry.summary.toLowerCase().includes(q) ||
        entry.target.toLowerCase().includes(q) ||
        entry.actorEmail.toLowerCase().includes(q) ||
        entry.action.toLowerCase().includes(q) ||
        (entry.ipAddress ?? "").toLowerCase().includes(q)
      );
    });
  }, [logs, search, moduleFilter, resultFilter]);

  const handleExportCsv = () => {
    const headers = [
      "Timestamp",
      "Actor",
      "Actor Role",
      "Result",
      "Module",
      "Action",
      "Target",
      "IP Address",
      "Summary",
    ];
    const rows = filteredLogs.map((l) => [
      l.timestamp,
      l.actorEmail,
      l.actorRole ?? "",
      l.result ?? "allowed",
      l.module,
      l.action,
      l.target,
      l.ipAddress ?? "",
      l.summary,
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map(sanitizeCsvCell).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `humavelios-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${filteredLogs.length} audit entry(s) to CSV`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            Activity Audit Logs
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Append-only, server-recorded audit trail of authentication events, authorization denials, role changes, and HR mutations.
          </p>
        </div>

        <Button size="sm" variant="secondary" onClick={handleExportCsv}>
          <Download className="h-3.5 w-3.5" />
          Export CSV
        </Button>
      </div>

      {isError && (
        <div className="flex items-center gap-2 rounded-md border border-danger/40 bg-danger/5 px-4 py-3 text-sm text-danger">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error instanceof Error ? error.message : "Failed to load audit trail."}</span>
        </div>
      )}

      <Card>
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2">
              <History className="h-4 w-4 text-primary" />
              <span>Audit Trail</span>
              <Badge variant="neutral" className="ml-1">
                {filteredLogs.length} shown
              </Badge>
            </CardTitle>
            <CardDescription className="mt-1">
              Read-only server records with actor attribution, IP address, and redacted before/after snapshots
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[210px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search actor, target, action, IP, or summary..."
                className="w-full rounded-md border border-border bg-surface pl-9 pr-3 py-2 text-sm text-foreground"
              />
            </div>

            <select
              value={moduleFilter}
              onChange={(e) => setModuleFilter(e.target.value)}
              aria-label="Filter by module"
              className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground"
            >
              <option value="all">All modules</option>
              {modules.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>

            <select
              value={resultFilter}
              onChange={(e) => setResultFilter(e.target.value)}
              aria-label="Filter by result"
              className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground"
            >
              <option value="all">All outcomes</option>
              <option value="allowed">Allowed</option>
              <option value="denied">Denied</option>
            </select>
          </div>

          {isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-14 w-full" />
              ))}
            </div>
          ) : filteredLogs.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              No audit log entries match your filter.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-md border border-border">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-surface-subtle text-xs font-medium text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2.5">Event</th>
                    <th className="px-3 py-2.5">Result</th>
                    <th className="px-3 py-2.5">Module</th>
                    <th className="px-3 py-2.5">Actor / IP</th>
                    <th className="px-3 py-2.5">When</th>
                    <th className="px-3 py-2.5 text-right">Snapshot</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredLogs.map((entry) => {
                    const isDenied = entry.result === "denied";
                    return (
                      <tr key={entry.id} className="hover:bg-surface-subtle/60">
                        <td className="px-3 py-2.5">
                          <div className="font-medium text-foreground">
                            {entry.summary}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            Target: {entry.target} ·{" "}
                            <span className="font-mono text-[11px]">{entry.action}</span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <Badge variant={isDenied ? "danger" : "success"}>
                            {isDenied ? "Denied" : "Allowed"}
                          </Badge>
                        </td>
                        <td className="px-3 py-2.5">
                          <Badge variant="neutral">{entry.module}</Badge>
                        </td>
                        <td className="px-3 py-2.5 text-xs text-muted-foreground">
                          <div className="text-foreground">{entry.actorEmail}</div>
                          <div>
                            {entry.actorRole ? `${entry.actorRole.toUpperCase()} · ` : ""}
                            {entry.ipAddress || "—"}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                          {formatRelativeTime(entry.timestamp)}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setSelectedLog(entry)}
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Diff
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={Boolean(selectedLog)}
        onOpenChange={(open) => {
          if (!open) setSelectedLog(null);
        }}
        title={selectedLog?.action ?? "Audit Snapshot"}
        description={selectedLog?.summary}
        maxWidthClassName="max-w-lg"
      >
        {selectedLog && (
          <div className="space-y-3 text-xs">
            <div className="text-muted-foreground">
              Actor: <strong className="text-foreground">{selectedLog.actorEmail}</strong> · IP:{" "}
              <code className="text-foreground">{selectedLog.ipAddress || "—"}</code> · Outcome:{" "}
              <strong className="text-foreground">{selectedLog.result || "allowed"}</strong>
            </div>
            <div>
              <div className="font-medium text-foreground mb-1">Before</div>
              <pre className="rounded-md border border-border bg-surface-subtle p-3 overflow-x-auto text-[11px]">
                {JSON.stringify(selectedLog.before ?? null, null, 2)}
              </pre>
            </div>
            <div>
              <div className="font-medium text-foreground mb-1">After</div>
              <pre className="rounded-md border border-border bg-surface-subtle p-3 overflow-x-auto text-[11px]">
                {JSON.stringify(selectedLog.after ?? null, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
