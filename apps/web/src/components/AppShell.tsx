import React, { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  Activity,
  BarChart3,
  BookOpen,
  CalendarDays,
  ChevronRight,
  ClipboardCheck,
  FileText,
  GraduationCap,
  KeyRound,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  ScrollText,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Users,
  X,
} from "lucide-react";
import { getHomeRouteForRole, useAuth } from "@/context/auth-context";
import { useTheme } from "@/context/theme-context";
import { useToast } from "@/context/toast-context";
import { cn } from "@/lib/utils";
import { AppearanceMenu } from "@/components/AppearanceMenu";
import { CommandPalette } from "@/components/CommandPalette";
import { NotificationCenter } from "@/components/NotificationCenter";
import { ParikshaLogo } from "@/components/ParikshaLogo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  group: string;
}

const ROUTE_BREADCRUMB_LABELS: Record<string, string> = {
  admin: "Administrator",
  teacher: "Faculty",
  student: "Student",
  courses: "Courses",
  exams: "Examinations",
  assignments: "Assignments",
  calendar: "Academic Calendar",
  proctoring: "Proctoring Control",
  analytics: "Institutional Analytics",
  "system-health": "System Health",
  users: "User Management",
  "audit-logs": "Audit Logs",
  results: "Exam Results",
  history: "Attempt History",
  preflight: "System Preflight",
  settings: "Settings",
  security: "Security",
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const { theme, toggleTheme, sidebarCollapsed, setSidebarCollapsed } = useTheme();
  const { status, user, logout } = useAuth();
  const { pushToast, clearToasts } = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);

  // Distraction-free exam workspace hides portal navigation, command palette, notifications, and appearance controls during active/paused attempts
  const isExamFocusMode = /^\/student\/exams\/[^/]+\/attempt\/[^/]+/.test(location.pathname);

  useEffect(() => {
    if (!mobileOpen) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [mobileOpen]);

  useEffect(() => {
    if (isExamFocusMode) {
      setCommandOpen(false);
      return;
    }
    const handleGlobalShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        if (user?.mustChangePassword) return;
        event.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleGlobalShortcut);
    return () => window.removeEventListener("keydown", handleGlobalShortcut);
  }, [isExamFocusMode, user?.mustChangePassword]);

  const isFullBleedExperience =
    !isExamFocusMode && (location.pathname === "/" || location.pathname === "/login");

  const isPublicMarketingOrAuth =
    status !== "authenticated" &&
    (location.pathname === "/security" || location.pathname === "/unauthorized");

  const navItems: NavItem[] = useMemo(() => {
    if (status === "authenticated" && user) {
      if (user.role === "ADMIN") {
        return [
          { to: "/admin", label: "Admin Overview", icon: LayoutDashboard, group: "Operations" },
          { to: "/admin/courses", label: "Courses & Enrollments", icon: BookOpen, group: "Operations" },
          { to: "/admin/calendar", label: "Academic Calendar", icon: CalendarDays, group: "Operations" },
          { to: "/admin/exams", label: "Examinations", icon: ClipboardCheck, group: "Assessment & Integrity" },
          { to: "/admin/proctoring", label: "Proctoring Control", icon: ShieldAlert, group: "Assessment & Integrity" },
          { to: "/admin/analytics", label: "Institutional Analytics", icon: BarChart3, group: "Assessment & Integrity" },
          { to: "/admin/users", label: "User Management", icon: Users, group: "Governance" },
          { to: "/admin/audit-logs", label: "Audit Logs", icon: ScrollText, group: "Governance" },
          { to: "/admin/system-health", label: "System Health", icon: Activity, group: "Governance" },
          { to: "/settings/security", label: "Account & Password", icon: KeyRound, group: "Account" },
          { to: "/security", label: "Proctoring & Limits", icon: ShieldCheck, group: "Account" },
        ];
      }
      if (user.role === "TEACHER") {
        return [
          { to: "/teacher", label: "Teacher Dashboard", icon: LayoutDashboard, group: "Workspace" },
          { to: "/teacher/calendar", label: "Academic Calendar", icon: CalendarDays, group: "Workspace" },
          { to: "/teacher/courses", label: "My Courses", icon: BookOpen, group: "Teaching" },
          { to: "/teacher/assignments", label: "Assignments", icon: FileText, group: "Teaching" },
          { to: "/teacher/exams", label: "Examinations", icon: ClipboardCheck, group: "Assessments" },
          { to: "/settings/security", label: "Account & Password", icon: KeyRound, group: "Account" },
          { to: "/security", label: "Proctoring & Limits", icon: ShieldCheck, group: "Account" },
        ];
      }
      return [
        { to: "/student", label: "Student Dashboard", icon: LayoutDashboard, group: "Workspace" },
        { to: "/student/calendar", label: "Academic Calendar", icon: CalendarDays, group: "Workspace" },
        { to: "/student/courses", label: "My Courses", icon: BookOpen, group: "Academics" },
        { to: "/student/assignments", label: "Assignments", icon: FileText, group: "Academics" },
        { to: "/student/exams", label: "Examinations", icon: ClipboardCheck, group: "Assessments" },
        { to: "/student/results", label: "Exam Results", icon: GraduationCap, group: "Assessments" },
        { to: "/settings/security", label: "Account & Password", icon: KeyRound, group: "Account" },
        { to: "/security", label: "Proctoring & Limits", icon: ShieldCheck, group: "Account" },
      ];
    }

    return [
      { to: "/", label: "Overview", icon: Activity, group: "Public" },
      { to: "/security", label: "Proctoring & Limits", icon: ShieldCheck, group: "Public" },
      { to: "/login", label: "Sign In", icon: LogIn, group: "Public" },
    ];
  }, [status, user]);

  const groupedNav = useMemo(() => {
    const map = new Map<string, NavItem[]>();
    for (const item of navItems) {
      const list = map.get(item.group) ?? [];
      list.push(item);
      map.set(item.group, list);
    }
    return Array.from(map.entries());
  }, [navItems]);

  const shellBreadcrumbs = useMemo(() => {
    const segments = location.pathname.split("/").filter(Boolean);
    if (segments.length === 0) return [];
    const trail: Array<{ label: string; to: string }> = [];
    let current = "";
    for (const seg of segments) {
      current += `/${seg}`;
      const isUuid = /^[0-9a-f]{8}-/i.test(seg);
      const label = isUuid ? "Details" : ROUTE_BREADCRUMB_LABELS[seg] ?? seg;
      trail.push({ label, to: current });
    }
    return trail;
  }, [location.pathname]);

  const handleLogout = async () => {
    await logout();
    clearToasts?.();
    pushToast({ title: "Signed out", description: "Your session has been revoked." });
    navigate("/login", { replace: true });
  };

  const renderNavLinks = (collapsed = false, onNavigate?: () => void) => (
    <div className="space-y-4">
      {groupedNav.map(([groupName, items]) => (
        <div key={groupName} className="space-y-1">
          {!collapsed && groupName !== "Public" && (
            <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/85">
              {groupName}
            </p>
          )}
          {items.map((item) => {
            const Icon = item.icon;
            const active =
              location.pathname === item.to ||
              (item.to !== "/" &&
                item.to !== "/admin" &&
                item.to !== "/teacher" &&
                item.to !== "/student" &&
                location.pathname.startsWith(`${item.to}/`));
            return (
              <Link
                key={item.to}
                to={item.to}
                title={collapsed ? item.label : undefined}
                onClick={onNavigate}
                className={cn(
                  "flex items-center rounded-md px-3 py-2 text-sm transition-colors",
                  collapsed ? "justify-center px-2" : "justify-between gap-2",
                  active
                    ? "bg-primary/12 font-semibold text-primary"
                    : "font-medium text-muted-foreground hover:bg-muted/70 hover:text-foreground",
                )}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="h-4 w-4 shrink-0" />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </span>
                {!collapsed && active && (
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                )}
              </Link>
            );
          })}
        </div>
      ))}
    </div>
  );

  if (isExamFocusMode) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <main className="mx-auto max-w-7xl p-4 md:p-6">{children}</main>
      </div>
    );
  }

  if (isFullBleedExperience) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        {status === "authenticated" && user && !user.mustChangePassword && (
          <CommandPalette open={commandOpen} onOpenChange={setCommandOpen} />
        )}
        {children}
      </div>
    );
  }

  if (isPublicMarketingOrAuth) {
    return (
      <div className="flex min-h-screen flex-col bg-background text-foreground">
        <header className="sticky top-0 z-30 border-b border-border bg-card">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 md:px-6">
            <div className="flex items-center gap-6">
              <Link to="/" aria-label="Pariksha by EOZKA home">
                <ParikshaLogo variant="full" size="sm" decorative />
              </Link>
              <nav aria-label="Primary navigation" className="hidden items-center gap-1 md:flex">
                {navItems.map((item) => (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={cn(
                      "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                      location.pathname === item.to
                        ? "bg-primary/10 text-primary"
                        : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
                    )}
                  >
                    {item.label}
                  </Link>
                ))}
              </nav>
            </div>

            <div className="flex items-center gap-2">
              {location.pathname !== "/login" && (
                <Button size="sm" onClick={() => navigate("/login")}>
                  <LogIn className="h-4 w-4" />
                  Sign In
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={toggleTheme}
                aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
              >
                {theme === "light" ? (
                  <>
                    <Moon className="h-4 w-4" />
                    <span className="hidden sm:inline">Dark</span>
                  </>
                ) : (
                  <>
                    <Sun className="h-4 w-4" />
                    <span className="hidden sm:inline">Light</span>
                  </>
                )}
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-11 w-11 md:hidden"
                aria-label="Open navigation menu"
                onClick={() => setMobileOpen(true)}
              >
                <Menu className="h-5 w-5" />
              </Button>
            </div>
          </div>
        </header>

        {mobileOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Site navigation"
            className="fixed inset-0 z-40 flex md:hidden"
          >
            <div
              className="fixed inset-0 bg-background/80"
              onClick={() => setMobileOpen(false)}
            />
            <aside className="pariksha-enter relative z-50 flex w-64 flex-col border-r border-border bg-card p-4">
              <div className="mb-4 flex items-center justify-between border-b border-border pb-3">
                <ParikshaLogo variant="compact" size="sm" />
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-11 w-11"
                  aria-label="Close navigation menu"
                  onClick={() => setMobileOpen(false)}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
              <nav aria-label="Mobile navigation" className="space-y-1">
                {renderNavLinks(false, () => setMobileOpen(false))}
              </nav>
            </aside>
          </div>
        )}

        <CommandPalette open={commandOpen} onOpenChange={setCommandOpen} />
        <main className="flex-1 px-4 py-6 md:px-6 lg:px-8">{children}</main>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          "hidden shrink-0 border-r border-border bg-card transition-[width] duration-150 md:flex md:flex-col",
          sidebarCollapsed ? "w-[4.5rem]" : "w-64",
        )}
      >
        <div
          className={cn(
            "flex h-16 items-center border-b border-border",
            sidebarCollapsed ? "justify-center px-2" : "justify-between px-4",
          )}
        >
          <Link
            to={user ? getHomeRouteForRole(user.role) : "/"}
            className="flex min-w-0 items-center"
            aria-label={sidebarCollapsed ? "Pariksha by EOZKA Portal Home" : "Pariksha by EOZKA home"}
          >
            <ParikshaLogo variant={sidebarCollapsed ? "icon" : "full"} size="sm" decorative />
          </Link>
          {!sidebarCollapsed && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-muted-foreground"
              aria-label="Collapse sidebar"
              onClick={() => setSidebarCollapsed(true)}
            >
              <PanelLeftClose className="h-4 w-4" />
            </Button>
          )}
        </div>

        {sidebarCollapsed && (
          <div className="flex justify-center border-b border-border py-2">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-muted-foreground"
              aria-label="Expand sidebar"
              onClick={() => setSidebarCollapsed(false)}
            >
              <PanelLeftOpen className="h-4 w-4" />
            </Button>
          </div>
        )}

        <nav className="flex-1 overflow-y-auto p-3" aria-label="Primary navigation">
          {renderNavLinks(sidebarCollapsed)}
        </nav>

        <div className="border-t border-border p-3">
          {user && !sidebarCollapsed ? (
            <div className="rounded-md border border-border bg-muted/45 p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate font-medium text-foreground">{user.fullName}</p>
                <Badge variant="default" className="text-xs">
                  {user.role}
                </Badge>
              </div>
              <p className="mt-0.5 truncate text-muted-foreground">{user.email}</p>
              <Button
                variant="outline"
                size="sm"
                className="mt-2.5 w-full"
                onClick={() => void handleLogout()}
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </Button>
              <p className="mt-2.5 text-center text-xs tracking-wide text-muted-foreground">
                Pariksha by EOZKA
              </p>
            </div>
          ) : user ? (
            <Button
              variant="outline"
              size="icon"
              className="w-full"
              aria-label="Sign Out"
              title="Sign Out"
              onClick={() => void handleLogout()}
            >
              <LogOut className="h-4 w-4" />
            </Button>
          ) : null}
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Portal navigation"
          className="fixed inset-0 z-40 flex md:hidden"
        >
          <div
            className="fixed inset-0 bg-background/80"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="pariksha-enter relative z-50 flex w-64 flex-col border-r border-border bg-card">
            <div className="flex h-16 items-center justify-between border-b border-border px-5">
              <ParikshaLogo variant="compact" size="sm" />
              <Button
                variant="ghost"
                size="icon"
                className="h-11 w-11"
                aria-label="Close navigation menu"
                onClick={() => setMobileOpen(false)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
            <nav aria-label="Mobile navigation" className="flex-1 overflow-y-auto p-3">
              {renderNavLinks(false, () => setMobileOpen(false))}
            </nav>
            {user && (
              <div className="border-t border-border p-3">
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full"
                  onClick={() => {
                    setMobileOpen(false);
                    void handleLogout();
                  }}
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </Button>
              </div>
            )}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-border bg-card px-4 md:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              className="h-11 w-11 md:hidden"
              aria-label="Open navigation menu"
              onClick={() => setMobileOpen(true)}
            >
              <Menu className="h-5 w-5" />
            </Button>
            <nav
              aria-label="Breadcrumb trail"
              className="hidden items-center gap-1 text-xs text-muted-foreground sm:flex"
            >
              {shellBreadcrumbs.map((crumb, idx) => (
                <span key={crumb.to} className="inline-flex items-center gap-1">
                  {idx > 0 && <ChevronRight className="h-3.5 w-3.5 opacity-60" />}
                  {idx < shellBreadcrumbs.length - 1 ? (
                    <Link to={crumb.to} className="hover:text-foreground">
                      {crumb.label}
                    </Link>
                  ) : (
                    <span className="font-medium text-foreground">{crumb.label}</span>
                  )}
                </span>
              ))}
            </nav>
            <Link
              to={user ? getHomeRouteForRole(user.role) : "/"}
              className="flex items-center sm:hidden"
              aria-label="Pariksha by EOZKA Portal Home"
            >
              <ParikshaLogo variant="compact" size="xs" decorative />
            </Link>
          </div>

          <div className="flex items-center gap-2">
            {status === "authenticated" && user && !user.mustChangePassword && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label="Open Command Palette ⌘K"
                onClick={() => setCommandOpen(true)}
                className="gap-2 text-muted-foreground hover:text-foreground"
              >
                <Search className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">Command Palette</span>
                <kbd
                  aria-hidden="true"
                  className="hidden rounded border border-border bg-muted/60 px-1.5 py-0.5 font-mono text-[10px] sm:inline"
                >
                  ⌘K
                </kbd>
              </Button>
            )}

            {status === "authenticated" && user && !user.mustChangePassword && (
              <NotificationCenter />
            )}

            <AppearanceMenu showSidebarControl={status === "authenticated"} />

            <Button
              variant="outline"
              size="sm"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
            >
              {theme === "light" ? (
                <>
                  <Moon className="h-4 w-4" />
                  <span className="hidden xl:inline">Dark</span>
                </>
              ) : (
                <>
                  <Sun className="h-4 w-4" />
                  <span className="hidden xl:inline">Light</span>
                </>
              )}
            </Button>
          </div>
        </header>

        <CommandPalette
          open={commandOpen}
          onOpenChange={setCommandOpen}
          disabled={Boolean(user?.mustChangePassword)}
        />

        <main className="flex-1 p-4 md:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
