import { useState, useRef, useEffect } from 'react';
import type { POStatus } from '@/types';
import { StatusBadge } from './StatusBadge';


interface Props {
  status: POStatus;
  options: POStatus[];
  onChange: (status: POStatus) => void;
  disabled?: boolean;
}

export function StatusPillDropdown({ status, options, onChange, disabled }: Props) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  return (
    <div ref={containerRef} style={{ position: 'relative', display: 'inline-block' }}>
      <button
        className="btn btn-ghost"
        style={{ padding: 0, gap: 4, display: 'inline-flex', alignItems: 'center' }}
        onClick={() => setOpen(o => !o)}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <StatusBadge status={status} />
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" style={{ color: '#94a3b8' }}>
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>

      {open && (
        <div
          role="listbox"
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            zIndex: 50,
            background: '#fff',
            border: '1px solid #e2e8f0',
            borderRadius: 8,
            boxShadow: '0 4px 16px rgba(0,0,0,0.10)',
            minWidth: 160,
            padding: '4px 0',
          }}
        >
          {options.map(opt => (
            <button
              key={opt}
              role="option"
              aria-selected={opt === status}
              className="btn btn-ghost"
              style={{
                display: 'block',
                width: '100%',
                textAlign: 'left',
                padding: '6px 12px',
                borderRadius: 0,
                fontSize: 13,
              }}
              onClick={() => { onChange(opt); setOpen(false); }}
            >
              <StatusBadge status={opt} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
