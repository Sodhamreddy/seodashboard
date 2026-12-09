'use client';

/**
 * One client's setup at a time: the accounts each data source reads from, who
 * gets the monthly report, and the keywords the SERP Agent checks. Edits are
 * kept per client, so switching clients does not lose unsaved typing.
 */
import { useEffect, useState, type FormEvent } from 'react';
// Type-only: a value import from '@/lib/clients' would pull the file store into the browser bundle.
import type { Client } from '@/lib/clients';
import { keywordsToText, parseKeywordCsv, parseKeywordLines, MAX_TRACKED_KEYWORDS } from '@/lib/keywords-list';

type Ga4Option = { id: string; displayName: string; account: string };
type GbpListing = { id: string; title: string; storeCode: string; address: string; clients: string[] };

/** The saved "123, 456" list as ids. */
const listingIds = (value: string) => value.split(/[\s,;]+/).filter(Boolean);

type PlaceMatch = { id: string; name: string; address: string };

/**
 * Google reviews: the client's Google Maps listings, found by name. Its own
 * component so the search starts fresh for each client.
 */
function PlaceFinder({ value, onChange }: { value: string; onChange: (next: string) => void }) {
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState<PlaceMatch[] | null>(null);
  const [problem, setProblem] = useState('');
  const [names, setNames] = useState<Record<string, string>>({});
  const ids = listingIds(value);

  async function find() {
    setBusy(true);
    setProblem('');
    const response = await fetch(`/api/places/search?q=${encodeURIComponent(query)}`).catch(() => null);
    const data = (await response?.json().catch(() => null)) as { places?: PlaceMatch[]; error?: string } | null;
    setBusy(false);
    if (!response?.ok || !data?.places) {
      setFound(null);
      setProblem(data?.error ?? 'The search did not answer. Try again.');
      return;
    }
    setFound(data.places);
    if (!data.places.length) setProblem('No Google listing matches. Try the name as it appears on Google Maps, with the city.');
  }

  return (
    <div className="fld set-listings">
      <span>Google reviews</span>
      <input type="text" value={value} placeholder="Found with the search below" autoComplete="off" aria-label="Google place IDs" onChange={(e) => onChange(e.target.value)} />
      {ids.length > 0 && (
        <span className="hint">
          {ids.map((id) => names[id] ?? id).join(' · ')}
        </span>
      )}
      <div className="set-find">
        <input
          type="search"
          value={query}
          placeholder="Business name and city, e.g. Assured Home Nursing Birmingham"
          aria-label="Find the listing on Google"
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (query.trim().length >= 3 && !busy) void find();
            }
          }}
        />
        <button className="btn sm" type="button" disabled={busy || query.trim().length < 3} onClick={() => void find()}>
          {busy ? 'Searching…' : 'Find on Google'}
        </button>
      </div>
      {problem && <span className="hint warn">{problem}</span>}
      {found && found.length > 0 && (
        <div className="set-found">
          {found.map((p) => {
            const added = ids.includes(p.id);
            return (
              <div key={p.id} className="set-listing">
                <span>
                  <b>{p.name}</b>
                  {p.address && <small>{p.address}</small>}
                </span>
                <button
                  className="btn sm"
                  type="button"
                  onClick={() => {
                    setNames((current) => ({ ...current, [p.id]: p.name }));
                    onChange((added ? ids.filter((id) => id !== p.id) : [...ids, p.id]).join(', '));
                  }}
                >
                  {added ? 'Remove' : 'Add'}
                </button>
              </div>
            );
          })}
        </div>
      )}
      <span className="hint">
        Shows each listing’s star rating, review count and up to 5 of its reviews on Google Business Profile → Reviews, until Business Profile access brings every review.
      </span>
    </div>
  );
}

/** The editable fields, as the form holds them. */
type Draft = {
  name: string;
  ga4PropertyId: string;
  adsCustomerId: string;
  facebookPageId: string;
  gmbLocationId: string;
  placeIds: string;
  reportTo: string;
  reportCc: string;
  reportGreeting: string;
  keywordText: string;
};

const draftOf = (client: Client): Draft => ({
  name: client.name,
  ga4PropertyId: client.ga4PropertyId ?? '',
  adsCustomerId: client.adsCustomerId ?? '',
  facebookPageId: client.facebookPageId ?? '',
  gmbLocationId: client.gmbLocationId ?? '',
  placeIds: client.placeIds ?? '',
  reportTo: client.reportTo ?? '',
  reportCc: client.reportCc ?? '',
  reportGreeting: client.reportGreeting ?? '',
  keywordText: keywordsToText(client.keywords ?? []),
});

