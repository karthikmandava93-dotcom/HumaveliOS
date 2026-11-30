"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Search, ArrowRight, User, Briefcase, Target, FileText } from "lucide-react";
import { NAV_ITEMS } from "@/config/navigation";
import { useAuth } from "@/components/providers/app-providers";
import { cn } from "@/lib/utils";

interface SearchEntry {
  id: string;
  label: string;
  sublabel: string;
  href: string;
  group: "Pages" | "Employees" | "Candidates" | "Goals";
}

const QUICK_ENTITY_ENTRIES: SearchEntry[] = [
  {
    id: "emp-demo-1",
    label: "Aarav Deshmukh",
    sublabel: "Senior Backend Engineer · Engineering · Bengaluru",
    href: "/app/employees",
    group: "Employees",
  },
  {
    id: "cand-demo-1",
    label: "Meera Nair",
    sublabel: "Product Designer · Interview Stage",
    href: "/app/recruitment",
    group: "Candidates",
  },
  {
    id: "goal-demo-1",
    label: "Q4 API Latency Reduction",
    sublabel: "Engineering · In Progress (72%)",
    href: "/app/performance",
    group: "Goals",
  },
];

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
  const router = useRouter();
  const { user } = useAuth();
  const [query, setQuery] = React.useState("");
  const [selectedIndex, setSelectedIndex] = React.useState(0);
  const inputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        onOpenChange(!open);
      } else if (event.key === "Escape" && open) {
        onOpenChange(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  React.useEffect(() => {
    if (open) {
      setQuery("");
      setSelectedIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  const allEntries = React.useMemo<SearchEntry[]>(() => {
    const pageEntries: SearchEntry[] = NAV_ITEMS.filter((item) =>
      item.roles.includes(user.role)
    ).map((item) => ({
      id: `page-${item.id}`,
      label: item.label,
      sublabel: item.description,
      href: item.href,
      group: "Pages",
    }));
    return [...pageEntries, ...QUICK_ENTITY_ENTRIES];
  }, [user.role]);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allEntries.slice(0, 8);
    return allEntries.filter(
      (entry) =>
        entry.label.toLowerCase().includes(q) ||
        entry.sublabel.toLowerCase().includes(q) ||
        entry.group.toLowerCase().includes(q)
    );
  }, [allEntries, query]);

  const handleSelect = (entry: SearchEntry) => {
    onOpenChange(false);
    router.push(entry.href);
  };

  const onInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % Math.max(1, filtered.length));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setSelectedIndex(
        (prev) => (prev - 1 + Math.max(1, filtered.length)) % Math.max(1, filtered.length)
      );
    } else if (event.key === "Enter" && filtered[selectedIndex]) {
      event.preventDefault();
      handleSelect(filtered[selectedIndex]);
    }
  };

  if (!open) return null;

  const iconForGroup = (group: SearchEntry["group"]) => {
    switch (group) {
      case "Employees":
        return <User className="h-4 w-4 text-muted-foreground" />;
      case "Candidates":
        return <Briefcase className="h-4 w-4 text-muted-foreground" />;
      case "Goals":
        return <Target className="h-4 w-4 text-muted-foreground" />;
      default:
        return <FileText className="h-4 w-4 text-muted-foreground" />;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-foreground/30 px-4 pt-[12vh] backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Global command search"
      onClick={() => onOpenChange(false)}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-xl border border-border bg-surface shadow-md"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-border px-4 py-3">
          <Search className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={onInputKeyDown}
            placeholder="Search pages, employees, candidates, or goals..."
            aria-label="Search workspace"
            className="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
          <kbd className="rounded border border-border bg-surface-subtle px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
            ESC
          </kbd>
        </div>

        <ul className="max-h-80 overflow-y-auto p-2" role="listbox">
          {filtered.length === 0 ? (
            <li className="px-3 py-8 text-center text-xs text-muted-foreground">
              No matching pages or records for &ldquo;{query}&rdquo;.
            </li>
          ) : (
            filtered.map((entry, idx) => (
              <li key={entry.id} role="option" aria-selected={idx === selectedIndex}>
                <button
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => handleSelect(entry)}
                  className={cn(
                    "flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left transition-colors",
                    idx === selectedIndex
                      ? "bg-primary-soft text-primary"
                      : "text-foreground hover:bg-surface-subtle"
                  )}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    {iconForGroup(entry.group)}
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium">{entry.label}</div>
                      <div className="truncate text-xs text-muted-foreground">
                        {entry.group} · {entry.sublabel}
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 opacity-60" />
                </button>
              </li>
            ))
          )}
        </ul>
      </div>
    </div>
  );
}
