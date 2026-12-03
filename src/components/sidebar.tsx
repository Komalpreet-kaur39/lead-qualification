import Link from "next/link";
import { useRouter } from "next/router";
import {
  LayoutDashboard,
  FolderKanban,
  Users,
  Settings,
  HelpCircle,
  Zap,
} from "lucide-react";

const navigation = [
  { label: "Dashboard", href: "/", icon: LayoutDashboard },
  { label: "Campaigns", href: "/campaigns", icon: FolderKanban },
  { label: "Leads", href: "/leads", icon: Users },
];

export default function Sidebar() {
  const router = useRouter();
  const pathname = router.pathname;

  const isActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <aside className="sidebar">
      <Link href="/" className="brand">
        <div className="brand-icon">
          <Zap size={22} />
        </div>
        <span>roister</span>
      </Link>

      <p className="sidebar-label">WORKSPACE</p>

      <nav className="navigation">
        {navigation.map((item) => {
          const Icon = item.icon;

          return (
            <Link
              key={item.label}
              href={item.href}
              className={`nav-link ${isActive(item.href) ? "active" : ""}`}
            >
              <Icon size={19} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="sidebar-bottom">
        <Link
          href="/settings"
          className={`nav-link ${isActive("/settings") ? "active" : ""}`}
        >
          <Settings size={19} />
          <span>Settings</span>
        </Link>

        <Link
          href="/help"
          className={`nav-link ${isActive("/help") ? "active" : ""}`}
        >
          <HelpCircle size={19} />
          <span>Help &amp; Support</span>
        </Link>

        <div className="plan-card">
          <Zap size={18} />
          <strong>Roister Workspace</strong>
          <p>AI-powered lead qualification and data cleaning.</p>
        </div>
      </div>
    </aside>
  );
}
