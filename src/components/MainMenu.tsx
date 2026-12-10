import { createContext, useContext, useEffect, useRef, useState, type MutableRefObject, type ReactNode } from 'react';
import type { Display, ListSort, ListsEditSort, ViewPanel } from '../display';
import { panelShown, resolveItemsGroupByCategory, resolveListSort, resolveListsEditSort, resolveMapView } from '../display';
import { Icon, type IconName } from './Icon';
import { useDismiss } from './Dismiss';
import type { ListsApi } from './ListsSheet';

/**
 * What the current tab can do from the menu (the things that used to hide behind its ⋯ button).
 * A tab registers these while it is on screen; anything it leaves out is greyed in the menu.
 */
export interface TabActions {
  renameList?: () => void;
  importList?: () => void;
  deleteList?: () => void;
  selectItems?: () => void;
  selecting?: boolean;
  manageCategories?: () => void;
  copyStore?: () => void;
  deleteStore?: () => void;
  canDeleteStore?: boolean;
  /** The item picked on Shop (tap its name): its options, shown in the ITEM section. */
  item?: { name: string; panel: ReactNode; onDismiss: () => void };
}
export const TabActionsContext = createContext<MutableRefObject<TabActions>>({ current: {} });
export function useTabActions(actions: TabActions) {
  const reg = useContext(TabActionsContext);
  const mine = useRef(actions);
  mine.current = actions;
  reg.current = actions;
  useEffect(() => () => { if (reg.current === mine.current) { reg.current = {}; menuRefresh?.(); } }, [reg]);
  // The menu reads the registry when it renders, so tell it when what's offered changes.
  const sig = `${Object.entries(actions).filter(([, v]) => v !== undefined && v !== false).map(([k]) => k).join()}|${actions.item?.name ?? ''}|${actions.selecting ?? ''}`;
  useEffect(() => { menuRefresh?.(); }, [sig]);
  // An open item panel is rebuilt on every change (its fields show the item's current values).
  useEffect(() => { if (actions.item) menuRefresh?.(); });
}
let menuRefresh: (() => void) | null = null;

/** Lets a tab open the menu at a section (tapping an item's name opens ITEM). */
export const MenuOpenerContext = createContext<MutableRefObject<((s: SectionId) => void) | null>>({ current: null });
export function useMenuOpener() { return useContext(MenuOpenerContext); }

export type NavTab = 'shop' | 'lists' | 'items' | 'stores';

export const TAB_NAMES: Record<NavTab, string> = { shop: 'Shop', lists: 'Lists', items: 'Items', stores: 'Stores' };
const TAB_ICONS: Record<NavTab, IconName> = { shop: 'shopping-cart', lists: 'list-checks', items: 'tag', stores: 'store' };
const TAB_ORDER: NavTab[] = ['lists', 'shop', 'items', 'stores'];

/** Display switches that are plain on/off checkboxes. */
type Switch = 'listCategories' | 'listQty' | 'listPrice' | 'listLocation' | 'listGroupByCategory' | 'listColors' | 'listIcons' | 'mapColors' | 'mapIcons';
const SWITCH_OFF_BY_DEFAULT: Switch[] = ['listPrice', 'listGroupByCategory'];

/** Which tabs each VIEW option means something on. Anything else is greyed out. */
const VIEW_OPTIONS: { id: ViewPanel | 'map'; label: string; tabs: NavTab[] }[] = [
  { id: 'map', label: 'Map', tabs: ['shop', 'stores'] },
  { id: 'viewStore', label: 'Store name', tabs: ['shop', 'stores'] },
  { id: 'viewListName', label: 'List name', tabs: ['shop'] },
  { id: 'viewSearch', label: 'Search / add box', tabs: ['shop', 'items'] },
  { id: 'viewBuyAgain', label: 'Buy again', tabs: ['shop', 'lists'] },
  { id: 'viewSortBar', label: 'Sort bar', tabs: ['shop', 'lists', 'items'] },
  { id: 'viewProgress', label: 'Cart counter (1 of 4)', tabs: ['shop'] },
];

