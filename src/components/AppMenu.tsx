import { useEffect, useState, type ReactNode } from 'react';
import type { Display, MenuPlace, ScreenChrome } from '../display';
import { resolveItemsGroupByCategory, resolveListSort, resolveListsEditSort, resolveMapView } from '../display';
import { NOT_HERE, menuFlags, sectionOn, type MenuSection } from './appMenu';
import { DisplayToggles, MapViewToggle } from './DisplayToggles';
import { Icon, type IconName } from './Icon';

const PLACES: { id: MenuPlace; label: string; icon: IconName }[] = [
  { id: 'lists', label: 'Lists', icon: 'list-checks' },
  { id: 'shop', label: 'Shop', icon: 'shopping-cart' },
  { id: 'items', label: 'Items', icon: 'tag' },
  { id: 'stores', label: 'Stores', icon: 'store' },
];

const PLACE_LABEL: Record<MenuPlace, string> = { shop: 'Shop', lists: 'Lists', items: 'Items', stores: 'Stores' };

export interface MenuList {
  id: string;
  name: string;
  count: number;
  shared?: boolean;
}

export interface MenuStore {
  id: string;
  name: string;
}

/**
 * One menu for navigation and the options that used to live in pull-downs.
 * Sections that do not apply on this screen stay visible and do not open.
 */
