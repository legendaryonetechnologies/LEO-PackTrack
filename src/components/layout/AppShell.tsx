import React, { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  Boxes,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Factory,
  FileImage,
  LayoutDashboard,
  Menu,
  Moon,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  ShieldAlert,
  Sun,
  Truck,
  X,
} from 'lucide-react';
import { BrandLogo } from '../ui/BrandLogo';
import { cn, formatDateTimeIN } from '../../lib/utils';
import { usePackTrackStore } from '../../store/usePackTrackStore';
import { ROLE_META, type ModuleKey, type UserRole } from '../../types/models';

interface NavItem {
  label: string;
  path: string;
  icon: React.ComponentType<{ className?: string }>;
  module: ModuleKey;
  code?: string;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Overview',
    items: [
      { label: 'Dashboard', path: '/', icon: LayoutDashboard, module: 'dashboard' },
    ],
  },
  {
    label: 'Spec & Estimation',
    items: [
      { label: 'Packaging Products', path: '/products', icon: Package, module: 'products', code: '01' },
      { label: 'Orders & Estimates', path: '/orders', icon: ClipboardList, module: 'orders', code: '02' },
      { label: 'Artwork & Dielines', path: '/artwork', icon: FileImage, module: 'artwork', code: '03' },
    ],
  },
  {
    label: 'Factory Floor',
    items: [
      { label: 'Materials & Stock', path: '/materials', icon: Boxes, module: 'materials', code: '04' },
      { label: 'Production & Quality', path: '/production', icon: Factory, module: 'production', code: '05' },
      { label: 'Dispatch & Accounts', path: '/dispatch', icon: Truck, module: 'dispatch', code: '06' },
    ],
  },
  {
    label: 'Intelligence & Admin',
    items: [
      { label: 'Reports & Analytics', path: '/reports', icon: BarChart3, module: 'reports' },
      { label: 'Settings', path: '/settings', icon: Settings, module: 'settings' },
    ],
  },
];

