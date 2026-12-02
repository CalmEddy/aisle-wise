import { useMemo, useState } from 'react';
import { parseListonicText } from '../core/listonic';
import { amountText } from '../core/items';
import { SheetClose } from './Dismiss';

/** Paste a list copied from Listonic (Share → Copy text) and add it to a list. */
export function ListonicImportSheet({ listName, onImport, onClose }: {
  listName: string;
  onImport: (items: ReturnType<typeof parseListonicText>['items'], history: string[]) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState('');
  const [keepHistory, setKeepHistory] = useState(true);
  const { items, history, skipped } = useMemo(() => parseListonicText(text), [text]);
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-label="Import from Listonic" onClick={(e) => e.stopPropagation()}>
        <SheetClose onClose={onClose} />
        <h2>Import from Listonic</h2>
        <p className="muted small">
          In Listonic, open the list, tap Share, and copy it as text. Paste it here.
          Items already on “{listName}” are skipped. Anything Listonic shows as checked off
          is already bought, so it isn’t added to the list.
        </p>
        <textarea
          className="import-text"
          rows={6}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={'Milk\n2x Eggs\nBread'}
          aria-label="Pasted list"
          autoFocus
        />
        {items.length > 0 && (
          <>
            <p className="muted small">
              {items.length} item{items.length === 1 ? '' : 's'}
              {skipped > 0 && ` · ${skipped} repeated line${skipped === 1 ? '' : 's'} left out`}
            </p>
            <ul className="preview">
              {items.slice(0, 12).map((i) => (
                <li key={i.name}>{i.name}{amountText(i) && <span className="muted"> {amountText(i)}</span>}</li>
              ))}
              {items.length > 12 && <li className="muted">and {items.length - 12} more</li>}
            </ul>
          </>
        )}
        {history.length > 0 && (
          <label className="check share-option">
            <input type="checkbox" checked={keepHistory} onChange={(e) => setKeepHistory(e.target.checked)} />
            <span className="muted small">
              Also add the {history.length} checked-off item{history.length === 1 ? '' : 's'} to my master list
              (so they autocomplete and can be placed in the store, but aren’t put on this list)
            </span>
          </label>
        )}
        <div className="sheet-actions">
          <button className="btn" onClick={onClose}>Cancel</button>
          <span style={{ flex: 1 }} />
          <button className="btn primary" disabled={!items.length && !(keepHistory && history.length)} onClick={() => onImport(items, keepHistory ? history : [])}>
            {items.length ? `Add ${items.length} to “${listName}”` : 'Add to master list'}
          </button>
        </div>
      </div>
    </div>
  );
}
