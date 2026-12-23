import React from 'react';
import { Plus, Trash2, ChevronUp, ChevronDown } from 'lucide-react';
import { useTr } from './module-editor/fields';

interface DynamicListProps<T> {
  items: T[];
  onChange: (items: T[]) => void;
  renderItem: (item: T, index: number, onChange: (updated: T) => void) => React.ReactNode;
  createItem: () => T;
  label?: string;
  addLabel?: string;
  maxItems?: number;
}

function DynamicList<T>({
  items,
  onChange,
  renderItem,
  createItem,
  label,
  addLabel = 'Add Item',
  maxItems = 20,
}: DynamicListProps<T>) {
  const tr = useTr();
  const addItem = () => {
    if (items.length < maxItems) {
      onChange([...items, createItem()]);
    }
  };

  const removeItem = (index: number) => {
    onChange(items.filter((_, i) => i !== index));
  };

  const updateItem = (index: number, updated: T) => {
    const next = [...items];
    next[index] = updated;
    onChange(next);
  };

  const moveUp = (index: number) => {
    if (index === 0) return;
    const next = [...items];
    [next[index - 1], next[index]] = [next[index], next[index - 1]];
    onChange(next);
  };

  const moveDown = (index: number) => {
    if (index === items.length - 1) return;
    const next = [...items];
    [next[index], next[index + 1]] = [next[index + 1], next[index]];
    onChange(next);
  };

  return (
    <div>
      {label && (
        <label className="block text-xs font-semibold text-[#9aa5bf] mb-2">{label}</label>
      )}

      <div className="space-y-2">
        {items.map((item, index) => (
          <div
            key={index}
            className="group flex items-start gap-2 p-3 rounded-lg bg-[#0a0f18] border border-[#263248]"
          >
            {/* Reorder buttons */}
            <div className="flex flex-col gap-0.5 flex-shrink-0 pt-0.5">
              <button
                type="button"
                onClick={() => moveUp(index)}
                disabled={index === 0}
                aria-label={tr('Move up', 'نقل للأعلى')}
                className="flex h-6 w-6 items-center justify-center rounded text-[#9aa5bf] transition-colors hover:text-[#f3f6ff] disabled:opacity-20 touch:h-9 touch:w-9"
              >
                <ChevronUp size={15} />
              </button>
              <button
                type="button"
                onClick={() => moveDown(index)}
                disabled={index === items.length - 1}
                aria-label={tr('Move down', 'نقل للأسفل')}
                className="flex h-6 w-6 items-center justify-center rounded text-[#9aa5bf] transition-colors hover:text-[#f3f6ff] disabled:opacity-20 touch:h-9 touch:w-9"
              >
                <ChevronDown size={15} />
              </button>
            </div>

            {/* Item content */}
            <div className="flex-1 min-w-0">
              {renderItem(item, index, (updated) => updateItem(index, updated))}
            </div>

            {/* Delete */}
            <button
              type="button"
              onClick={() => removeItem(index)}
              aria-label={tr('Delete', 'حذف')}
              className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg text-[#9aa5bf] transition-colors hover:bg-red-500/10 hover:text-[#ff9a9a] touch:h-11 touch:w-11"
            >
              <Trash2 size={16} />
            </button>
          </div>
        ))}
      </div>

      {items.length < maxItems && (
        <button
          type="button"
          onClick={addItem}
          className="mt-2 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[10px] border border-dashed border-[#3a475f] text-[13px] font-semibold text-[#b4bcd0] transition-colors hover:border-[#5a6b8c] hover:text-[#f3f6ff]"
        >
          <Plus size={13} /> {addLabel}
        </button>
      )}
    </div>
  );
}

export default DynamicList;
