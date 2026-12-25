import React, { useState } from 'react';
import {
  Download,
  History,
  RotateCcw,
  Save,
  Shield,
  Upload,
} from 'lucide-react';
import {
  Button,
  ConfirmDialog,
  FormField,
  PageHeader,
  inputCls,
} from '../components/ui/primitives';
import { useToast } from '../components/ui/ToastProvider';
import { downloadBlob, formatDateTimeIN } from '../lib/utils';
import { usePackTrackStore } from '../store/usePackTrackStore';
import {
  ROLE_META,
  type ModuleKey,
  type PermissionAction,
  type UserRole,
} from '../types/models';

const MODULES: Array<{ key: ModuleKey; label: string }> = [
  { key: 'dashboard', label: 'Dashboard' },
  { key: 'products', label: '01 Packaging Products' },
  { key: 'orders', label: '02 Orders & Estimates' },
  { key: 'artwork', label: '03 Artwork & Dielines' },
  { key: 'materials', label: '04 Materials & Stock' },
  { key: 'production', label: '05 Production & Quality' },
  { key: 'dispatch', label: '06 Dispatch & Accounts' },
  { key: 'reports', label: 'Reports & Analytics' },
  { key: 'settings', label: 'Settings' },
];

const ACTIONS: PermissionAction[] = ['view', 'create', 'edit', 'approve', 'archive', 'export'];

