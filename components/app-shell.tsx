'use client';
import { Fragment, useEffect, useState, type ReactNode, type ComponentProps } from 'react';
// Use the public router directly: this build loses the private exports
// loaded dynamically by next/link in production (navigation and prefetch).
export function OfflineLink({ href, onClick, ...props }: ComponentProps<'a'>) {
  const router = useRouter();
  return (
    <a
      {...props}
      href={href}
      onClick={(event) => {
        onClick?.(event);
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey ||
          (props.target && props.target !== '_self') ||
          props.download !== undefined ||
          !href ||
          !navigator.onLine
        )
          return;
        const target = new URL(href, location.href);
        if (
          target.origin !== location.origin ||
          (target.pathname === location.pathname && target.search === location.search && target.hash)
        )
          return;
        event.preventDefault();
        const samePage = target.pathname === location.pathname;
        router.push(target.pathname + target.search + target.hash);
        // Same-page links only change the query string; let URL-backed state re-read it.
        if (samePage) {
          let frames = 0;
          const settle = () => {
            if (location.search === target.search || ++frames > 30)
              window.dispatchEvent(new Event('photon-navigation'));
            else requestAnimationFrame(settle);
          };
          requestAnimationFrame(settle);
        }
      }}
    />
  );
}
const Link = OfflineLink;
import { usePathname, useRouter } from 'next/navigation';
import { LogoMark } from '@/components/logo-mark';
import {
  House,
  SunMedium,
  SlidersHorizontal,
  Settings2,
  Workflow,
  BatteryMedium,
  PlugZap,
  Wallet,
  Ellipsis,
} from 'lucide-react';
export type AppPage =
  | 'overview'
  | 'solar'
  | 'battery'
  | 'grid'
  | 'costs'
  | 'devices'
  | 'settings'
  | 'automations'
  | 'reports';
const destinations = [
  { page: 'overview', title: 'Home', href: '/', icon: House, group: '' },
  { page: 'solar', title: 'Solar', href: '/solar', icon: SunMedium, group: 'Energy' },
  { page: 'battery', title: 'Battery', href: '/battery', icon: BatteryMedium, group: 'Energy' },
  { page: 'grid', title: 'Grid', href: '/grid', icon: PlugZap, group: 'Energy' },
  { page: 'costs', title: 'Costs', href: '/costs', icon: Wallet, group: 'Energy' },
  { page: 'devices', title: 'Devices', href: '/devices', icon: SlidersHorizontal, group: 'Home' },
  { page: 'automations', title: 'Rules', href: '/automations', icon: Workflow, group: 'Home' },
] as const;
// Phone bottom bar: the three energy pages plus Home; everything else sits under More.
const phoneMain = ['/', '/battery', '/grid', '/costs'];
export function PhotonShell({ children }: { children: ReactNode }) {
  const path = usePathname(),
    [pending, setPending] = useState<string | null>(null),
    [more, setMore] = useState(false);
  const selected = path === '/reports' ? '/solar' : path;
  useEffect(() => {
    queueMicrotask(() => {
      setPending(null);
      setMore(false);
    });
  }, [path]);
  const title =
    path === '/settings'
      ? 'Settings'
      : path === '/reports'
        ? 'Energy reports'
        : (destinations.find((d) => d.href === path)?.title ?? 'Photon');
  return (
    <main className="dashboard-shell photon-app">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <header className="app-topbar">
        <div className="app-title">
          <Link href="/" className="app-logo brand-mark" aria-label="Photon home">
            <LogoMark />
          </Link>
          <div>
            <small>YOUR HOME</small>
            <h1>{pending ? (destinations.find((d) => d.href === pending)?.title ?? title) : title}</h1>
          </div>
        </div>
        <Link className="settings-link" href="/settings" aria-label="Settings">
          <Settings2 />
        </Link>
      </header>
      <aside className="app-sidebar">
        <Link href="/" className="sidebar-brand" aria-label="Photon home">
          <span className="app-logo brand-mark">
            <LogoMark />
          </span>
          <span>
            photon<small>Energy & home</small>
          </span>
        </Link>
        <nav className="app-navigation" aria-label="Main navigation">
          {destinations.map(({ title, href, icon: Icon, group }, index) => (
            <Fragment key={href}>
              {group && group !== destinations[index - 1]?.group && (
                <span className="nav-group" aria-hidden="true">
                  {group}
                </span>
              )}
              <Link
                href={href}
                className={phoneMain.includes(href) ? undefined : 'nav-secondary'}
                aria-current={(pending ?? selected) === href ? 'page' : undefined}
                onClick={(e) => {
                  if (!e.defaultPrevented && !e.metaKey && !e.ctrlKey && href !== path) setPending(href);
                }}
              >
                <Icon />
                <span>{title}</span>
              </Link>
            </Fragment>
          ))}
          <button
            type="button"
            className="nav-more"
            aria-expanded={more}
            aria-haspopup="true"
            data-active={
              destinations.some((d) => !phoneMain.includes(d.href) && d.href === selected) || path === '/settings'
                ? 'true'
                : undefined
            }
            onClick={() => setMore((v) => !v)}
          >
            <Ellipsis />
            <span>More</span>
          </button>
        </nav>
        {more && (
          <div className="nav-more-sheet" role="menu" aria-label="More">
            {[
              ...destinations.filter((d) => !phoneMain.includes(d.href)),
              { title: 'Settings', href: '/settings', icon: Settings2 },
            ].map(({ title, href, icon: Icon }) => (
              <Link key={href} href={href} role="menuitem" aria-current={selected === href ? 'page' : undefined}>
                <Icon />
                <span>{title}</span>
              </Link>
            ))}
          </div>
        )}
        <div className="sidebar-bottom">
          <span className="sidebar-home">
            <span className="status-dot live" />
            Personal home
          </span>
          <Link href="/settings" aria-current={path === '/settings' ? 'page' : undefined}>
            <Settings2 />
            <span>Settings</span>
          </Link>
        </div>
      </aside>
      {pending && (
        <div className="navigation-progress" role="status">
          <span className="navigation-bar" aria-hidden="true" />
          <span className="status-spinner" aria-hidden="true" />
          Opening {destinations.find((d) => d.href === pending)?.title}…
        </div>
      )}
      <div id="main-content" className="dashboard-content" tabIndex={-1}>
        {children}
      </div>
      <footer className="app-footer">Photon · Asia/Karachi · PKR</footer>
    </main>
  );
}
export function AppShell({ page, status, children }: { page: AppPage; status: ReactNode; children: ReactNode }) {
  useEffect(() => {
    const account = document.querySelector('meta[name="photon-account"]')?.getAttribute('content') ?? '',
      key = `photon-navigation-${account}-${page}-scroll`;
    try {
      if (!new URL(location.href).searchParams.has('device'))
        requestAnimationFrame(() => window.scrollTo(0, Number(sessionStorage.getItem(key) || 0)));
    } catch {}
    const remember = () => {
      try {
        sessionStorage.setItem(key, String(window.scrollY));
      } catch {}
    };
    window.addEventListener('scroll', remember, { passive: true });
    return () => window.removeEventListener('scroll', remember);
  }, [page]);
  return (
    <div className={`${page}-page`}>
      <div className="page-freshness" role="status">
        {typeof status === 'string' && status.endsWith('…') && <span className="status-spinner" aria-hidden="true" />}
        {status}
      </div>
      {children}
    </div>
  );
}