const ROUTE_TITLES: Record<string, string> = {
  '/': 'Dashboard',
  '/products': 'Packaging Products',
  '/orders': 'Orders & Estimates',
  '/artwork': 'Artwork & Dielines',
  '/materials': 'Materials & Stock',
  '/production': 'Production & Quality',
  '/dispatch': 'Dispatch & Accounts',
  '/reports': 'Reports & Analytics',
  '/settings': 'Settings',
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();

  const {
    activeRole,
    setActiveRole,
    activeBranchId,
    setActiveBranchId,
    branches,
    settings,
    setTheme,
    notifications,
    markNotificationRead,
    markAllNotificationsRead,
    getCurrentActorName,
    products,
    orders,
    artworks,
    materials,
    productionJobs,
    dispatches,
    updateSettings,
  } = usePackTrackStore();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [closedGroups, setClosedGroups] = useState<Record<string, boolean>>({});
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const unreadCount = notifications.filter((n) => !n.read).length;
  const pageTitle = ROUTE_TITLES[location.pathname] ?? 'LEO PackTrack';
  const actorName = getCurrentActorName();

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const results: Array<{ label: string; sub: string; path: string; tag: string }> = [];
    products
      .filter((p) => !p.archived && (p.refId.toLowerCase().includes(q) || p.productStyle.toLowerCase().includes(q) || p.dieId.toLowerCase().includes(q)))
      .slice(0, 3)
      .forEach((p) => results.push({ label: `${p.refId} — ${p.productStyle}`, sub: p.dimensions, path: '/products', tag: 'Product' }));
    orders
      .filter((o) => !o.archived && (o.refId.toLowerCase().includes(q) || o.clientName.toLowerCase().includes(q) || o.specSnapshot.productStyle.toLowerCase().includes(q)))
      .slice(0, 3)
      .forEach((o) => results.push({ label: `${o.refId} — ${o.clientName}`, sub: `${o.status} • ${o.quantity.toLocaleString('en-IN')} units`, path: '/orders', tag: 'Order' }));
    artworks
      .filter((a) => !a.archived && (a.refId.toLowerCase().includes(q) || a.localFilePreviewNote.toLowerCase().includes(q)))
      .slice(0, 2)
      .forEach((a) => results.push({ label: `${a.refId} (${a.version})`, sub: a.localFilePreviewNote, path: '/artwork', tag: 'Artwork' }));
    materials
      .filter((m) => !m.archived && (m.materialSku.toLowerCase().includes(q) || m.name.toLowerCase().includes(q) || m.rollSheetLot.toLowerCase().includes(q)))
      .slice(0, 3)
      .forEach((m) => results.push({ label: `${m.materialSku} — ${m.name}`, sub: `${m.rollSheetLot} • ${m.quantity} ${m.unit}`, path: '/materials', tag: 'Stock' }));
    productionJobs
      .filter((j) => !j.archived && (j.refId.toLowerCase().includes(q) || j.operation.toLowerCase().includes(q) || j.machineName.toLowerCase().includes(q)))
      .slice(0, 2)
      .forEach((j) => results.push({ label: `${j.refId} — ${j.operation}`, sub: `${j.machineName} • ${j.stage}`, path: '/production', tag: 'Job' }));
    dispatches
      .filter((d) => !d.archived && (d.refId.toLowerCase().includes(q) || d.invoiceNumber.toLowerCase().includes(q) || d.customerName.toLowerCase().includes(q)))
      .slice(0, 2)
      .forEach((d) => results.push({ label: `${d.invoiceNumber} — ${d.customerName}`, sub: `${d.refId} • ${d.status}`, path: '/dispatch', tag: 'Dispatch' }));
    return results.slice(0, 10);
  }, [searchQuery, products, orders, artworks, materials, productionJobs, dispatches]);

  const toggleGroup = (label: string) => {
    setClosedGroups((prev) => ({ ...prev, [label]: !prev[label] }));
  };

  const renderSidebarContent = (isMobile = false) => (
    <div className="flex flex-col h-full">
      {/* Brand header */}
      <div className="flex items-center justify-between gap-2 px-3 h-16 border-b border-border shrink-0">
        <Link to="/" className="flex items-center gap-2.5 min-w-0" onClick={() => setMobileOpen(false)}>
          <BrandLogo compact={collapsed && !isMobile} />
          {(!collapsed || isMobile) && (
            <div className="min-w-0">
              <div className="text-sm font-bold tracking-tight text-foreground truncate leading-tight">
                {settings.productName}
              </div>
              <div className="text-[10px] font-medium text-kraft-700 dark:text-kraft-300 truncate">
                Packaging Spec &amp; Ops
              </div>
            </div>
          )}
        </Link>
        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="p-1.5 rounded-md text-muted-foreground hover:bg-muted"
            aria-label="Close navigation menu"
          >
            <X className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="hidden lg:inline-flex p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
        )}
      </div>

      {/* Navigation groups */}
      <nav className="flex-1 overflow-y-auto px-2 py-3 space-y-4" aria-label="Primary navigation">
        {NAV_GROUPS.map((group) => {
          const isClosed = closedGroups[group.label] && !(collapsed && !isMobile);
          return (
            <div key={group.label}>
              {(!collapsed || isMobile) && (
                <button
                  type="button"
                  onClick={() => toggleGroup(group.label)}
                  className="w-full flex items-center justify-between px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
                >
                  <span>{group.label}</span>
                  {isClosed ? <ChevronRight className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                </button>
              )}
              {!isClosed && (
                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const active = location.pathname === item.path;
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.path}
                        to={item.path}
                        onClick={() => setMobileOpen(false)}
                        title={collapsed && !isMobile ? item.label : undefined}
                        className={cn(
                          'flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors',
                          active
                            ? 'bg-primary text-primary-foreground shadow-sm'
                            : 'text-foreground/85 hover:bg-kraft-100 dark:hover:bg-kraft-900/50 hover:text-foreground',
                          collapsed && !isMobile && 'justify-center px-0'
                        )}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        {(!collapsed || isMobile) && (
                          <>
                            <span className="truncate flex-1">{item.label}</span>
                            {item.code && (
                              <span
                                className={cn(
                                  'font-mono text-[10px] px-1 rounded',
                                  active ? 'bg-white/20 text-white' : 'text-muted-foreground'
                                )}
                              >
                                {item.code}
                              </span>
                            )}
                          </>
                        )}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* Footer attribution */}
      <div className="border-t border-border p-3 shrink-0 bg-kraft-50/70 dark:bg-kraft-950/40">
        {(!collapsed || isMobile) ? (
          <div className="space-y-1">
            <a
              href={settings.website}
              target="_blank"
              rel="noreferrer"
              className="block text-[11px] font-medium text-kraft-800 dark:text-kraft-300 hover:text-primary"
            >
              Powered by {settings.companyName}
            </a>
            <p className="text-[10px] text-muted-foreground">{settings.tagline}</p>
          </div>
        ) : (
          <div className="text-[9px] font-mono text-center text-muted-foreground">LEO</div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-background text-foreground kraft-grid-bg">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'hidden lg:flex flex-col border-r border-border bg-card shrink-0 sticky top-0 h-screen transition-all duration-200 no-print',
          collapsed ? 'w-16' : 'w-64'
        )}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex bg-black/50 no-print" onClick={() => setMobileOpen(false)}>
          <aside className="w-72 max-w-[85vw] bg-card h-full border-r border-border shadow-xl" onClick={(e) => e.stopPropagation()}>
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Header */}
        <header className="sticky top-0 z-30 h-16 border-b border-border bg-card/95 backdrop-blur-sm flex items-center justify-between gap-3 px-4 lg:px-6 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 rounded-md text-muted-foreground hover:bg-muted"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden sm:flex items-center gap-1.5 text-xs text-muted-foreground whitespace-nowrap">
              <Link to="/" className="hover:text-foreground">LEO PackTrack</Link>
              <ChevronRight className="h-3.5 w-3.5" />
              <span className="font-semibold text-foreground">{pageTitle}</span>
            </div>
          </div>

          {/* Global actionable search */}
          <div className="relative flex-1 max-w-md">
            <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onFocus={() => setSearchOpen(true)}
              onBlur={() => setTimeout(() => setSearchOpen(false), 180)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchOpen(true);
              }}
              placeholder="Search orders, SKUs, die IDs, invoices..."
              aria-label="Global search"
              className="w-full rounded-md border border-input bg-background pl-8 pr-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
            {searchOpen && searchQuery.trim().length > 0 && (
              <div className="absolute left-0 right-0 mt-1 rounded-lg border border-border bg-card shadow-xl z-50 overflow-hidden">
                {searchResults.length === 0 ? (
                  <p className="px-3 py-3 text-xs text-muted-foreground">No matching records found.</p>
                ) : (
                  <ul className="max-h-72 overflow-y-auto divide-y divide-border">
                    {searchResults.map((res, idx) => (
                      <li key={`${res.tag}_${idx}`}>
                        <button
                          type="button"
                          onMouseDown={() => {
                            navigate(res.path);
                            setSearchQuery('');
                            setSearchOpen(false);
                          }}
                          className="w-full text-left px-3 py-2 hover:bg-muted flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-foreground truncate">{res.label}</p>
                            <p className="text-[11px] text-muted-foreground truncate">{res.sub}</p>
                          </div>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-kraft-100 dark:bg-kraft-900/60 text-kraft-800 dark:text-kraft-200 shrink-0">
                            {res.tag}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* Right actions */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Branch selector */}
            <select
              value={activeBranchId}
              onChange={(e) => setActiveBranchId(e.target.value)}
              aria-label="Filter by branch"
              className="hidden md:block rounded-md border border-input bg-background px-2 py-1 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            >
              <option value="ALL">All Units (TN)</option>
              {branches.filter((b) => b.active).map((b) => (
                <option key={b.id} value={b.id}>{b.code} — {b.city}</option>
              ))}
            </select>

            {/* Theme toggle */}
            <button
              type="button"
              onClick={() => setTheme(settings.theme === 'dark' ? 'light' : 'dark')}
              className="p-1.5 rounded-md border border-border bg-background hover:bg-muted text-foreground"
              aria-label={`Switch to ${settings.theme === 'dark' ? 'light' : 'dark'} theme`}
              title="Toggle theme"
            >
              {settings.theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((o) => !o);
                  setProfileOpen(false);
                }}
                className="relative p-1.5 rounded-md border border-border bg-background hover:bg-muted text-foreground"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 h-4 min-w-[16px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-lg border border-border bg-card shadow-xl z-50">
                  <div className="flex items-center justify-between px-3 py-2 border-b border-border">
                    <span className="text-xs font-semibold">Alerts &amp; Reminders</span>
                    <button
                      type="button"
                      onClick={markAllNotificationsRead}
                      className="text-[11px] text-primary hover:underline"
                    >
                      Mark all read
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-border">
                    {notifications.length === 0 ? (
                      <p className="p-3 text-xs text-muted-foreground">No notifications.</p>
                    ) : (
                      notifications.slice(0, 10).map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            markNotificationRead(n.id);
                            setNotifOpen(false);
                            if (n.link) navigate(n.link);
                          }}
                          className={cn(
                            'w-full text-left px-3 py-2.5 hover:bg-muted transition-colors',
                            !n.read && 'bg-brand-50/50 dark:bg-brand-950/25'
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-foreground">{n.title}</span>
                            {!n.read && <span className="h-1.5 w-1.5 rounded-full bg-primary shrink-0" />}
                          </div>
                          <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">{n.message}</p>
                          <p className="text-[10px] text-muted-foreground/80 mt-1">{formatDateTimeIN(n.timestamp)}</p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Profile & Role Switcher */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((o) => !o);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2 rounded-md border border-border bg-background hover:bg-muted px-2 py-1 text-left"
                aria-label="Demo user and role switcher"
              >
                <div className="h-6 w-6 rounded-full bg-kraft-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                  {actorName.slice(0, 2).toUpperCase()}
                </div>
                <div className="hidden xl:block leading-tight">
                  <div className="text-[11px] font-semibold text-foreground">{actorName}</div>
                  <div className="text-[10px] text-muted-foreground">{ROLE_META[activeRole].short} (Demo)</div>
                </div>
                <ChevronDown className="h-3.5 w-3.5 text-muted-foreground hidden sm:block" />
              </button>
              {profileOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-lg border border-border bg-card shadow-xl z-50 p-3 space-y-2.5">
                  <div>
                    <p className="text-xs font-semibold text-foreground">{actorName}</p>
                    <p className="text-[11px] text-muted-foreground">Default Demo Session • Local Storage Only</p>
                  </div>
                  <div className="border-t border-border pt-2">
                    <p className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground mb-1.5">
                      Switch Demo Role
                    </p>
                    <div className="space-y-1">
                      {(Object.keys(ROLE_META) as UserRole[]).map((role) => (
                        <button
                          key={role}
                          type="button"
                          onClick={() => {
                            setActiveRole(role);
                            setProfileOpen(false);
                          }}
                          className={cn(
                            'w-full text-left px-2.5 py-1.5 rounded-md text-xs transition-colors',
                            activeRole === role
                              ? 'bg-primary text-primary-foreground font-medium'
                              : 'hover:bg-muted text-foreground'
                          )}
                        >
                          <div>{ROLE_META[role].label}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                  <p className="text-[10px] text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 rounded px-2 py-1">
                    Simulated frontend permissions — not production security.
                  </p>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Subtle local-demo notice */}
        {!settings.demoBannerDismissed && (
          <div className="bg-kraft-100/80 dark:bg-kraft-950/70 border-b border-kraft-200 dark:border-kraft-800 px-4 lg:px-6 py-1.5 flex items-center justify-between gap-3 text-[11px] text-kraft-900 dark:text-kraft-200 no-print">
            <div className="flex items-center gap-2 min-w-0">
              <ShieldAlert className="h-3.5 w-3.5 text-kraft-600 shrink-0" />
              <span className="truncate">
                <strong>Frontend Commercial Demo:</strong> Fictional Tamil Nadu packaging data persisted locally in your browser. No backend, external DB, or real payments.
              </span>
            </div>
            <button
              type="button"
              onClick={() => updateSettings({ demoBannerDismissed: true })}
              className="text-kraft-700 dark:text-kraft-300 hover:underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Main Content */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