const same = (a: Draft, b: Draft) => (Object.keys(a) as (keyof Draft)[]).every((key) => a[key].trim() === b[key].trim());

/** Properties ordered by how well their name matches the domain, best first. The operator still chooses. */
function rankForDomain(properties: Ga4Option[], domain: string) {
  const bare = domain.replace(/^www\./, '').toLowerCase();
  const label = bare.split('.')[0];
  const squash = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');
  const score = (property: Ga4Option) => {
    const name = squash(property.displayName);
    if (name === squash(bare)) return 3;
    if (name.includes(label) || label.includes(name)) return 2;
    if (squash(property.account).includes(label)) return 1;
    return 0;
  };
  return [...properties].sort((a, b) => score(b) - score(a));
}

const GA4_LIST_PROBLEM: Record<string, string> = {
  'not-connected': 'Connect the Google account below to pick from its properties. Until then, type the property number.',
  'scope-missing': 'Reconnect the Google account below and allow Google Analytics to pick from its properties.',
  'api-disabled': 'Google Analytics is not enabled for this app yet, so the properties cannot be listed. Type the property number.',
};

/** The Search Console property that serves this domain, if the connected account has one. */
function searchConsoleFor(domain: string, properties: string[]) {
  const bare = domain.replace(/^www\./, '').toLowerCase();
  return (
    properties.find((p) => p === `sc-domain:${bare}`) ??
    properties.find((p) => p.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/$/, '') === bare) ??
    null
  );
}

