import { Layers } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

interface ModulePlaceholderProps {
  title: string;
  description: string;
  phase: string;
}

export function ModulePlaceholder({
  title,
  description,
  phase,
}: ModulePlaceholderProps) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            {title}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        </div>
        <Badge variant="primary">{phase}</Badge>
      </div>

      <Card>
        <CardContent className="flex flex-col items-center justify-center py-16 text-center">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-lg border border-border bg-surface-subtle text-primary">
            <Layers className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="text-sm font-semibold text-foreground">
            Shell &amp; routing ready
          </h2>
          <p className="mt-1 max-w-md text-xs text-muted-foreground">
            This module is wired into the role-aware App Shell, theme tokens, and
            command palette. Full views and interactive workflows will be populated in{" "}
            {phase}.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
