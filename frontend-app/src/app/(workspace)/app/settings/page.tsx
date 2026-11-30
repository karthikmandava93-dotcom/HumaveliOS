"use client";

import * as React from "react";
import {
  RotateCcw,
  Save,
  Settings as SettingsIcon,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/app-providers";
import { resetStore } from "@/lib/store";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

const ORG_PREFS_KEY = "humavelios_org_prefs_v1";

interface OrgPrefs {
  orgName: string;
  domain: string;
  defaultCycle: string;
  defaultLocation: string;
}

export default function SettingsPage() {
  const { user, markSynced } = useAuth();
  const [prefs, setPrefs] = React.useState<OrgPrefs>({
    orgName: "HumaveliOS",
    domain: "humavelios.cv",
    defaultCycle: "2026 Q4",
    defaultLocation: "Bengaluru",
  });
  const [resetOpen, setResetOpen] = React.useState(false);

  React.useEffect(() => {
    try {
      const raw = localStorage.getItem(ORG_PREFS_KEY);
      if (raw) setPrefs(JSON.parse(raw) as OrgPrefs);
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    localStorage.setItem(ORG_PREFS_KEY, JSON.stringify(prefs));
    markSynced();
    toast.success("Workspace settings saved");
  };

  const handleResetDemo = () => {
    resetStore();
    localStorage.removeItem("humavelios_friction_overrides_v1");
    markSynced();
    setResetOpen(false);
    toast.success("Demo workspace reset to initial seed data");
    window.location.reload();
  };

  const inputCls =
    "mt-1 w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Workspace Settings
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Organization identity, review cycle defaults, and demo store controls.
        </p>
      </div>

      <form onSubmit={handleSave}>
        <Card>
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2">
                <SettingsIcon className="h-4 w-4 text-primary" />
                Organization Preferences
              </CardTitle>
              <CardDescription>
                Signed in as {user.email} ({user.role})
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-foreground">
                  Organization name
                </label>
                <input
                  value={prefs.orgName}
                  onChange={(e) =>
                    setPrefs((p) => ({ ...p, orgName: e.target.value }))
                  }
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-foreground">
                  Primary domain
                </label>
                <input
                  value={prefs.domain}
                  onChange={(e) =>
                    setPrefs((p) => ({ ...p, domain: e.target.value }))
                  }
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-foreground">
                  Active performance cycle
                </label>
                <select
                  value={prefs.defaultCycle}
                  onChange={(e) =>
                    setPrefs((p) => ({ ...p, defaultCycle: e.target.value }))
                  }
                  className={inputCls}
                >
                  <option value="2026 Q4">2026 Q4</option>
                  <option value="2026 Q3">2026 Q3</option>
                  <option value="2027 Q1">2027 Q1</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-foreground">
                  Default hub location
                </label>
                <select
                  value={prefs.defaultLocation}
                  onChange={(e) =>
                    setPrefs((p) => ({ ...p, defaultLocation: e.target.value }))
                  }
                  className={inputCls}
                >
                  <option value="Bengaluru">Bengaluru</option>
                  <option value="Mumbai">Mumbai</option>
                  <option value="Hyderabad">Hyderabad</option>
                  <option value="Pune">Pune</option>
                  <option value="Remote">Remote</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-end border-t border-border pt-4">
              <Button type="submit" size="sm">
                <Save className="h-3.5 w-3.5" />
                Save preferences
              </Button>
            </div>
          </CardContent>
        </Card>
      </form>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Demo Data Store</CardTitle>
            <CardDescription>
              Restore all employees, candidates, goals, users, and audit logs to
              their initial seeded state.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="flex items-center justify-between">
          <p className="text-xs text-muted-foreground">
            Useful after testing edits, bulk imports, or lifecycle exits.
          </p>
          <Button
            type="button"
            variant="danger"
            size="sm"
            onClick={() => setResetOpen(true)}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset workspace data
          </Button>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={resetOpen}
        onOpenChange={setResetOpen}
        title="Reset workspace to seed data?"
        description="This will overwrite any local edits, added employees/candidates/goals, and audit entries with the default seed dataset."
        confirmLabel="Reset data"
        variant="danger"
        onConfirm={handleResetDemo}
      />
    </div>
  );
}
