"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, Menu, Plus, Search } from "lucide-react";
import { getNavItemForPath } from "@/config/navigation";
import { useAuth } from "@/components/providers/app-providers";
import { Button } from "@/components/ui/button";
import { formatRelativeTime } from "@/lib/utils";
import type { NotificationItem } from "@/types/domain";
import { ThemeToggle } from "@/components/ui/theme-toggle";

const INITIAL_NOTIFICATIONS: NotificationItem[] = [
  {
    id: "notif-1",
    title: "Goal follow-up overdue",
    description: "1 performance goal is past its target date in Engineering.",
    href: "/app/friction-radar",
    createdAt: new Date(Date.now() - 1000 * 60 * 18).toISOString(),
    read: false,
    tone: "warning",
  },
  {
    id: "notif-2",
    title: "Candidate moved to Interview",
    description: "Meera Nair advanced to Panel Interview for Product Designer.",
    href: "/app/recruitment",
    createdAt: new Date(Date.now() - 1000 * 60 * 95).toISOString(),
    read: true,
    tone: "info",
  },
];

interface TopbarProps {
  onOpenMobileNav: () => void;
  onOpenCommand: () => void;
}

export function Topbar({ onOpenMobileNav, onOpenCommand }: TopbarProps) {
  const pathname = usePathname();
  const { lastSyncedAt } = useAuth();
  const currentNav = getNavItemForPath(pathname);

  const [notifOpen, setNotifOpen] = React.useState(false);
  const [notifications, setNotifications] =
    React.useState<NotificationItem[]>(INITIAL_NOTIFICATIONS);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const triggerPrimaryAction = () => {
    if (!currentNav.primaryAction) return;
    window.dispatchEvent(new CustomEvent(currentNav.primaryAction.eventName));
  };

  const markAllRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-border bg-surface/95 px-4 backdrop-blur-sm lg:px-6">
      <div className="flex min-w-0 items-center gap-3">
        

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-80 rounded-lg border border-border bg-surface-elevated p-2 shadow-md z-50">
              <div className="flex items-center justify-between px-2 py-1.5 border-b border-border">
                <span className="text-xs font-semibold text-foreground">
                  Notifications
                </span>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={markAllRead}
                    className="text-xs font-medium text-primary hover:underline"
                  >
                    Mark all read
                  </button>
                )}
              </div>
              <ul className="mt-1 space-y-1 max-h-64 overflow-y-auto">
                {notifications.map((item) => (
                  <li key={item.id}>
                    <Link
                      href={item.href}
                      onClick={() => setNotifOpen(false)}
                      className="block rounded-md p-2 transition-colors hover:bg-surface-subtle"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-foreground">
                          {item.title}
                        </span>
                        <span className="text-[11px] text-muted-foreground">
                          {formatRelativeTime(item.createdAt)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {item.description}
                      </p>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {currentNav.primaryAction && (
          <Button size="sm" onClick={triggerPrimaryAction}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">{currentNav.primaryAction.label}</span>
          </Button>
        )}
      </div>
        </div>
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open navigation menu"
          className="flex h-8 w-8 items-center justify-center rounded-md border border-border bg-surface text-muted-foreground hover:bg-surface-subtle hover:text-foreground lg:hidden"
        >
          <Menu className="h-4 w-4" />
        </button>
        </div>
        <nav aria-label="Breadcrumb" className="min-w-0">
          <ol className="flex items-center gap-1.5 text-sm">
            <li className="hidden sm:inline text-muted-foreground">
              {currentNav.group}
            </li>
            <li className="hidden sm:inline text-muted-foreground/60" aria-hidden="true">
              /
            </li>
            <li className="truncate font-semibold text-foreground" aria-current="page">
              {currentNav.label}
            </li>
          </ol>
        </nav>
      </div>

      <button
        type="button"
        onClick={onOpenCommand}
        aria-label="Search workspace (Ctrl+K)"
        className="hidden md:flex w-full max-w-xs items-center justify-between gap-2 rounded-md border border-border bg-surface-subtle px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <span className="flex items-center gap-2 truncate">
          <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Search people, candidates, goals...
        </span>
        <kbd className="rounded border border-border bg-surface px-1.5 py-0.5 text-[10px] font-medium">
          ⌘K
        </kbd>
      </button>

      <div className="flex items-center gap-2">
        <span
          className="hidden xl:inline-flex items-center gap-1.5 text-xs text-muted-foreground mr-1"
          title={`Last synced at ${lastSyncedAt.toLocaleTimeString()}`}
        >
          <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
          Synced {formatRelativeTime(lastSyncedAt)}
        </span>

        <button
          type="button"
          onClick={onOpenCommand}
          aria-label="Open search"
          className="flex h-9 w-9 items-center justify-center rounded-md border border-border bg-surface text-muted-foreground hover:bg-surface-subtle hover:text-foreground md:hidden"
        >
          <Search className="h-4 w-4" />
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => setNotifOpen((prev) => !prev)}
            aria-label={`Notifications (${unreadCount} unread)`}
            aria-expanded={notifOpen}
            className="relative flex h-9 w-9 items-center justify-center rounded-md border border-border bg-surface text-muted-foreground transition-colors hover:bg-surface-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 && (
              <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-primary" />
            )}
          </button>
      <div className="ml-auto flex items-center gap-2">
        <ThemeToggle />
        <button
                    type="button"
                    onClick={markAllRead}
                    className="text-xs font-medium text-primary hover:underline"
                  >
                    Mark all read
                  </button>
                )}
              </div>
              <ul className="mt-1 space-y-1 max-h-64 overflow-y-auto">
                {notifications.map((item) => (
                  <li key={item.id}>
                    <Link
                      href={item.href}
                      onClick={() => setNotifOpen(false)}
                      className="block rounded-md p-2 transition-colors hover:bg-surface-subtle"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-foreground">
                          {item.title}
                        </span>
                        <span className="text-[11px] text-muted-foreground">
                          {formatRelativeTime(item.createdAt)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {item.description}
                      </p>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {currentNav.primaryAction && (
          <Button size="sm" onClick={triggerPrimaryAction}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">{currentNav.primaryAction.label}</span>
          </Button>
        )}
      </div>
        <ThemeToggle />
        </div>
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open navigation menu"
          className="flex h-8 w-8 items-center justify-center rounded-md border border-border bg-surface text-muted-foreground hover:bg-surface-subtle hover:text-foreground lg:hidden"
        >
          <Menu className="h-4 w-4" />
        </button>
        </div>
        <nav aria-label="Breadcrumb" className="min-w-0">
          <ol className="flex items-center gap-1.5 text-sm">
            <li className="hidden sm:inline text-muted-foreground">
              {currentNav.group}
            </li>
            <li className="hidden sm:inline text-muted-foreground/60" aria-hidden="true">
              /
            </li>
            <li className="truncate font-semibold text-foreground" aria-current="page">
              {currentNav.label}
            </li>
          </ol>
        </nav>
      </div>

      <button
        type="button"
        onClick={onOpenCommand}
        aria-label="Search workspace (Ctrl+K)"
        className="hidden md:flex w-full max-w-xs items-center justify-between gap-2 rounded-md border border-border bg-surface-subtle px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <span className="flex items-center gap-2 truncate">
          <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Search people, candidates, goals...
        </span>
        <kbd className="rounded border border-border bg-surface px-1.5 py-0.5 text-[10px] font-medium">
          ⌘K
        </kbd>
      </button>

      <div className="flex items-center gap-2">
        <span
          className="hidden xl:inline-flex items-center gap-1.5 text-xs text-muted-foreground mr-1"
          title={`Last synced at ${lastSyncedAt.toLocaleTimeString()}`}
        >
          <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
          Synced {formatRelativeTime(lastSyncedAt)}
        </span>

        <button
          type="button"
          onClick={onOpenCommand}
          aria-label="Open search"
          className="flex h-9 w-9 items-center justify-center rounded-md border border-border bg-surface text-muted-foreground hover:bg-surface-subtle hover:text-foreground md:hidden"
        >
          <Search className="h-4 w-4" />
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => setNotifOpen((prev) => !prev)}
            aria-label={`Notifications (${unreadCount} unread)`}
            aria-expanded={notifOpen}
            className="relative flex h-9 w-9 items-center justify-center rounded-md border border-border bg-surface text-muted-foreground transition-colors hover:bg-surface-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 && (
              <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-primary" />
            )}
          </button>
      </div>


    </header>
  );
}
