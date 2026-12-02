'use client';

import { useEffect, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { Badge, Button, Card, Input, Note, Select, Textarea, cx } from '@/components/ui/primitives';
// Type-only: importing a *value* from `@/lib/clients` would pull `store.ts`
// and therefore `node:fs/promises` into the browser bundle. The field
// descriptors are presentation anyway, so they belong here.
import type { Client } from '@/lib/clients';
import {
  keywordsToText,
  parseKeywordCsv,
  parseKeywordLines,
  MAX_TRACKED_KEYWORDS,
} from '@/lib/keywords-list';

type Ga4Option = { id: string; displayName: string; account: string };

/**
 * Ranks properties by how well they match a domain, best first.
 *
 * Only used to put a likely candidate at the top of the list — the operator
 * still chooses. Automatic name matching is exactly what put an empty property
 * on screen once already.
 */
function rankForDomain(properties: Ga4Option[], domain: string) {
  const bare = domain.replace(/^www\./, '').toLowerCase();
  const label = bare.split('.')[0];
  const squash = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');

  return [...properties].sort((a, b) => score(b) - score(a));

  function score(property: Ga4Option) {
    const name = squash(property.displayName);
    if (name === squash(bare)) return 3;
    if (name.includes(label) || label.includes(name)) return 2;
    if (squash(property.account).includes(label)) return 1;
    return 0;
  }
}

const CLIENT_PROVIDER_FIELDS = [
  {
    key: 'ga4PropertyId' as const,
    label: 'GA4 property ID',
    placeholder: '323604980',
    hint: 'Analytics → Admin → Property details. Numeric, not the G- measurement id.',
  },
  {
    key: 'adsCustomerId' as const,
    label: 'Google Ads customer ID',
    placeholder: '1350001149',
    hint: 'The 10-digit account id, dashes optional.',
  },
  {
    key: 'gmbLocationId' as const,
    label: 'Business Profile location ID',
    placeholder: 'optional',
    hint: 'Only needed when the Google account manages several locations.',
  },
  {
    key: 'facebookPageId' as const,
    label: 'Facebook Page',
    placeholder: 'https://www.facebook.com/yourpage or 104857382012345',
    hint: 'The Page link or its ID (Page → About → Page transparency). Its linked Instagram account is found from it.',
  },
  {
    key: 'reportTo' as const,
    label: 'Report email — To',
    placeholder: 'owner@client.com, manager@client.com',
    hint: 'Who receives the monthly PDF. Separate several with a comma or space.',
  },
  {
    key: 'reportCc' as const,
    label: 'Report email — CC',
    placeholder: 'account.manager@kleza.io',
    hint: 'Copied on every report email for this client. Separate several with a comma or space.',
  },
  {
    key: 'reportGreeting' as const,
    label: 'Report email — greeting name',
    placeholder: 'Nikhil',
    hint: 'The email opens “Hi Nikhil,”. Left blank, it opens “Hello,”.',
  },
];

/**
 * Per-client provider account ids.
 *
 * This exists because those ids used to be single environment variables. With
 * one client that was invisible; with three it meant every client rendered the
 * first client's traffic and ad spend under its own name. Each client now
 * carries its own, and a blank field means that panel stays empty for that
 * client rather than borrowing someone else's numbers.
 */
/** The three editable ids, as a comparable string. */
function snapshot(client: Partial<Client>) {
  return CLIENT_PROVIDER_FIELDS.map((field) => (client[field.key] ?? '').toString().trim()).join(
    '\u0000',
  );
}

export function ClientIntegrations({
  clients,
  activeDomain,
  envFallbackActive,
}: {
  clients: Client[];
  activeDomain: string;
  /** True while a single client exists and env vars still supply the defaults. */
  envFallbackActive: boolean;
}) {
  const [rows, setRows] = useState(clients);
  const [saving, setSaving] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState('');
  /*
   * What is actually stored for each client, so a typed-but-unsaved id can be
   * told apart from a saved one.
   *
   * Every field here needs its card's Save button pressed, and the only
   * feedback was the "n of 3 set" badge — which counts the inputs, so typing an
   * id made the row look configured while nothing had been written. An id
   * entered and never saved then reads as a broken dashboard rather than an
   * unfinished form.
   */
  const [stored, setStored] = useState(
    () => new Map(clients.map((client) => [client.id, snapshot(client)])),
  );

  /*
   * Keyword text is held apart from the id fields: it is a multi-line block,
   * not a single value, and the SERP page reads the parsed list rather than
   * this text — so it round-trips through `keywordsToText` on load and is
   * parsed back on save.
   */
  const [keywordText, setKeywordText] = useState(
    () => new Map(clients.map((client) => [client.id, keywordsToText(client.keywords ?? [])])),
  );

  /*
   * Adding a client used to live only in the top-bar switcher, and this panel
   * — the page actually called "Client integrations" — could only edit rows
   * that already existed, telling you to go elsewhere to make one. Somebody
   * setting up a new client is already here, filling in ids; the row they need
   * should start here too.
   */
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDomain, setNewDomain] = useState('');
  const [addPending, setAddPending] = useState(false);

  async function addClient(event: React.FormEvent) {
    event.preventDefault();
    setAddPending(true);
    setError('');
    try {
      const response = await fetch('/api/clients', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: newName, domain: newDomain }),
      });
      const data = (await response.json()) as { error?: string; client?: Client };
      if (!response.ok || !data.client) {
        setError(data.error ?? 'Could not add the client.');
        return;
      }

      const added = data.client;
      // Re-adding an existing domain is a rename server-side, so replace
      // rather than append — otherwise the roster grows a duplicate row that
      // the server does not have.
      setRows((current) =>
        current.some((row) => row.id === added.id)
          ? current.map((row) => (row.id === added.id ? added : row))
          : [...current, added],
      );
      setStored((current) => new Map(current).set(added.id, snapshot(added)));
      setNewName('');
      setNewDomain('');
      setAdding(false);
    } catch {
      setError('Network error — the client was not added.');
    } finally {
      setAddPending(false);
    }
  }

  /** The form and its trigger, shown above the roster and in the empty state. */
  const addBlock = adding ? (
    <Card>
      <form onSubmit={addClient} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-2xs font-medium text-ink-secondary">Client name</span>
            <Input
              value={newName}
              autoFocus
              placeholder="Assured Home Nursing"
              onChange={(event) => setNewName(event.target.value)}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-2xs font-medium text-ink-secondary">Domain</span>
            <Input
              value={newDomain}
              placeholder="example.com"
              autoComplete="off"
              onChange={(event) => setNewDomain(event.target.value)}
            />
          </label>
        </div>
        <p className="text-2xs leading-relaxed text-ink-muted">
          The domain is what every panel is scoped to, so it has to match the property in Search
          Console — no protocol, no trailing slash. Provider ids come next, on the row this creates.
        </p>
        <div className="flex items-center gap-2">
          <Button size="sm" type="submit" icon="plus" loading={addPending}>
            Add client
          </Button>
          <Button
            size="sm"
            variant="secondary"
            type="button"
            onClick={() => {
              setAdding(false);
              setError('');
            }}
          >
            Cancel
          </Button>
        </div>
      </form>
    </Card>
  ) : (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-2xs text-ink-muted">
        {rows.length} client{rows.length === 1 ? '' : 's'} on the roster · switch between them from
        the top bar
      </p>
      <Button size="sm" variant="secondary" icon="plus" onClick={() => setAdding(true)}>
        Add client
      </Button>
    </div>
  );

  /*
   * The GA4 properties the connected Google account can actually see.
   *
   * Typing a numeric property id by hand was the wrong design: the account
   * exposes twenty of them, several with near-identical names, and the id lives
   * in a different product's admin screen. Picking from the real list removes
   * both the lookup and the typo.
   */
  const [ga4Properties, setGa4Properties] = useState<Ga4Option[] | null>(null);
  const [discoveryError, setDiscoveryError] = useState('');

  useEffect(() => {
    let cancelled = false;
    fetch('/api/integrations')
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error('failed'))))
      .then((payload: { ga4?: { error: string | null; properties?: Ga4Option[] } }) => {
        if (cancelled) return;
        if (payload.ga4?.error) {
          setDiscoveryError(payload.ga4.error);
          setGa4Properties([]);
        } else {
          setGa4Properties(payload.ga4?.properties ?? []);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setDiscoveryError('unreachable');
          setGa4Properties([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function edit(id: string, key: string, value: string) {
    setSaved(null);
    setRows((current) =>
      current.map((client) => (client.id === id ? { ...client, [key]: value } : client)),
    );
  }

  async function save(client: Client) {
    setSaving(client.id);
    setError('');
    try {
      const response = await fetch('/api/clients', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          id: client.id,
          ga4PropertyId: client.ga4PropertyId ?? '',
          adsCustomerId: client.adsCustomerId ?? '',
          gmbLocationId: client.gmbLocationId ?? '',
          facebookPageId: client.facebookPageId ?? '',
          reportTo: client.reportTo ?? '',
          reportCc: client.reportCc ?? '',
          reportGreeting: client.reportGreeting ?? '',
          keywordText: keywordText.get(client.id) ?? '',
        }),
      });
      const data = (await response.json()) as { ok?: boolean; error?: string; client?: Client };
      if (!response.ok) {
        setError(data.error ?? 'Could not save.');
      } else {
        // Adopt the server's normalised values — it strips dashes from the Ads
        // id and the "properties/" prefix from GA4, so the field should show
        // what was actually stored.
        if (data.client) {
          setRows((current) =>
            current.map((row) => (row.id === data.client!.id ? data.client! : row)),
          );
        }
        setStored((current) =>
          new Map(current).set(client.id, snapshot(data.client ?? client)),
        );
        if (data.client) {
          setKeywordText((current) =>
            new Map(current).set(client.id, keywordsToText(data.client!.keywords ?? [])),
          );
        }
        setSaved(client.id);
      }
    } catch {
      setError('Network error — could not save.');
    } finally {
      setSaving(null);
    }
  }

  if (rows.length === 0) {
    return (
      <div className="space-y-3">
        <Note tone="neutral" icon="info">
          No clients saved yet. Add the first one here — or from the switcher in the top bar, which
          writes to the same roster.
        </Note>
        {error && (
          <Note tone="critical" icon="alert">
            {error}
          </Note>
        )}
        {addBlock}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {addBlock}

      {envFallbackActive ? (
        <Note tone="neutral" icon="info">
          <span className="font-semibold">One client saved, so environment defaults still apply.</span>{' '}
          <code className="font-mono">GA4_PROPERTY_ID</code> and{' '}
          <code className="font-mono">GOOGLE_ADS_CUSTOMER_ID</code> fill in where a field below is
          blank. Add a second client and those defaults are ignored, because a global id cannot
          belong to two businesses.
        </Note>
      ) : (
        <Note tone="warning" icon="alert">
          <span className="font-semibold">
            Several clients are saved, so environment defaults are ignored.
          </span>{' '}
          Each client shows a provider&rsquo;s data only if its own id is set below. A blank field
          means an empty panel — which is the intended behaviour, because the alternative was
          showing one client&rsquo;s numbers under another&rsquo;s name.
        </Note>
      )}

      {error && (
        <Note tone="critical" icon="alert">
          {error}
        </Note>
      )}

      {discoveryError && (
        <Note tone="warning" icon="alert">
          <span className="font-semibold">Could not list the account&rsquo;s GA4 properties</span> (
          {discoveryError}). Enter property ids by hand below, or reconnect Google in the section
          underneath if the Analytics permission was not granted.
        </Note>
      )}

      {rows.map((client) => {
        const configured = CLIENT_PROVIDER_FIELDS.filter(
          (field) => (client[field.key] ?? '').toString().trim() !== '',
        ).length;
        const currentKeywords = keywordText.get(client.id) ?? '';
        const dirty =
          snapshot(client) !== stored.get(client.id) ||
          currentKeywords !== keywordsToText(client.keywords ?? []);
        const parsedCount = parseKeywordLines(currentKeywords).length;

        return (
          <Card key={client.id}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-2.5">
              <div className="min-w-0">
                <p className="flex items-center gap-2 text-sm font-semibold text-ink">
                  {client.name}
                  {client.domain === activeDomain && (
                    <Badge tone="accent" icon="check">
                      Active
                    </Badge>
                  )}
                </p>
                <p className="mt-0.5 truncate text-2xs text-ink-muted">{client.domain}</p>
              </div>
              <div className="flex items-center gap-2">
                {dirty && <Badge tone="warning">unsaved changes</Badge>}
                <Badge
                  tone={configured === 0 ? 'warning' : 'good'}
                  icon={configured === 0 ? 'alert' : 'check'}
                >
                  {configured} of {CLIENT_PROVIDER_FIELDS.length} set
                </Badge>
              </div>
            </div>

            <div className="grid gap-3 lg:grid-cols-3">
              {CLIENT_PROVIDER_FIELDS.map((field) => {
                const value = (client[field.key] ?? '') as string;

                // GA4 is a pick-list because the account exposes the real
                // properties; the other two have no equivalent listing yet.
                const isGa4 = field.key === 'ga4PropertyId';
                const options = isGa4 && ga4Properties ? rankForDomain(ga4Properties, client.domain) : null;
                const known = options?.some((option) => option.id === value) ?? false;

                return (
                  <label key={field.key} className="block">
                    <span className="mb-1 block text-2xs font-medium text-ink-secondary">
                      {field.label}
                    </span>

                    {isGa4 && options && options.length > 0 ? (
                      <>
                        <Select
                          value={known ? value : ''}
                          onChange={(event) => edit(client.id, field.key, event.target.value)}
                        >
                          <option value="">— not configured —</option>
                          {options.map((option) => (
                            <option key={option.id} value={option.id}>
                              {option.displayName} · {option.account} ({option.id})
                            </option>
                          ))}
                        </Select>
                        {value && !known && (
                          <span className="mt-1 block text-2xs leading-relaxed text-status-warning">
                            Saved id {value} is not in this account&rsquo;s list. Pick one above to
                            replace it.
                          </span>
                        )}
                      </>
                    ) : (
                      <Input
                        value={value}
                        placeholder={field.placeholder}
                        autoComplete="off"
                        onChange={(event) => edit(client.id, field.key, event.target.value)}
                      />
                    )}

                    <span className="mt-1 block text-2xs leading-relaxed text-ink-muted">
                      {isGa4 && ga4Properties === null
                        ? 'Loading the properties on the connected account…'
                        : isGa4 && options && options.length > 0
                          ? `${options.length} properties on the connected account, closest match first.`
                          : field.hint}
                    </span>
                  </label>
                );
              })}
            </div>

            {/* ── Tracked keywords ─────────────────────────────────────
                The list the SERP page checks. One per line as
                `Location | Keyword`; a line with no pipe is a national
                keyword. CSV upload appends rather than replaces, so a big
                list can be built from a spreadsheet without losing edits. */}
            <div className="mt-4 border-t border-hairline pt-3">
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="text-2xs font-medium text-ink-secondary">
                  Tracked keywords{' '}
                  <span className="text-ink-muted">
                    ({parsedCount}
                    {parsedCount >= MAX_TRACKED_KEYWORDS ? ` — max ${MAX_TRACKED_KEYWORDS}` : ''})
                  </span>
                </span>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-2xs font-medium text-accent hover:underline">
                  <Icon name="upload" size={12} />
                  Upload CSV
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={async (event) => {
                      const file = event.target.files?.[0];
                      event.target.value = '';
                      if (!file) return;
                      const text = await file.text();
                      const uploaded = parseKeywordCsv(text);
                      if (uploaded.length === 0) {
                        setError('That CSV had no readable keyword rows.');
                        return;
                      }
                      // Append to what's typed, then re-serialise so duplicates
                      // across the two sources collapse.
                      const merged = parseKeywordLines(
                        `${keywordText.get(client.id) ?? ''}\n${keywordsToText(uploaded)}`,
                      );
                      setKeywordText((current) =>
                        new Map(current).set(client.id, keywordsToText(merged)),
                      );
                      setSaved(null);
                    }}
                  />
                </label>
              </div>
              <Textarea
                value={keywordText.get(client.id) ?? ''}
                onChange={(event) => {
                  const next = event.target.value;
                  setKeywordText((current) => new Map(current).set(client.id, next));
                  setSaved(null);
                }}
                rows={6}
                spellCheck={false}
                placeholder={'Ann Arbor, MI | senior in home care\nhome care services in Detroit'}
                className="font-mono text-2xs"
              />
              <p className="mt-1 text-2xs leading-relaxed text-ink-muted">
                One per line as{' '}
                <code className="font-mono">Location | Keyword</code> — location optional. The SERP
                page checks these; a CSV of <code className="font-mono">location,keyword</code> rows
                uploads too.
              </p>
            </div>

            <div className="mt-3 flex items-center gap-3">
              <Button
                size="sm"
                variant={dirty ? 'primary' : 'secondary'}
                icon={saved === client.id && !dirty ? 'check' : 'copy'}
                loading={saving === client.id}
                onClick={() => save(client)}
              >
                {saved === client.id && !dirty ? 'Saved' : 'Save'}
              </Button>
              <span
                className={cx(
                  'text-2xs',
                  dirty
                    ? 'font-medium text-status-warning'
                    : saved === client.id
                      ? 'text-status-good'
                      : 'text-ink-muted',
                )}
              >
                {dirty ? (
                  'Not stored yet — press Save to apply these ids to this client.'
                ) : saved === client.id ? (
                  <span className="inline-flex items-center gap-1">
                    <Icon name="check" size={11} />
                    Stored — the panels for this client pick it up on the next load
                  </span>
                ) : (
                  'Leave a field blank to leave that provider unconfigured for this client.'
                )}
              </span>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