export function AppMenu({
  place, editingMap, open, onOpenChange, onNavigate,
  stores, storeId, onPickStore, onNewStore, onEditMap,
  lists, listId, listName, onPickList, onCreateList, onRenameList, onDeleteList, onImportList, canDeleteList,
  tripListIds, onTripLists,
  display, setDisplay,
  onShareList, onShareMap, householdName, onHousehold,
  alsoOnList, onAlsoOnList, selecting, onSelecting, onManageCategories,
  onForget, onHelp,
}: {
  place: MenuPlace;
  editingMap: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNavigate: (place: MenuPlace) => void;
  stores: MenuStore[];
  storeId: string;
  onPickStore: (id: string) => void;
  onNewStore: () => void;
  onEditMap: () => void;
  lists: MenuList[];
  listId: string;
  listName: string;
  onPickList: (id: string) => void;
  onCreateList: (name: string) => void;
  onRenameList: (name: string) => void;
  onDeleteList: () => void;
  onImportList: () => void;
  canDeleteList: boolean;
  tripListIds: string[];
  onTripLists: (ids: string[]) => void;
  display: Display;
  setDisplay: (fn: (d: Display) => Display) => void;
  onShareList: () => void;
  onShareMap: () => void;
  householdName?: string;
  onHousehold: () => void;
  alsoOnList: boolean;
  onAlsoOnList: (on: boolean) => void;
  selecting: boolean;
  onSelecting: (on: boolean) => void;
  onManageCategories: () => void;
  onForget: () => void;
  onHelp: () => void;
}) {
  const [section, setSection] = useState<MenuSection | null>(null);
  const [newName, setNewName] = useState('');
  const [rename, setRename] = useState(listName);
  const [sureDelete, setSureDelete] = useState(false);
  const [sureForget, setSureForget] = useState(false);
  const flags = menuFlags(place, editingMap);
  const storeName = stores.find((s) => s.id === storeId)?.name ?? 'Store';
  const label = editingMap ? 'Edit map' : PLACE_LABEL[place];

  useEffect(() => { if (!open) setSection(null); }, [open]);

  useEffect(() => {
    if (!open) return;
    setRename(listName);
    setSureDelete(false);
    setSureForget(false);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onOpenChange(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, listName, onOpenChange]);

  function toggle(id: MenuSection) {
    if (!sectionOn(flags, id)) return;
    setSection((cur) => (cur === id ? null : id));
  }

  function go(id: MenuPlace) {
    onOpenChange(false);
    onNavigate(id);
  }

  function setChrome(key: keyof ScreenChrome, value: boolean) {
    setDisplay((d) => ({ ...d, chrome: { ...d.chrome, [place]: { ...d.chrome?.[place], [key]: value } } }));
  }

  const chrome = {
    storeName: display.chrome?.[place]?.storeName ?? true,
    listName: display.chrome?.[place]?.listName ?? true,
    search: display.chrome?.[place]?.search ?? true,
    buyAgain: display.chrome?.[place]?.buyAgain ?? true,
    sortBar: display.chrome?.[place]?.sortBar ?? true,
  };
  const mapOn = resolveMapView(display) !== 'off';
  const taken = (n: string) => lists.some((l) => l.name.trim().toLowerCase() === n.trim().toLowerCase());

  return (
    <>
      {open && <button type="button" className="app-menu-scrim" aria-label="Close menu" onClick={() => onOpenChange(false)} />}
      {open && (
        <div className="app-menu-sheet" role="dialog" aria-label="Menu">
          <div className="app-nav" role="tablist" aria-label="Go to">
            {PLACES.map((p) => (
              <button
                key={p.id}
                type="button"
                role="tab"
                aria-selected={place === p.id && !editingMap}
                className={place === p.id && !editingMap ? 'on' : ''}
                onClick={() => go(p.id)}
              >
                <Icon name={p.icon} />
                <span>{p.label}</span>
              </button>
            ))}
          </div>
          <div className="app-menu-body">
            <Section id="store" title="Store" value={storeName} open={section === 'store'} enabled onToggle={toggle}>
              <div className="app-choices" role="radiogroup" aria-label="Store">
                {stores.map((s) => (
                  <button key={s.id} type="button" role="radio" aria-checked={s.id === storeId} className={`app-choice${s.id === storeId ? ' on' : ''}`} onClick={() => onPickStore(s.id)}>
                    {s.id === storeId && <Icon name="check" />}
                    <span>{s.name}</span>
                  </button>
                ))}
              </div>
              <button type="button" className="menu-row" onClick={() => { onOpenChange(false); onNewStore(); }}>
                <Icon name="plus" /><span>New store</span>
              </button>
              {flags.editMap ? (
                <button type="button" className="menu-row" onClick={() => { onOpenChange(false); onEditMap(); }}>
                  <Icon name="map" /><span>{editingMap ? 'Editing the map' : 'Edit map'}</span>
                </button>
              ) : (
                <Locked label="Edit map" />
              )}
            </Section>

            <Section id="list" title="List" value={flags.list ? listName : NOT_HERE} open={section === 'list'} enabled={flags.list} onToggle={toggle}>
              <div className="app-choices" role="radiogroup" aria-label="List">
                {lists.map((l) => (
                  <button key={l.id} type="button" role="radio" aria-checked={l.id === listId} className={`app-choice${l.id === listId ? ' on' : ''}`} onClick={() => onPickList(l.id)}>
                    {l.id === listId && <Icon name="check" />}
                    <span>{l.name}{l.shared ? ' · shared' : ''}</span>
                    <span className="muted small">{l.count ? `${l.count} to buy` : 'Empty'}</span>
                  </button>
                ))}
              </div>
              <form className="app-inline" onSubmit={(e) => {
                e.preventDefault();
                const n = newName.trim();
                if (!n || taken(n)) return;
                onCreateList(n);
                setNewName('');
              }}>
                <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="New list" aria-label="New list name" />
                <button type="submit" className="btn" disabled={!newName.trim() || taken(newName)}>Create</button>
              </form>
              {newName.trim() && taken(newName) && <p className="muted small">You already have a list with that name.</p>}
              <form className="app-inline" onSubmit={(e) => { e.preventDefault(); if (rename.trim()) onRenameList(rename.trim()); }}>
                <input value={rename} onChange={(e) => setRename(e.target.value)} aria-label="Rename list" />
                <button type="submit" className="btn" disabled={!rename.trim()}>Rename</button>
              </form>
              {flags.listTools && (
                <>
                  <button type="button" className="menu-row" onClick={() => { onOpenChange(false); onImportList(); }}>
                    <Icon name="folder-plus" /><span>Import</span>
                  </button>
                  {sureDelete ? (
                    <div className="danger-confirm">
                      <p className="small">Delete “{listName}”?</p>
                      <div className="row-btns">
                        <button type="button" className="btn" onClick={() => setSureDelete(false)}>Keep</button>
                        <button type="button" className="btn danger-solid" onClick={() => { setSureDelete(false); onDeleteList(); }}>Delete</button>
                      </div>
                    </div>
                  ) : (
                    <button type="button" className="link danger-link" disabled={!canDeleteList} onClick={() => setSureDelete(true)}>
                      <Icon name="trash-2" /> Delete this list
                    </button>
                  )}
                </>
              )}
              {flags.tripLists && lists.filter((l) => l.id !== listId).length > 0 && (
                <div className="trip-include in-header">
                  <p className="menu-section">Also on this trip</p>
                  <ul className="trip-include-list">
                    {lists.filter((l) => l.id !== listId).map((l) => {
                      const on = tripListIds.includes(l.id);
                      return (
                        <li key={l.id}>
                          <label className="also-shop">
                            <input
                              type="checkbox"
                              checked={on}
                              aria-label={`Include ${l.name} on this trip`}
                              onChange={(e) => {
                                const next = e.target.checked
                                  ? [...tripListIds.filter((x) => x !== l.id), l.id]
                                  : tripListIds.filter((x) => x !== l.id);
                                onTripLists(next);
                              }}
                            />
                            <span>{l.name}</span>
                            <span className="muted small">{l.count ? `${l.count} to buy` : 'Empty'}</span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </Section>

            <Section id="view" title="View" value={viewValue(flags, chrome, mapOn)} open={section === 'view'} enabled={sectionOn(flags, 'view')} onToggle={toggle}>
              {flags.map ? <MapViewToggle display={display} setDisplay={setDisplay} /> : <Locked label="Show map" />}
              {flags.storeName ? <Flag on={chrome.storeName} label="Show store name" set={(v) => setChrome('storeName', v)} /> : <Locked label="Show store name" />}
              {flags.listName ? <Flag on={chrome.listName} label="Show list name" set={(v) => setChrome('listName', v)} /> : <Locked label="Show list name" />}
              {flags.search ? <Flag on={chrome.search} label="Show search and add" set={(v) => setChrome('search', v)} /> : <Locked label="Show search and add" />}
              {flags.buyAgain ? <Flag on={chrome.buyAgain} label="Show buy again" set={(v) => setChrome('buyAgain', v)} /> : <Locked label="Show buy again" />}
              {flags.sortBar ? <Flag on={chrome.sortBar} label="Show sort bar" set={(v) => setChrome('sortBar', v)} /> : <Locked label="Show sort bar" />}
              {flags.rows ? (
                <>
                  <p className="menu-section">On each row</p>
                  <DisplayToggles
                    display={display}
                    setDisplay={setDisplay}
                    show={['listCategories', 'listQty', 'listPrice', 'listLocation', 'listGroupByCategory', 'listColors', 'listIcons', 'mapColors', 'mapIcons']}
                    offByDefault={['listPrice', 'listGroupByCategory']}
                  />
                </>
              ) : flags.listIcons ? (
                <Flag
                  on={display.listIcons ?? true}
                  label="Icons in list"
                  set={(v) => setDisplay((d) => ({ ...d, listIcons: v }))}
                />
              ) : (
                <Locked label="On each row" />
              )}
            </Section>

            <Section id="sort" title="Sort" value={flags.sort ? sortValue(place, display) : NOT_HERE} open={section === 'sort'} enabled={flags.sort} onToggle={toggle}>
              {place === 'shop' && (
                <Choices
                  name="Sort"
                  value={resolveListSort(display)}
                  options={[
                    { id: 'nearest', label: 'Nearest' },
                    { id: 'category', label: 'Category' },
                    { id: 'alpha', label: 'A–Z' },
                  ]}
                  onPick={(id) => setDisplay((d) => ({ ...d, listSort: id as Display['listSort'] }))}
                />
              )}
              {place === 'lists' && (
                <>
                  <Choices
                    name="Sort"
                    value={resolveListsEditSort(display)}
                    options={[
                      { id: 'entry', label: 'Added' },
                      { id: 'category', label: 'Category' },
                      { id: 'alpha', label: 'A–Z' },
                      { id: 'walk', label: 'Walk' },
                    ]}
                    onPick={(id) => setDisplay((d) => ({ ...d, listsEditSort: id as Display['listsEditSort'] }))}
                  />
                  {resolveListsEditSort(display) === 'walk' && (
                    <label className="walk-store">
                      <span className="muted small">Walk</span>
                      <select
                        aria-label="Store for walking order"
                        value={stores.some((s) => s.id === display.listsWalkStore) ? display.listsWalkStore : storeId}
                        onChange={(e) => setDisplay((d) => ({ ...d, listsWalkStore: e.target.value }))}
                      >
                        {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </select>
                    </label>
                  )}
                </>
              )}
              {place === 'items' && (
                <Choices
                  name="Sort"
                  value={resolveItemsGroupByCategory(display) ? 'grouped' : 'alpha'}
                  options={[
                    { id: 'grouped', label: 'By category' },
                    { id: 'alpha', label: 'A–Z' },
                  ]}
                  onPick={(id) => setDisplay((d) => ({ ...d, itemsGroupByCategory: id === 'grouped', itemsSort: id === 'grouped' ? 'category' : 'alpha' }))}
                />
              )}
            </Section>

            <Section id="share" title="Share" value={shareValue(flags)} open={section === 'share'} enabled={sectionOn(flags, 'share')} onToggle={toggle}>
              {flags.shareList ? (
                <button type="button" className="menu-row" onClick={() => { onOpenChange(false); onShareList(); }}>
                  <Icon name="share-2" /><span>Share this list</span>
                </button>
              ) : (
                <Locked label="Share this list" />
              )}
              {flags.shareMap ? (
                <button type="button" className="menu-row" onClick={() => { onOpenChange(false); onShareMap(); }}>
                  <Icon name="map" /><span>Share this map</span>
                </button>
              ) : (
                <Locked label="Share this map" />
              )}
              {householdName && (flags.shareList || flags.shareMap) && (
                <button type="button" className="menu-row" onClick={() => { onOpenChange(false); onHousehold(); }}>
                  <Icon name="users" /><span>{householdName}</span>
                </button>
              )}
            </Section>

            <Section id="items" title="Items" value={flags.items ? (alsoOnList ? `Adding to ${listName}` : 'Browse') : NOT_HERE} open={section === 'items'} enabled={flags.items} onToggle={toggle}>
              <Flag on={alsoOnList} label={`Add to “${listName}”`} set={onAlsoOnList} />
              <button type="button" className="menu-row" onClick={() => onSelecting(!selecting)}>
                <Icon name="square-check-big" /><span>{selecting ? 'Stop selecting' : 'Select items'}</span>
              </button>
              <button type="button" className="menu-row" onClick={() => { onOpenChange(false); onManageCategories(); }}>
                <Icon name="tag" /><span>Manage categories</span>
              </button>
            </Section>

            {flags.forget && (
              <div className="danger-zone">
                {sureForget ? (
                  <div className="danger-confirm">
                    <p className="small">Forget where everything on this list is at {storeName}? Items will ask for their place again.</p>
                    <div className="row-btns">
                      <button type="button" className="btn" onClick={() => setSureForget(false)}>Cancel</button>
                      <button type="button" className="btn danger-solid" onClick={() => { setSureForget(false); onOpenChange(false); onForget(); }}>Forget all</button>
                    </div>
                  </div>
                ) : (
                  <button type="button" className="link danger-link" onClick={() => setSureForget(true)}>
                    <Icon name="trash-2" /> Forget where items are at this store
                  </button>
                )}
              </div>
            )}

            <button type="button" className="menu-row" onClick={() => { onOpenChange(false); onHelp(); }}>
              <Icon name="circle-help" /><span>Help</span>
            </button>
          </div>
        </div>
      )}
      <div className="app-menu-bar">
        <button
          type="button"
          className={open ? 'open' : ''}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={`${label} menu`}
          onClick={() => onOpenChange(!open)}
        >
          <Icon name="menu" size="1.35rem" />
          <span>{label}</span>
        </button>
      </div>
    </>
  );
}

function viewValue(flags: ReturnType<typeof menuFlags>, chrome: Required<Pick<ScreenChrome, 'storeName' | 'listName' | 'search' | 'buyAgain' | 'sortBar'>>, mapOn: boolean): string {
  if (!sectionOn(flags, 'view')) return NOT_HERE;
  const off: string[] = [];
  if (flags.map && !mapOn) off.push('map');
  if (flags.storeName && !chrome.storeName) off.push('store name');
  if (flags.listName && !chrome.listName) off.push('list name');
  if (flags.search && !chrome.search) off.push('search');
  if (flags.buyAgain && !chrome.buyAgain) off.push('buy again');
  if (flags.sortBar && !chrome.sortBar) off.push('sort bar');
  return off.length ? `Hiding ${off.join(', ')}` : 'Showing the usual';
}

function sortValue(place: MenuPlace, display: Display): string {
  if (place === 'lists') {
    const s = resolveListsEditSort(display);
    return s === 'entry' ? 'Added' : s === 'category' ? 'Category' : s === 'alpha' ? 'A–Z' : 'Walk';
  }
  if (place === 'items') return resolveItemsGroupByCategory(display) ? 'By category' : 'A–Z';
  const s = resolveListSort(display);
  return s === 'nearest' ? 'Nearest' : s === 'category' ? 'Category' : 'A–Z';
}

function shareValue(flags: ReturnType<typeof menuFlags>): string {
  if (flags.shareList && flags.shareMap) return 'List and map';
  if (flags.shareList) return 'This list';
  if (flags.shareMap) return 'This map';
  return NOT_HERE;
}

function Section({ id, title, value, open, enabled, onToggle, children }: {
  id: MenuSection;
  title: string;
  value: string;
  open: boolean;
  enabled: boolean;
  onToggle: (id: MenuSection) => void;
  children: ReactNode;
}) {
  return (
    <section className={`app-sec${enabled ? '' : ' is-off'}${open ? ' is-open' : ''}`}>
      <button type="button" className="app-sec-btn" disabled={!enabled} aria-expanded={enabled ? open : undefined} onClick={() => onToggle(id)}>
        <span className="app-sec-name">{title}</span>
        <span className="app-sec-value">{value}</span>
        {enabled && <Icon name={open ? 'chevron-up' : 'chevron-down'} className="chev" />}
      </button>
      {enabled && open && <div className="app-sec-body">{children}</div>}
    </section>
  );
}

function Choices<T extends string>({ name, value, options, onPick }: {
  name: string;
  value: T;
  options: { id: T; label: string }[];
  onPick: (id: T) => void;
}) {
  return (
    <div className="app-choices" role="radiogroup" aria-label={name}>
      {options.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={o.id === value} className={`app-choice${o.id === value ? ' on' : ''}`} onClick={() => onPick(o.id)}>
          {o.id === value && <Icon name="check" />}
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

function Flag({ on, label, set }: { on: boolean; label: string; set: (v: boolean) => void }) {
  return (
    <label className="check toggle-check">
      <input type="checkbox" checked={on} aria-label={label} onChange={(e) => set(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

function Locked({ label }: { label: string }) {
  return (
    <label className="check toggle-check is-locked">
      <input type="checkbox" disabled aria-label={label} />
      <span>{label}</span>
      <span className="why">{NOT_HERE}</span>
    </label>
  );
}