export function ClientSetup({ clients: initial, selected: initialSelected }: { clients: Client[]; selected: string }) {
  const [clients, setClients] = useState(initial);
  const [selectedId, setSelectedId] = useState(
    () => initial.find((c) => c.domain === initialSelected)?.id ?? initial[0]?.id ?? '',
  );
  /** What is stored, per client id, so a typed-but-unsaved change is told apart from a saved one. */
  const [stored, setStored] = useState(() => new Map(initial.map((c) => [c.id, draftOf(c)])));
  const [drafts, setDrafts] = useState(() => new Map(initial.map((c) => [c.id, draftOf(c)])));
  const [saving, setSaving] = useState(false);
  const [savedId, setSavedId] = useState('');
  const [error, setError] = useState('');

  const [ga4, setGa4] = useState<Ga4Option[] | null>(null);
  const [ga4Problem, setGa4Problem] = useState('');
  const [gscProperties, setGscProperties] = useState<string[] | null>(null);
  const [gbp, setGbp] = useState<{ error: string | null; listings: GbpListing[] } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/integrations')
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error('failed'))))
      .then((payload: { ga4?: { error: string | null; properties?: Ga4Option[] }; gsc?: string[]; gbp?: { error: string | null; listings: GbpListing[] } }) => {
        if (cancelled) return;
        setGa4(payload.ga4?.properties ?? []);
        setGa4Problem(payload.ga4?.error ?? '');
        setGscProperties(payload.gsc ?? []);
        setGbp(payload.gbp ?? { error: null, listings: [] });
      })
      .catch(() => {
        if (cancelled) return;
        setGa4([]);
        setGa4Problem('error');
        setGscProperties([]);
        setGbp({ error: null, listings: [] });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  /* ── Add client ─────────────────────────────────────────────────── */
  const [adding, setAdding] = useState(initial.length === 0);
  const [newName, setNewName] = useState('');
  const [newDomain, setNewDomain] = useState('');
  const [addPending, setAddPending] = useState(false);

  async function addClient(event: FormEvent) {
    event.preventDefault();
    setAddPending(true);
    setError('');
    const response = await fetch('/api/clients', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: newName, domain: newDomain }),
    }).catch(() => null);
    const data = (await response?.json().catch(() => null)) as { error?: string; client?: Client } | null;
    setAddPending(false);
    if (!response?.ok || !data?.client) {
      setError(data?.error ?? 'Could not add the client. Check the connection and try again.');
      return;
    }
    const added = data.client;
    // Adding a domain that exists renames it on the server, so replace rather than append.
    setClients((current) => (current.some((c) => c.id === added.id) ? current.map((c) => (c.id === added.id ? added : c)) : [...current, added]));
    setStored((current) => new Map(current).set(added.id, draftOf(added)));
    setDrafts((current) => new Map(current).set(added.id, draftOf(added)));
    choose(added.id, added.domain);
    setNewName('');
    setNewDomain('');
    setAdding(false);
  }

  function choose(id: string, domain: string) {
    setSelectedId(id);
    setSavedId('');
    setError('');
    // Keep the choice in the address, so a link or a reload opens the same client.
    const url = new URL(window.location.href);
    url.searchParams.set('client', domain);
    url.searchParams.delete('google');
    window.history.replaceState(null, '', url);
  }

  const client = clients.find((c) => c.id === selectedId);
  const draft = client ? drafts.get(client.id) ?? draftOf(client) : null;
  const dirtyIds = new Set(clients.filter((c) => !same(drafts.get(c.id) ?? draftOf(c), stored.get(c.id) ?? draftOf(c))).map((c) => c.id));

  function edit(key: keyof Draft, value: string) {
    if (!client || !draft) return;
    setSavedId('');
    setDrafts((current) => new Map(current).set(client.id, { ...draft, [key]: value }));
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!client || !draft) return;
    setSaving(true);
    setError('');
    const send = (body: Record<string, string>) =>
      fetch('/api/clients', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: client.id, ...body }) })
        .then(async (response) => ({ ok: response.ok, data: (await response.json().catch(() => ({}))) as { error?: string; client?: Client } }))
        .catch(() => ({ ok: false, data: { error: 'Network error. Nothing was saved.' } as { error?: string; client?: Client } }));

    // A rename and a setup change are separate requests on the server.
    if (draft.name.trim() !== client.name) {
      const renamed = await send({ name: draft.name.trim() });
      if (!renamed.ok) {
        setSaving(false);
        setError(renamed.data.error ?? 'Could not rename the client.');
        return;
      }
    }
    const result = await send({
      ga4PropertyId: draft.ga4PropertyId,
      adsCustomerId: draft.adsCustomerId,
      facebookPageId: draft.facebookPageId,
      gmbLocationId: draft.gmbLocationId,
      placeIds: draft.placeIds,
      reportTo: draft.reportTo,
      reportCc: draft.reportCc,
      reportGreeting: draft.reportGreeting,
      keywordText: draft.keywordText,
    });
    setSaving(false);
    if (!result.ok || !result.data.client) {
      setError(result.data.error ?? 'Could not save. Try again.');
      return;
    }
    // Adopt what the server stored: it strips dashes from the Ads ID and tidies the keyword list.
    const saved = result.data.client;
    setClients((current) => current.map((c) => (c.id === saved.id ? saved : c)));
    setStored((current) => new Map(current).set(saved.id, draftOf(saved)));
    setDrafts((current) => new Map(current).set(saved.id, draftOf(saved)));
    setSavedId(saved.id);
  }

  async function uploadCsv(file: File) {
    if (!draft) return;
    const uploaded = parseKeywordCsv(await file.text());
    if (!uploaded.length) {
      setError('That CSV has no rows with a keyword in them.');
      return;
    }
    // Added to what is typed, then rewritten so duplicates collapse.
    const merged = parseKeywordLines(`${draft.keywordText}\n${keywordsToText(uploaded)}`);
    edit('keywordText', keywordsToText(merged));
  }

  /* ── Render ─────────────────────────────────────────────────────── */
  const addForm = adding && (
    <form className="set-add" onSubmit={addClient}>
      <label className="fld">
        Client name
        <input type="text" value={newName} autoFocus placeholder="e.g. Assured Home Nursing" onChange={(e) => setNewName(e.target.value)} />
      </label>
      <label className="fld">
        Website
        <input type="text" value={newDomain} placeholder="e.g. example.com" autoComplete="off" onChange={(e) => setNewDomain(e.target.value)} />
      </label>
      <button className="btn primary" type="submit" disabled={addPending || !newName.trim() || !newDomain.trim()}>
        {addPending ? 'Adding…' : 'Add client'}
      </button>
      {clients.length > 0 && (
        <button className="btn" type="button" onClick={() => setAdding(false)}>
          Cancel
        </button>
      )}
      <p className="foot-note" style={{ flexBasis: '100%', margin: 0 }}>
        The website must match the one in Search Console, without https:// or a trailing slash.
      </p>
    </form>
  );

  const options = ga4 ? rankForDomain(ga4, client?.domain ?? '') : [];
  const ga4Known = !!draft && options.some((o) => o.id === draft.ga4PropertyId);
  const gsc = client && gscProperties ? searchConsoleFor(client.domain, gscProperties) : null;
  const keywordCount = draft ? parseKeywordLines(draft.keywordText).length : 0;
  const dirty = !!client && dirtyIds.has(client.id);

  return (
    <section className="card">
      <div className="card-h">
        <div>
          <h3>Client setup</h3>
          <div className="card-sub">Pick a client to set its data sources, monthly report email and tracked keywords.</div>
        </div>
        {!adding && (
          <button className="btn sm" type="button" onClick={() => setAdding(true)}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            Add client
          </button>
        )}
      </div>

      {addForm}
      {error && <div className="set-notice bad" role="alert" style={{ marginBottom: 12 }}>{error}</div>}

      {clients.length > 0 && (
        <div className="set-pick" role="tablist" aria-label="Client">
          {clients.map((c) => (
            <button key={c.id} type="button" role="tab" className="set-client" aria-selected={c.id === selectedId} onClick={() => choose(c.id, c.domain)}>
              <b>
                {c.name}
                {dirtyIds.has(c.id) && <span className="unsaved" title="Unsaved changes" />}
              </b>
              <small>{c.domain}</small>
            </button>
          ))}
        </div>
      )}

      {client && draft && (
        <form onSubmit={save} key={client.id}>
          <div className="set-sec">
            <h4>Client</h4>
            <div className="set-fields">
              <label className="fld">
                Client name
                <input type="text" value={draft.name} onChange={(e) => edit('name', e.target.value)} />
                <span className="hint">Shown on every screen and in the report.</span>
              </label>
              <div className="fld">
                Website
                <input type="text" value={client.domain} readOnly aria-readonly="true" style={{ background: '#F8FAFC', color: '#475569' }} />
                <span className="hint">
                  {gscProperties === null
                    ? 'Checking Search Console…'
                    : gsc
                      ? `Search Console: found on the connected Google account (${gsc}).`
                      : 'Search Console: the connected Google account has no property for this website.'}
                </span>
              </div>
            </div>
          </div>

          <div className="set-sec">
            <h4>Data sources</h4>
            <p>Each screen reads only this client’s own accounts. A blank field shows “Not connected” rather than another client’s figures.</p>
            <div className="set-fields">
              <label className="fld">
                Google Analytics property
                {options.length > 0 ? (
                  <select value={ga4Known ? draft.ga4PropertyId : ''} onChange={(e) => edit('ga4PropertyId', e.target.value)}>
                    <option value="">Not connected</option>
                    {options.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.displayName} · {o.account} ({o.id})
                      </option>
                    ))}
                  </select>
                ) : (
                  <input type="text" value={draft.ga4PropertyId} placeholder="e.g. 123456789" autoComplete="off" onChange={(e) => edit('ga4PropertyId', e.target.value)} />
                )}
                <span className={draft.ga4PropertyId && options.length > 0 && !ga4Known ? 'hint warn' : 'hint'}>
                  {ga4 === null
                    ? 'Loading the properties on the connected Google account…'
                    : draft.ga4PropertyId && options.length > 0 && !ga4Known
                      ? `The saved property ${draft.ga4PropertyId} is not on the connected Google account. Pick one above.`
                      : options.length > 0
                        ? `${options.length} properties on the connected Google account, closest match first.`
                        : GA4_LIST_PROBLEM[ga4Problem] ?? 'In Google Analytics: Admin → Property details. The number, not the G- tag.'}
                </span>
              </label>

              <label className="fld">
                Google Ads account ID
                <input type="text" value={draft.adsCustomerId} placeholder="e.g. 123-456-7890" autoComplete="off" onChange={(e) => edit('adsCustomerId', e.target.value)} />
                <span className="hint">The 10-digit number at the top of Google Ads.</span>
              </label>

              <label className="fld">
                Facebook Page
                <input type="text" value={draft.facebookPageId} placeholder="Page link or Page ID" autoComplete="off" onChange={(e) => edit('facebookPageId', e.target.value)} />
                <span className="hint">The Instagram account linked to the Page is found from it.</span>
              </label>

              {gbp && gbp.listings.length > 0 ? (
                <fieldset className="fld set-listings">
                  <legend>Business Profile listings</legend>
                  {gbp.listings.map((l) => {
                    const ticked = listingIds(draft.gmbLocationId).includes(l.id);
                    const elsewhere = l.clients.filter((domain) => domain !== client.domain);
                    return (
                      <label key={l.id} className="set-listing">
                        <input
                          type="checkbox"
                          checked={ticked}
                          onChange={() => {
                            const ids = listingIds(draft.gmbLocationId);
                            edit('gmbLocationId', (ticked ? ids.filter((id) => id !== l.id) : [...ids, l.id]).join(', '));
                          }}
                        />
                        <span>
                          <b>{l.title}</b>
                          {l.storeCode && <span className="muted"> · {l.storeCode}</span>}
                          {l.address && <small>{l.address}</small>}
                          {elsewhere.length > 0 && <small className="set-listing-on">Saved on {elsewhere.join(', ')}</small>}
                        </span>
                      </label>
                    );
                  })}
                  {(() => {
                    const unknown = listingIds(draft.gmbLocationId).filter((id) => !gbp.listings.some((l) => l.id === id));
                    return unknown.length ? (
                      <span className="hint warn">
                        Saved but not on the connected Google account: {unknown.join(', ')}.{' '}
                        <button type="button" className="linkish" onClick={() => edit('gmbLocationId', listingIds(draft.gmbLocationId).filter((id) => !unknown.includes(id)).join(', '))}>
                          Remove {unknown.length === 1 ? 'it' : 'them'}
                        </button>
                      </span>
                    ) : null;
                  })()}
                  <span className="hint">Tick each of this client’s listings. Calls, website visits, directions and views add them up; reviews come from the first ticked.</span>
                </fieldset>
              ) : (
                <label className="fld set-listings">
                  Business Profile IDs
                  <input type="text" value={draft.gmbLocationId} placeholder="e.g. 12345678901234567890" autoComplete="off" onChange={(e) => edit('gmbLocationId', e.target.value)} />
                  <span className="hint">
                    {gbp === null
                      ? 'Loading the listings on the connected Google account…'
                      : 'Once Google approves Business Profile access, this client’s listings are ticked here. Until then: each listing’s Business Profile ID (Business Profile settings → Advanced settings, not the store code), separated by commas.'}
                  </span>
                </label>
              )}

              <PlaceFinder key={client.id} value={draft.placeIds} onChange={(next) => edit('placeIds', next)} />
            </div>
          </div>

          <div className="set-sec">
            <h4>Monthly report email</h4>
            <p>Used when the report is emailed from Reports. Separate several addresses with a comma.</p>
            <div className="set-fields">
              <label className="fld">
                To
                <input type="text" value={draft.reportTo} placeholder="owner@client.com" autoComplete="off" onChange={(e) => edit('reportTo', e.target.value)} />
              </label>
              <label className="fld">
                CC
                <input type="text" value={draft.reportCc} placeholder="manager@kleza.io" autoComplete="off" onChange={(e) => edit('reportCc', e.target.value)} />
              </label>
              <label className="fld">
                Greeting name
                <input type="text" value={draft.reportGreeting} placeholder="First name" autoComplete="off" onChange={(e) => edit('reportGreeting', e.target.value)} />
                <span className="hint">With a name the email opens “Hi {draft.reportGreeting.trim() || 'name'},”. Blank opens “Hello,”.</span>
              </label>
            </div>
          </div>

          <div className="set-sec">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
              <h4>
                Tracked keywords{' '}
                <span className="muted" style={{ fontWeight: 500, fontSize: 13 }}>
                  {keywordCount}
                  {keywordCount >= MAX_TRACKED_KEYWORDS ? ` · ${MAX_TRACKED_KEYWORDS} is the most` : ''}
                </span>
              </h4>
              <label className="btn sm" style={{ cursor: 'pointer' }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 16V4M7 9l5-5 5 5M5 20h14" />
                </svg>
                Upload CSV
                <input
                  type="file"
                  accept=".csv,text/csv"
                  hidden
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) void uploadCsv(file);
                  }}
                />
              </label>
            </div>
            <p>
              The SERP Agent checks these on Google. One per line as <b>Location | Keyword</b>; the location is optional. A CSV of
              location, keyword rows adds to the list.
            </p>
            <textarea
              className="set-kw"
              aria-label="Tracked keywords"
              value={draft.keywordText}
              rows={7}
              spellCheck={false}
              placeholder={'Ann Arbor, MI | senior in home care\nhome care services in Detroit'}
              onChange={(e) => edit('keywordText', e.target.value)}
            />
          </div>

          <div className="set-save">
            <button className="btn primary" type="submit" disabled={saving || !dirty}>
              {saving ? 'Saving…' : 'Save changes'}
            </button>
            {dirty ? (
              <>
                <button className="btn" type="button" disabled={saving} onClick={() => setDrafts((current) => new Map(current).set(client.id, stored.get(client.id) ?? draftOf(client)))}>
                  Discard
                </button>
                <span className="foot-note" style={{ color: '#92400E' }}>
                  Unsaved changes for {client.name}.
                </span>
              </>
            ) : savedId === client.id ? (
              <span className="foot-note good">Saved. Every screen uses it from the next load.</span>
            ) : null}
          </div>
        </form>
      )}
    </section>
  );
}