const ROW_OPTIONS: { id: Switch; label: string; tabs: NavTab[] }[] = [
  { id: 'listCategories', label: 'Categories', tabs: ['shop', 'lists'] },
  { id: 'listQty', label: 'Quantity stepper', tabs: ['shop', 'lists', 'items'] },
  { id: 'listPrice', label: 'Prices', tabs: ['shop', 'lists', 'items'] },
  { id: 'listLocation', label: 'Place under name', tabs: ['shop'] },
  { id: 'listGroupByCategory', label: 'Group by category', tabs: ['shop'] },
  { id: 'listColors', label: 'Colors', tabs: ['shop', 'lists'] },
  { id: 'listIcons', label: 'Icons', tabs: ['shop', 'lists'] },
  { id: 'mapColors', label: 'Map colors', tabs: ['shop', 'stores'] },
  { id: 'mapIcons', label: 'Map icons', tabs: ['shop', 'stores'] },
];

const LIST_SORTS: { id: ListSort; label: string }[] = [
  { id: 'nearest', label: 'Nearest first' },
  { id: 'category', label: 'Category' },
  { id: 'alpha', label: 'A–Z' },
];
const LISTS_EDIT_SORTS: { id: ListsEditSort; label: string }[] = [
  { id: 'entry', label: 'Order added' },
  { id: 'category', label: 'Category' },
  { id: 'alpha', label: 'A–Z' },
  { id: 'walk', label: 'Walking order' },
];
const ITEM_SORTS: { id: 'grouped' | 'alpha'; label: string }[] = [
  { id: 'grouped', label: 'By category' },
  { id: 'alpha', label: 'A–Z' },
];

export type SectionId = 'item' | 'store' | 'list' | 'items' | 'view' | 'sort' | 'share' | 'more';

/**
 * The one menu: where to go (Lists, Shop, Items, Stores) and every setting that used to sit in a
 * pull-down, a checkbox row or a ⋯ button. Options that mean nothing on the current tab stay
 * visible but greyed, so people learn where they live.
 */
