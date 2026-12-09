'use client';

/**
 * Data Import's frame: the client picker shared by its three views (the
 * workbook upload, Yelp Ads figures, Business Profile figures), the view kept
 * in the URL (`?view=yelp`), and a warning before unsaved figures are lost to
 * a client switch or leaving the page.
 */
import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { KzScreen, type DataNote } from '@/components/kleza/KzScreen';
import { IMPORT_VIEWS } from './views';

const UnsavedContext = createContext<(key: string, unsaved: boolean) => void>(() => {});

/** Tells Data Import that a form has (or no longer has) unsaved changes. */
export function useReportUnsaved(key: string, unsaved: boolean) {
  const report = useContext(UnsavedContext);
  useEffect(() => {
    report(key, unsaved);
    return () => report(key, false);
  }, [report, key, unsaved]);
}

export function ImportScreen({
  clients,
  domain,
  initialView,
  notes,
  panels,
}: {
  clients: { name: string; domain: string }[];
  domain: string;
  initialView: number;
  notes: DataNote[];
  panels: ReactNode[];
}) {
  const router = useRouter();
  const [view, setView] = useState(initialView);
  const [unsaved, setUnsaved] = useState<Record<string, boolean>>({});
  const report = useCallback((key: string, value: boolean) => setUnsaved((current) => (current[key] === value ? current : { ...current, [key]: value })), []);
  const pending = Object.values(unsaved).some(Boolean);

  useEffect(() => {
    if (!pending) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [pending]);

  const href = (client: string, next: number) => {
    const params = new URLSearchParams({ client });
    if (IMPORT_VIEWS[next].param) params.set('view', IMPORT_VIEWS[next].param);
    return `/admin/import?${params}`;
  };

  return (
    <UnsavedContext.Provider value={report}>
      <KzScreen
        title="Data Import"
        subtitle="Monthly workbooks, and Yelp Ads and Business Profile figures entered by hand"
        notes={notes}
        views={IMPORT_VIEWS.map((v) => v.label)}
        view={view}
        onViewChange={(next) => {
          setView(next);
          window.history.replaceState(null, '', href(domain, next));
        }}
        keepMounted
        panels={panels}
        actions={
          <select
            className="imp-client"
            aria-label="Client"
            value={domain}
            onChange={(event) => {
              if (pending && !window.confirm('Leave without saving the figures you entered?')) return;
              router.push(href(event.target.value, view));
            }}
          >
            {clients.map((c) => (
              <option key={c.domain} value={c.domain}>
                {c.name} · {c.domain}
              </option>
            ))}
          </select>
        }
      />
    </UnsavedContext.Provider>
  );
}
