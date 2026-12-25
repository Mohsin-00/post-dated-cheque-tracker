import type { ReactNode } from "react";
import { SettingsNav } from "@/components/settings-forms";

export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="page">
      <header className="page-head"><h1>Settings</h1></header>
      <SettingsNav />
      <div className="settings">{children}</div>
    </div>
  );
}
