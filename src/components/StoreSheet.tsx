import { TemplatePicker } from './TemplatePicker';
import type { FromTemplateOpts } from '../core/templates';

/**
 * Making a new store: its name, then the typical map it starts from. (Choosing between stores is in
 * the menu's Store section.)
 */
export function StoreSheet({ hasList, onNew, onClose }: {
  /** Whether anything is on a shopping list (a new store's shelves then start empty, to stock from it). */
  hasList?: boolean;
  /** A new store: its name, the default map it starts from, how many aisles, and how it starts. */
  onNew: (name: string, templateId: string, aisles?: number, opts?: FromTemplateOpts) => void;
  onClose: () => void;
}) {
  return <TemplatePicker name="" hasList={hasList} onCreate={onNew} onBack={onClose} onClose={onClose} />;
}