export function SettingsPage() {
  const {
    settings,
    branches,
    staff,
    activityLog,
    activeRole,
    setActiveRole,
    updateSettings,
    setTheme,
    exportBackupJSON,
    importBackupJSON,
    resetDemoData,
  } = usePackTrackStore();
  const { toast } = useToast();

  const [tab, setTab] = useState<'business' | 'roles' | 'policies' | 'data' | 'activity'>('business');
  const [resetOpen, setResetOpen] = useState(false);

  const [profile, setProfile] = useState({
    companyName: settings.companyName,
    productName: settings.productName,
    tagline: settings.tagline,
    email: settings.email,
    phone: settings.phone,
    address: settings.address,
    gstDemo: settings.gstDemo,
    dateFormat: settings.dateFormat,
    operatingHours: settings.operatingHours,
    defaultTaxPercent: String(settings.defaultTaxPercent),
    defaultDiscountLimit: String(settings.defaultDiscountLimit),
    lowStockAlertMultiplier: String(settings.lowStockAlertMultiplier),
  });

  const saveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    updateSettings({
      companyName: profile.companyName,
      productName: profile.productName,
      tagline: profile.tagline,
      email: profile.email,
      phone: profile.phone,
      address: profile.address,
      gstDemo: profile.gstDemo,
      dateFormat: profile.dateFormat,
      operatingHours: profile.operatingHours,
      defaultTaxPercent: Number(profile.defaultTaxPercent) || 0,
      defaultDiscountLimit: Number(profile.defaultDiscountLimit) || 0,
      lowStockAlertMultiplier: Math.max(0.5, Number(profile.lowStockAlertMultiplier) || 1),
    });
    toast('Settings saved locally and applied to printouts & defaults.', 'success');
  };

  const handleBackupDownload = () => {
    const json = exportBackupJSON();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    downloadBlob(blob, `leo-packtrack-backup-${new Date().toISOString().slice(0, 10)}.json`);
    toast('JSON backup downloaded.', 'success');
  };

  const handleRestoreFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = importBackupJSON(String(reader.result ?? ''));
      toast(res.message, res.ok ? 'success' : 'error');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Settings & Administration"
        codeTag="DEMO CONFIG"
        subtitle="Business profile, Tamil Nadu units, demo role permissions, policies, JSON backup/restore and audit history."
      />

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-border pb-2">
        {[
          { key: 'business', label: 'Business Profile & Units' },
          { key: 'roles', label: 'Roles & Permissions' },
          { key: 'policies', label: 'Policies & Appearance' },
          { key: 'data', label: 'Backup, Restore & Reset' },
          { key: 'activity', label: `Activity Log (${activityLog.length})` },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key as typeof tab)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              tab === t.key ? 'bg-primary text-primary-foreground' : 'bg-card border border-border text-foreground hover:bg-muted'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'business' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <form onSubmit={saveProfile} className="spec-panel p-5 lg:col-span-2 space-y-4">
            <h2 className="text-sm font-semibold">Company Profile (Used on Printable Documents)</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <FormField label="Company Name">
                <input className={inputCls} value={profile.companyName} onChange={(e) => setProfile({ ...profile, companyName: e.target.value })} />
              </FormField>
              <FormField label="Product Name">
                <input className={inputCls} value={profile.productName} onChange={(e) => setProfile({ ...profile, productName: e.target.value })} />
              </FormField>
              <FormField label="Tagline">
                <input className={inputCls} value={profile.tagline} onChange={(e) => setProfile({ ...profile, tagline: e.target.value })} />
              </FormField>
              <FormField label="Demo GSTIN">
                <input className={inputCls} value={profile.gstDemo} onChange={(e) => setProfile({ ...profile, gstDemo: e.target.value })} />
              </FormField>
              <FormField label="Email">
                <input className={inputCls} value={profile.email} onChange={(e) => setProfile({ ...profile, email: e.target.value })} />
              </FormField>
              <FormField label="Phone">
                <input className={inputCls} value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} />
              </FormField>
              <div className="md:col-span-2">
                <FormField label="Registered Factory Address">
                  <textarea rows={2} className={inputCls} value={profile.address} onChange={(e) => setProfile({ ...profile, address: e.target.value })} />
                </FormField>
              </div>
            </div>
            <div className="flex justify-end">
              <Button type="submit" size="sm"><Save className="h-3.5 w-3.5" /> Save Business Profile</Button>
            </div>
          </form>

          <div className="spec-panel p-4 space-y-3">
            <h2 className="text-sm font-semibold">Operating Units (Tamil Nadu)</h2>
            <ul className="space-y-2.5 text-xs">
              {branches.map((b) => (
                <li key={b.id} className="rounded-md border border-border p-2.5 bg-background">
                  <div className="font-semibold text-foreground">{b.name}</div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">{b.address}</div>
                  <div className="text-[10px] font-mono text-kraft-700 dark:text-kraft-300 mt-1">{b.code} • {b.phone}</div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {tab === 'roles' && (
        <div className="spec-panel p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold flex items-center gap-1.5"><Shield className="h-4 w-4 text-primary" /> Simulated Role Permissions Matrix</h2>
              <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">
                Frontend demo access control only — NOT production-grade authentication or security.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span>Active Role:</span>
              <select
                value={activeRole}
                onChange={(e) => {
                  setActiveRole(e.target.value as UserRole);
                  toast(`Switched demo role to ${ROLE_META[e.target.value as UserRole].label}`, 'info');
                }}
                className="rounded-md border border-input bg-card px-2.5 py-1.5 text-xs font-medium"
              >
                {(Object.keys(ROLE_META) as UserRole[]).map((r) => (
                  <option key={r} value={r}>{ROLE_META[r].label}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="border-b border-border text-left text-muted-foreground">
                <tr>
                  <th className="py-2 pr-3 font-medium">Module</th>
                  {ACTIONS.map((act) => (
                    <th key={act} className="py-2 px-2 text-center capitalize font-medium">{act}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {MODULES.map((mod) => {
                  const perms = settings.permissionsMatrix[activeRole]?.[mod.key] ?? [];
                  return (
                    <tr key={mod.key}>
                      <td className="py-2 pr-3 font-medium">{mod.label}</td>
                      {ACTIONS.map((act) => (
                        <td key={act} className="py-2 px-2 text-center">
                          {perms.includes(act) ? (
                            <span className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-500" title="Allowed" />
                          ) : (
                            <span className="inline-block h-2.5 w-2.5 rounded-full bg-muted" title="Restricted" />
                          )}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="border-t border-border pt-3">
            <h3 className="text-xs font-semibold mb-2">Demo Staff Directory</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
              {staff.map((st) => (
                <div key={st.id} className="rounded border border-border p-2.5 bg-background">
                  <div className="font-semibold">{st.name}</div>
                  <div className="text-[11px] text-primary">{st.designation}</div>
                  <div className="text-[10px] text-muted-foreground mt-0.5">{st.email} • Shift: {st.shift}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'policies' && (
        <form onSubmit={saveProfile} className="spec-panel p-5 space-y-4 max-w-3xl">
          <h2 className="text-sm font-semibold">Pricing, Stock, Calendar &amp; Appearance Policies</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <FormField label="Date Display Format">
              <select className={inputCls} value={profile.dateFormat} onChange={(e) => setProfile({ ...profile, dateFormat: e.target.value as typeof profile.dateFormat })}>
                <option value="DD/MM/YYYY">DD/MM/YYYY (Indian Standard)</option>
                <option value="DD MMM YYYY">DD MMM YYYY (e.g. 25 Dec 2026)</option>
                <option value="YYYY-MM-DD">YYYY-MM-DD (ISO)</option>
              </select>
            </FormField>
            <FormField label="Theme">
              <div className="flex gap-2">
                <Button variant={settings.theme === 'light' ? 'primary' : 'outline'} size="sm" onClick={() => setTheme('light')}>Light (Paper-White)</Button>
                <Button variant={settings.theme === 'dark' ? 'primary' : 'outline'} size="sm" onClick={() => setTheme('dark')}>Dark (Slate Kraft)</Button>
              </div>
            </FormField>
            <FormField label="Default Demo Tax / GST (%)" hint="Manual demo configuration only.">
              <input type="number" step="0.5" min="0" max="100" className={inputCls} value={profile.defaultTaxPercent} onChange={(e) => setProfile({ ...profile, defaultTaxPercent: e.target.value })} />
            </FormField>
            <FormField label="Low Stock Alert Multiplier" hint="1.0 = alert when available ≤ reorder">
              <input type="number" step="0.1" min="0.5" max="3" className={inputCls} value={profile.lowStockAlertMultiplier} onChange={(e) => setProfile({ ...profile, lowStockAlertMultiplier: e.target.value })} />
            </FormField>
            <div className="md:col-span-2">
              <FormField label="Operating Hours">
                <input className={inputCls} value={profile.operatingHours} onChange={(e) => setProfile({ ...profile, operatingHours: e.target.value })} />
              </FormField>
            </div>
          </div>

          <div className="border-t border-border pt-3">
            <h3 className="text-xs font-semibold mb-2">Reference Number Prefixes</h3>
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 text-xs">
              {Object.entries(settings.refPrefixes).map(([k, v]) => (
                <div key={k} className="rounded border border-border px-2 py-1.5 bg-background">
                  <div className="text-[10px] uppercase text-muted-foreground">{k}</div>
                  <div className="font-mono font-semibold text-primary">{v}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="border-t border-border pt-3">
            <h3 className="text-xs font-semibold mb-2">Upcoming Plant Holidays (Demo Calendar)</h3>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              {settings.holidays.map((h) => (
                <li key={h.date} className="flex justify-between rounded border border-border px-3 py-1.5 bg-background">
                  <span className="font-medium">{h.name}</span>
                  <span className="font-mono text-muted-foreground">{h.date}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex justify-end">
            <Button type="submit" size="sm"><Save className="h-3.5 w-3.5" /> Save Policies</Button>
          </div>
        </form>
      )}

      {tab === 'data' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="spec-panel p-5 space-y-3">
            <h2 className="text-sm font-semibold">JSON Backup &amp; Restore</h2>
            <p className="text-xs text-muted-foreground">
              Export your complete LocalStorage workspace (all 6 modules, movements, invoices, payments and settings) as a validated JSON file, or restore a previous backup.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={handleBackupDownload}>
                <Download className="h-3.5 w-3.5" /> Download JSON Backup
              </Button>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-border bg-card hover:bg-muted text-xs font-medium cursor-pointer">
                <Upload className="h-3.5 w-3.5" /> Restore JSON Backup
                <input type="file" accept=".json,application/json" onChange={handleRestoreFile} className="sr-only" />
              </label>
            </div>
          </div>

          <div className="spec-panel p-5 space-y-3 border-red-200 dark:border-red-900">
            <h2 className="text-sm font-semibold text-red-700 dark:text-red-400">Reset Demo Data</h2>
            <p className="text-xs text-muted-foreground">
              Clears all local changes made in this browser and restores the initial realistic Tamil Nadu packaging dataset.
            </p>
            <Button variant="danger" size="sm" onClick={() => setResetOpen(true)}>
              <RotateCcw className="h-3.5 w-3.5" /> Reset to Initial Seed
            </Button>
          </div>
        </div>
      )}

      {tab === 'activity' && (
        <div className="spec-panel overflow-hidden">
          <div className="px-4 py-3 border-b border-border flex items-center gap-2 text-sm font-semibold">
            <History className="h-4 w-4 text-primary" /> Audit &amp; Activity History
          </div>
          <div className="overflow-x-auto max-h-[520px]">
            <table className="w-full text-xs">
              <thead className="bg-kraft-50/80 dark:bg-kraft-950/40 border-b border-border text-left text-muted-foreground sticky top-0">
                <tr>
                  <th className="py-2 px-3">Timestamp</th>
                  <th className="py-2 px-3">Module</th>
                  <th className="py-2 px-3">Ref</th>
                  <th className="py-2 px-3">Action</th>
                  <th className="py-2 px-3">Detail</th>
                  <th className="py-2 px-3">Actor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {activityLog.map((entry) => (
                  <tr key={entry.id} className="hover:bg-muted/30">
                    <td className="py-2 px-3 whitespace-nowrap text-muted-foreground">{formatDateTimeIN(entry.timestamp)}</td>
                    <td className="py-2 px-3 uppercase font-mono text-[10px]">{entry.module}</td>
                    <td className="py-2 px-3 font-mono font-semibold text-primary whitespace-nowrap">{entry.entityRef}</td>
                    <td className="py-2 px-3 font-medium whitespace-nowrap">{entry.action}</td>
                    <td className="py-2 px-3">{entry.detail}</td>
                    <td className="py-2 px-3 whitespace-nowrap">{entry.actor}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={resetOpen}
        title="Reset all demo data?"
        message="This will erase any records you created or edited in LocalStorage and restore the initial fictional LEO PackTrack seed data."
        confirmLabel="Yes, Reset Demo Data"
        danger
        onCancel={() => setResetOpen(false)}
        onConfirm={() => {
          resetDemoData();
          setResetOpen(false);
          toast('Demo data restored to initial seed.', 'success');
        }}
      />
    </div>
  );
}
