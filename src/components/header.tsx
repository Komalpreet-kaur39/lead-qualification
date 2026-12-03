import { Plus } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

interface HeaderProps {
  title?: string;
  subtitle?: string;
  action?: ReactNode;
}

export default function Header({
  title = "Dashboard",
  subtitle = "Monitor and manage your lead qualification campaigns.",
  action,
}: HeaderProps) {
  return (
    <header className="top-header">
      <div>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>

      <div className="header-actions">
        {action ?? (
          <Link href="/campaigns/new" className="primary-button">
            <Plus size={18} />
            Create Campaign
          </Link>
        )}
      </div>
    </header>
  );
}
