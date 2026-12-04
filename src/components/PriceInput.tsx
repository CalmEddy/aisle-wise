import { useEffect, useRef, useState } from 'react';
import { centsText, literalText, parsePrice } from '../core/items';

/**
 * A price box that assumes the decimal point, like a till: typing 1 gives 0.01, then 1 again 0.11, then 1.11. Typing a point
 * (or pasting a price with one) switches that entry to typing the amount as it is. Saves when it loses focus (or on Enter).
 */
export function PriceInput({ value, onCommit, onCancel, className, label, placeholder = '0.00', autoFocus }: {
  value: number | undefined;
  /** The price typed (or undefined when cleared), when the box loses focus: also when nothing changed. */
  onCommit: (price: number | undefined) => void;
  /** Escape: leave the old price as it was. */
  onCancel?: () => void;
  className?: string;
  label: string;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const show = (v: number | undefined) => (v === undefined ? '' : v.toFixed(2));
  const [text, setText] = useState(show(value));
  const [literal, setLiteral] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { setText(show(value)); setLiteral(false); }, [value]);
  useEffect(() => { if (autoFocus) ref.current?.select(); }, [autoFocus]);
  const commit = () => {
    const next = text ? parsePrice(text) : undefined;
    setLiteral(false);
    onCommit(next);
    setText(show(next));
  };
  return (
    <input
      ref={ref}
      className={className}
      inputMode="decimal"
      value={text}
      placeholder={placeholder}
      aria-label={label}
      onChange={(e) => setText(literal ? literalText(e.target.value) : centsText(e.target.value))}
      onKeyDown={(e) => {
        if ((e.key === '.' || e.key === ',') && !literal) {
          // The point was typed: what was entered so far is the whole part.
          e.preventDefault();
          const whole = text.replace(/\D/g, '').replace(/^0+/, '');
          setLiteral(true);
          const start = ref.current?.selectionStart ?? 0;
          const end = ref.current?.selectionEnd ?? 0;
          // Everything selected (a fresh entry): the point starts it ("0."); otherwise it follows the digits typed.
          setText(start === 0 && end === text.length ? '0.' : `${whole || '0'}.`);
          return;
        }
        if (e.key === 'Enter') ref.current?.blur();
        if (e.key === 'Escape' && onCancel) { e.stopPropagation(); setText(show(value)); onCancel(); }
      }}
      onPaste={(e) => {
        const pasted = e.clipboardData.getData('text');
        if (/[.,]/.test(pasted)) { e.preventDefault(); setLiteral(true); setText(literalText(pasted)); }
      }}
      onBlur={commit}
      onClick={(e) => e.stopPropagation()}
    />
  );
}