export function MainMenu({
  tab, onGo, display, setDisplay,
  stores, onSection, activeStoreId, onPickStore, onNewStore, onRememberStore,
  lists, listLabel, layoutsForWalk,
  onCombine, onShareList, onShareMap, householdRow,
  onEditMap, forget,
}: {
  tab: NavTab;
  onGo: (t: NavTab) => void;
  display: Display;
  setDisplay: (fn: (d: Display) => Display) => void;
  /** Nearest first when we know where you are; `detail` is distance / list total, `best` marks the cheapest. */
  stores: { id: string; name: string; detail?: string; best?: boolean }[];
  /** Called when a section opens (the Store section asks the phone where it is). */
  onSection?: (id: SectionId) => void;
  activeStoreId: string;
  onPickStore: (id: string) => void;
  onNewStore: () => void;
  onRememberStore: () => void;
  lists: ListsApi;
  listLabel: string;
  layoutsForWalk: { id: string; name: string }[];
  /** Copy what's to buy on other lists onto this one (opens the combine window). */
  onCombine: () => void;
  onShareList: () => void;
  onShareMap: () => void;
  householdRow?: ReactNode;
  onEditMap: () => void;
  /** Forget where this list's items are at the active store. */
  forget: { storeName: string; count: number; onForget: () => void };
}) {
  const [open, setOpen] = useState(false);
  const [section, setSection] = useState<SectionId | null>(null);
  const [newList, setNewList] = useState('');
  const [newShared, setNewShared] = useState(false);
  const [confirmForget, setConfirmForget] = useState(false);
  const [confirmStore, setConfirmStore] = useState(false);
  const reg = useContext(TabActionsContext);
  const [, setTick] = useState(0);
  menuRefresh = () => setTick((t) => t + 1);
  const act = reg.current;
  const opener = useContext(MenuOpenerContext);
  opener.current = (id) => { setOpen(true); setSection(id); };
  const close = () => { if (reg.current.item) (document.activeElement as HTMLElement | null)?.blur?.(); reg.current.item?.onDismiss(); setOpen(false); setSection(null); setConfirmForget(false); setConfirmStore(false); };
  useDismiss(close, open);

  const toggle = (id: SectionId) => setSection((s) => { if (s !== id) onSection?.(id); return s === id ? null : id; });
  const go = (t: NavTab) => { close(); onGo(t); };

  const on = (k: Switch) => display[k] ?? !SWITCH_OFF_BY_DEFAULT.includes(k);
  const flip = (k: Switch) => setDisplay((d) => ({ ...d, [k]: !(d[k] ?? !SWITCH_OFF_BY_DEFAULT.includes(k)) }));
  const mapOn = resolveMapView(display) !== 'off';
  // The Lists tab always has its add box, so that option shows ticked and greyed there.
  const viewOn = (id: ViewPanel | 'map') => (id === 'map' ? mapOn : id === 'viewSearch' && tab === 'lists' ? true : panelShown(display, id));
  const viewFlip = (id: ViewPanel | 'map') => {
    if (id === 'map') setDisplay((d) => ({ ...d, mapView: resolveMapView(d) === 'off' ? 'full' : 'off' }));
    else setDisplay((d) => ({ ...d, [id]: d[id] === false }));
  };

  const hereNote = (ok: boolean, what: string) => (ok ? undefined : `${what} isn’t on the ${TAB_NAMES[tab]} tab`);

  const sectionHead = (id: SectionId, icon: IconName, label: string, enabled: boolean, summary?: string) => (
    <button
      type="button"
      className="menu-head"
      aria-expanded={enabled && section === id}
      aria-disabled={!enabled}
      disabled={!enabled}
      title={enabled ? undefined : `Not available on the ${TAB_NAMES[tab]} tab`}
      onClick={() => toggle(id)}
    >
      <Icon name={icon} />
      <span className="menu-head-label">{label}</span>
      {summary && <span className="menu-head-sum muted small">{summary}</span>}
      <Icon name="chevron-down" className="chev" />
    </button>
  );

  const check = (label: string, checked: boolean, enabled: boolean, onChange: () => void, note?: string) => (
    <label key={label} className={`menu-check${enabled ? '' : ' is-off'}`} title={note}>
      <input type="checkbox" checked={checked} disabled={!enabled} onChange={onChange} aria-label={label} />
      <span>{label}</span>
    </label>
  );

  const radios = <T extends string>(name: string, opts: { id: T; label: string }[], value: T, pick: (id: T) => void) => (
    <div className="menu-radios" role="radiogroup" aria-label={name}>
      {opts.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={o.id === value} className={`menu-radio${o.id === value ? ' on' : ''}`} onClick={() => pick(o.id)}>
          <span className="radio" aria-hidden="true">{o.id === value ? '●' : '○'}</span>{o.label}
        </button>
      ))}
    </div>
  );

  const sortable = tab === 'shop' || tab === 'lists' || tab === 'items';
  const listable = tab !== 'stores';
  const canShareList = tab === 'shop' || tab === 'lists';
  const canShareMap = tab === 'shop' || tab === 'stores';
  const shareOn = canShareList || canShareMap || !!householdRow;
  const sortValue = tab === 'shop' ? resolveListSort(display) : tab === 'lists' ? resolveListsEditSort(display) : resolveItemsGroupByCategory(display) ? 'grouped' : 'alpha';
  const sortSummary = !sortable ? undefined
    : (tab === 'shop' ? LIST_SORTS : tab === 'lists' ? LISTS_EDIT_SORTS : ITEM_SORTS).find((o) => o.id === sortValue)?.label;
  const activeStore = stores.find((s) => s.id === activeStoreId);

  const otherLists = lists.all.filter((l) => l.id !== lists.current);
  const walkId = display.listsWalkStore && layoutsForWalk.some((l) => l.id === display.listsWalkStore) ? display.listsWalkStore : activeStoreId;

  return (
    <>
      <button
        type="button"
        className={`menu-btn${open ? ' open' : ''}`}
        aria-label="Menu"
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <Icon name={open ? 'x' : 'menu'} size="1.4rem" />
        <span>Menu</span>
      </button>
      {open && (
        <>
          <div className="main-menu-scrim" onClick={close} />
          <div className="main-menu" role="region" aria-label="Menu">
            <nav className="menu-nav" aria-label="Go to">
              {TAB_ORDER.map((t) => (
                <button key={t} type="button" className={`menu-nav-btn${t === tab ? ' current' : ''}`} aria-current={t === tab ? 'page' : undefined} onClick={() => go(t)}>
                  <Icon name={TAB_ICONS[t]} size="1.3rem" />
                  <span>{TAB_NAMES[t]}</span>
                </button>
              ))}
            </nav>

            <div className="menu-sections">
              {/* STORE */}
              {sectionHead('store', 'store', 'Store', true, activeStore?.name)}
              {section === 'store' && (
                <div className="menu-body" role="group" aria-label="Store">
                  <div className="menu-radios" role="radiogroup" aria-label="Active store">
                    {stores.map((s) => (
                      <button key={s.id} type="button" role="radio" aria-checked={s.id === activeStoreId} className={`menu-radio store-opt${s.id === activeStoreId ? ' on' : ''}`} onClick={() => onPickStore(s.id)}>
                        <span className="radio" aria-hidden="true">{s.id === activeStoreId ? '●' : '○'}</span>
                        <span className="store-opt-text">
                          <span>{s.name}{s.best ? ' · best price' : ''}</span>
                          {s.detail && <span className="muted small">{s.detail}</span>}
                        </span>
                      </button>
                    ))}
                  </div>
                  <div className="menu-actions">
                    <button type="button" className="btn" onClick={() => { close(); onNewStore(); }}><Icon name="plus" /> New store…</button>
                    <button type="button" className="btn" onClick={() => { onRememberStore(); close(); }}><Icon name="map-pin" /> Remember this store is here</button>
                    <button type="button" className="btn" disabled={!act.copyStore} title={hereNote(!!act.copyStore, 'Copying a store')} onClick={() => { close(); act.copyStore?.(); }}><Icon name="copy" /> Copy store</button>
                  </div>
                  {confirmStore ? (
                    <div className="danger-confirm">
                      <p className="small">Delete “{activeStore?.name}”? You can undo right after.</p>
                      <div className="row-btns">
                        <button type="button" className="btn" onClick={() => setConfirmStore(false)}>Keep it</button>
                        <button type="button" className="btn danger-solid" onClick={() => { close(); act.deleteStore?.(); }}>Delete store</button>
                      </div>
                    </div>
                  ) : (
                    <button type="button" className="menu-row danger-link" disabled={!act.deleteStore || !act.canDeleteStore}
                      title={act.deleteStore ? (act.canDeleteStore ? undefined : 'The last store can’t be deleted') : hereNote(false, 'Deleting a store')}
                      onClick={() => setConfirmStore(true)}>
                      <Icon name="trash-2" /><span>Delete store…</span>
                    </button>
                  )}
                </div>
              )}

              {/* LIST */}
              {sectionHead('list', 'list-checks', 'List', listable, listLabel)}
              {section === 'list' && listable && (
                <div className="menu-body" role="group" aria-label="List">
                  {radios('Active list', lists.all.map((l) => ({ id: l.id, label: `${l.name}${(lists.counts.get(l.id) ?? 0) ? ` · ${lists.counts.get(l.id)} to buy` : ''}` })), lists.current, lists.switchTo)}
                  <form className="menu-inline-form" onSubmit={(e) => {
                    e.preventDefault();
                    const n = newList.trim();
                    if (!n || lists.all.some((l) => l.name.toLowerCase() === n.toLowerCase())) return;
                    lists.switchTo(lists.create(n, lists.household ? newShared : false));
                    setNewList('');
                    setNewShared(false);
                  }}>
                    <input value={newList} onChange={(e) => setNewList(e.target.value)} placeholder="New list name" aria-label="New list name" />
                    <button type="submit" className="btn" disabled={!newList.trim()}>Create</button>
                  </form>
                  {lists.household && check(`Share new list with ${lists.household}`, newShared, true, () => setNewShared((v) => !v))}
                  <button type="button" className="menu-row" disabled={!act.renameList} title={hereNote(!!act.renameList, 'Renaming a list')} onClick={() => { close(); act.renameList?.(); }}>
                    <Icon name="pencil" /><span>Rename list…</span>
                  </button>
                  <button type="button" className="menu-row" disabled={!act.importList} title={hereNote(!!act.importList, 'Importing')} onClick={() => { close(); act.importList?.(); }}>
                    <Icon name="history" /><span>Import items…</span>
                  </button>
                  <button type="button" className="menu-row danger-link" disabled={!act.deleteList} title={act.deleteList ? undefined : hereNote(false, 'Deleting a list')} onClick={() => { close(); act.deleteList?.(); }}>
                    <Icon name="trash-2" /><span>Delete list…</span>
                  </button>
                  <button type="button" className="menu-row" disabled={tab !== 'shop' || otherLists.length === 0} title={hereNote(tab === 'shop', 'Adding from other lists')} onClick={() => { close(); onCombine(); }}>
                    <Icon name="copy" /><span>Add items from other lists…</span>
                  </button>
                  {otherLists.length > 0 && tab === 'shop' && (
                    <>
                      <p className="menu-sub">Also shop on this trip</p>
                      {otherLists.map((l) => check(`${l.name}${(lists.counts.get(l.id) ?? 0) ? ` · ${lists.counts.get(l.id)} to buy` : ''}`, lists.shopWith.includes(l.id), true, () => {
                        lists.setShopWith(lists.shopWith.includes(l.id) ? lists.shopWith.filter((x) => x !== l.id) : [...lists.shopWith, l.id]);
                      }))}
                    </>
                  )}
                </div>
              )}

              {/* ITEM: the item whose name was tapped */}
              {sectionHead('item', 'pencil', 'Item', !!act.item, act.item?.name)}
              {section === 'item' && act.item && (
                <div className="menu-body" onClick={(e) => { if ((e.target as HTMLElement).closest('button.pick:not([data-keep])')) close(); }}>
                  {act.item.panel}
                </div>
              )}

              {/* ITEMS */}
              {sectionHead('items', 'tag', 'Item tools', tab === 'items')}
              {section === 'items' && tab === 'items' && (
                <div className="menu-body" role="group" aria-label="Items">
                  <button type="button" className="menu-row" disabled={!act.selectItems} onClick={() => { close(); act.selectItems?.(); }}>
                    <Icon name="square-check-big" /><span>{act.selecting ? 'Stop selecting' : 'Select items'}</span>
                  </button>
                  <button type="button" className="menu-row" disabled={!act.manageCategories} onClick={() => { close(); act.manageCategories?.(); }}>
                    <Icon name="tag" /><span>Manage categories</span>
                  </button>
                </div>
              )}

              {/* VIEW */}
              {sectionHead('view', 'eye', 'View', true)}
              {section === 'view' && (
                <div className="menu-body checks" role="group" aria-label="View">
                  {VIEW_OPTIONS.map((o) => check(o.label, viewOn(o.id), o.tabs.includes(tab), () => viewFlip(o.id), hereNote(o.tabs.includes(tab), o.label)))}
                  <p className="menu-sub">Category views</p>
                  {check('Subcategory headings', panelShown(display, 'viewSubcategories'), tab === 'shop' || tab === 'lists', () => viewFlip('viewSubcategories'), hereNote(tab === 'shop' || tab === 'lists', 'Subcategory headings'))}
                  <p className="menu-sub">On each row</p>
                  {ROW_OPTIONS.map((o) => check(o.label, on(o.id), o.tabs.includes(tab), () => flip(o.id), hereNote(o.tabs.includes(tab), o.label)))}
                  <div className="menu-wide">{check(`Also add new items to “${listLabel}”`, !!display.itemsAlsoList, tab === 'items', () => setDisplay((d) => ({ ...d, itemsAlsoList: !d.itemsAlsoList })), hereNote(tab === 'items', 'Add on tap'))}</div>
                </div>
              )}

              {/* SORT */}
              {sectionHead('sort', 'arrow-up-down', 'Sort', sortable, sortSummary)}
              {section === 'sort' && sortable && (
                <div className="menu-body" role="group" aria-label="Sort">
                  {tab === 'shop' && radios('Sort', LIST_SORTS, resolveListSort(display), (id) => setDisplay((d) => ({ ...d, listSort: id })))}
                  {tab === 'lists' && (
                    <>
                      {radios('Sort', LISTS_EDIT_SORTS, resolveListsEditSort(display), (id) => setDisplay((d) => ({ ...d, listsEditSort: id })))}
                      {resolveListsEditSort(display) === 'walk' && (
                        <label className="menu-select">
                          <span className="muted small">Walking order for</span>
                          <select aria-label="Store for walking order" value={walkId} onChange={(e) => setDisplay((d) => ({ ...d, listsWalkStore: e.target.value }))}>
                            {layoutsForWalk.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                          </select>
                        </label>
                      )}
                    </>
                  )}
                  {tab === 'items' && radios('Sort', ITEM_SORTS, resolveItemsGroupByCategory(display) ? 'grouped' : 'alpha',
                    (id) => setDisplay((d) => ({ ...d, itemsGroupByCategory: id === 'grouped', itemsSort: id === 'grouped' ? 'category' : 'alpha' })))}
                </div>
              )}

              {/* SHARE */}
              {sectionHead('share', 'share-2', 'Share', shareOn)}
              {section === 'share' && shareOn && (
                <div className="menu-body" role="group" aria-label="Share">
                  <button type="button" className="menu-row" disabled={!canShareList} title={hereNote(canShareList, 'Sharing a list')} onClick={() => { close(); onShareList(); }}>
                    <Icon name="share-2" /><span>Share “{listLabel}”</span>
                  </button>
                  <button type="button" className="menu-row" disabled={!canShareMap} title={hereNote(canShareMap, 'Sharing a store map')} onClick={() => { close(); onShareMap(); }}>
                    <Icon name="map" /><span>Share {activeStore?.name ?? 'store'} map</span>
                  </button>
                  {householdRow}
                </div>
              )}

              {/* MORE: things that lived only in old menus */}
              {sectionHead('more', 'sliders-horizontal', 'Map & places', tab === 'shop' || tab === 'stores')}
              {section === 'more' && (tab === 'shop' || tab === 'stores') && (
                <div className="menu-body" role="group" aria-label="Map and places">
                  <button type="button" className="menu-row" onClick={() => { close(); onEditMap(); }}>
                    <Icon name="map" /><span>Edit map</span>
                  </button>
                  {confirmForget ? (
                    <div className="danger-confirm">
                      <p className="small">Forget where everything on this list is at {forget.storeName}? Items will ask for their place again.</p>
                      <div className="row-btns">
                        <button type="button" className="btn" onClick={() => setConfirmForget(false)}>Cancel</button>
                        <button type="button" className="btn danger-solid" onClick={() => { forget.onForget(); close(); }}>Forget all</button>
                      </div>
                    </div>
                  ) : (
                    <button type="button" className="menu-row danger-link" disabled={tab !== 'shop'} title={hereNote(tab === 'shop', 'Forgetting places')} onClick={() => setConfirmForget(true)}>
                      <Icon name="trash-2" /><span>Forget where items are{forget.count ? ` (${forget.count})` : ''}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </>
  );
}
