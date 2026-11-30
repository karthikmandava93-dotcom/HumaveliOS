"use client";

import React from "react";
import { Bell, Menu, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/ui/theme-toggle";

interface NavMeta {
  group?: string;
  title?: string;
  primaryAction?: {
    label: string;
    onClick?: () => void;
  };
}

interface TopbarProps {
  currentNav?: NavMeta;
  onOpenMobileNav?: () => void;
  onOpenSearch?: () => void;
  onOpenCommand?: () => void;
  onOpenNotifications?: () => void;
  syncedText?: string;
  hasUnreadNotifications?: boolean;
}

export function Topbar({
  currentNav,
  onOpenMobileNav,
  onOpenSearch,
  onOpenCommand,
  onOpenNotifications,
  syncedText = "Synced Just now",
  hasUnreadNotifications = true,
}: TopbarProps) {
  return (
    <header className="sticky top-0 z-30 flex h-14 w-full items-center justify-between gap-3 border-b bg-background/95 px-4 backdrop-blur">
      <div className="flex min-w-0 items-center gap-3">
        {onOpenMobileNav && (
          <button
            type="button"
            onClick={onOpenMobileNav}
            aria-label="Open navigation"
            className="inline-flex h-9 w-9 items-center justify-center rounded-md border text-muted-foreground hover:bg-accent hover:text-foreground md:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>
        )}

        <nav aria-label="Breadcrumb" className="min-w-0">
          <ol className="flex items-center gap-1.5 text-sm">
            <li className="hidden truncate text-muted-foreground sm:inline">
              {currentNav?.group ?? "Workspace"}
            </li>
            {currentNav?.title && (
              <>
                <li className="hidden text-muted-foreground sm:inline">/</li>
                <li className="truncate font-semibold text-foreground">
                  {currentNav.title}
                </li>
              </>
            )}
          </ol>
        </nav>
      </div>

      <div className="hidden max-w-md flex-1 md:block">
        <button
          type="button"
          onClick={onOpenCommand ?? onOpenSearch}
          className="flex h-9 w-full items-center justify-between rounded-md border bg-muted/40 px-3 text-left text-sm text-muted-foreground hover:bg-muted/70"
        >
          <span className="flex items-center gap-2 truncate">
            <Search className="h-4 w-4 shrink-0" />
            <span className="truncate">Search people, candidates, goals...</span>
          </span>
          <kbd className="ml-2 rounded border bg-background px-1.5 py-0.5 text-[11px] font-medium">
            ⌘K
          </kbd>
        </button>
      </div>

      <div className="ml-auto flex items-center gap-2">
        <span className="hidden items-center gap-1.5 text-xs text-muted-foreground lg:inline-flex">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          {syncedText}
        </span>

        {currentNav?.primaryAction && (
          <Button
            type="button"
            size="sm"
            onClick={currentNav.primaryAction.onClick}
          >
            <span className="hidden sm:inline">{currentNav.primaryAction.label}</span>
          </Button>
        )}

        <ThemeToggle />

        <button
          type="button"
          onClick={onOpenNotifications}
          aria-label="Notifications"
          className="relative inline-flex h-9 w-9 items-center justify-center rounded-md border text-foreground hover:bg-accent"
        >
          <Bell className="h-4 w-4" />
          {hasUnreadNotifications && (
            <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-violet-500" />
          )}
        </button>
      </div>
    </header>
  );
}