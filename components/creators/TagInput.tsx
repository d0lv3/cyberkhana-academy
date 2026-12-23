import React, { useState, useCallback, useId } from 'react';
import { X, Plus } from 'lucide-react';
import { fieldCls, labelCls, useTr } from './module-editor/fields';

interface TagInputProps {
  value: string[];
  onChange: (tags: string[]) => void;
  placeholder?: string;
  label?: string;
}

const TagInput: React.FC<TagInputProps> = ({
  value,
  onChange,
  placeholder,
  label,
}) => {
  const tr = useTr();
  const id = useId();
  const [input, setInput] = useState('');

  const addTag = useCallback(() => {
    const tag = input.trim();
    if (tag && !value.includes(tag)) {
      onChange([...value, tag]);
    }
    setInput('');
  }, [input, value, onChange]);

  const removeTag = useCallback(
    (tag: string) => {
      onChange(value.filter((t) => t !== tag));
    },
    [value, onChange]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addTag();
      } else if (e.key === 'Backspace' && !input && value.length > 0) {
        removeTag(value[value.length - 1]);
      }
    },
    [addTag, input, value, removeTag]
  );

  return (
    <div>
      {label && (
        <label htmlFor={id} className={`${labelCls} mb-1.5`}>{label}</label>
      )}

      {/* Tags */}
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-2">
          {value.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1 ps-2.5 rounded-lg text-[13px] font-medium bg-[#1a2332] border border-[#263248] text-[#d2d7e3]"
            >
              <bdi>{tag}</bdi>
              <button
                type="button"
                onClick={() => removeTag(tag)}
                aria-label={tr(`Remove ${tag}`, `إزالة ${tag}`)}
                className="flex h-8 w-8 touch:h-11 touch:w-10 items-center justify-center rounded-lg text-[#9aa5bf] outline-none hover:text-red-400 focus-visible:ring-2 focus-visible:ring-[#00a859] transition-colors"
              >
                <X size={13} aria-hidden />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Input */}
      <div className="flex items-center gap-2">
        <input
          id={id}
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder ?? tr('Type and press Enter', 'اكتب ثم اضغط Enter')}
          className={`${fieldCls} min-w-0 flex-1`}
          dir="auto"
        />
        <button
          type="button"
          onClick={addTag}
          disabled={!input.trim()}
          aria-label={tr('Add it', 'إضافة')}
          className="w-11 h-11 flex flex-shrink-0 items-center justify-center rounded-[10px] bg-[#1a2332] border border-[#263248] text-[#b4bcd0] outline-none hover:text-[#74dfac] hover:border-[#354562] focus-visible:ring-2 focus-visible:ring-[#00a859] transition-colors disabled:opacity-40"
        >
          <Plus size={16} aria-hidden />
        </button>
      </div>
    </div>
  );
};

export default TagInput;
