import { useEffect, useRef, type ReactNode } from 'react';
import { AlertCircle, Check, X } from 'lucide-react';

export function Dialog({ title, children, onClose, wide = false }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement;
    dialog?.showModal();
    return () => { dialog?.close(); if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true }); };
  }, []);
  return <dialog ref={ref} className={`gd-dialog${wide ? ' gd-dialog--wide' : ''}`} aria-label={title} onCancel={(event) => { event.preventDefault(); onClose(); }} onClick={(event) => { if (event.target === ref.current) onClose(); }}>
    <div className="gd-dialog-head"><h2>{title}</h2><button className="gd-icon-button" aria-label="Close dialog" onClick={onClose}><X size={20} /></button></div>
    {children}
  </dialog>;
}
export function Avatar({ name, identity, small = false }: { name: string; identity: string; small?: boolean }) {
  const hue = [...identity].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % 90 + 55;
  return <span className={`gd-avatar${small ? ' gd-avatar--small' : ''}`} style={{ backgroundColor: `hsl(${hue} 17% 20%)`, color: `hsl(${hue} 25% 80%)` }} aria-hidden="true">{Array.from(name.trim())[0]?.toUpperCase() || 'G'}</span>;
}
export function ErrorNotice({ children, onClose }: { children: ReactNode; onClose?: () => void }) {
  return <div className="gd-error" role="alert"><AlertCircle size={18} /><span>{children}</span>{onClose && <button className="gd-icon-button" aria-label="Dismiss message" onClick={onClose}><X size={16} /></button>}</div>;
}
export function SuccessNotice({ children }: { children: ReactNode }) { return <p className="gd-success" role="status"><Check size={16} />{children}</p>; }
export function Spinner({ label = 'Working…' }: { label?: string }) { return <span className="gd-working" role="status"><span className="gd-spinner" />{label}</span>; }
export function timeLabel(time: number) { return new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(time); }
export function dateLabel(time: number) { return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(time); }
export function bytesLabel(value: number) { return value < 1024 * 1024 ? `${Math.max(1, Math.round(value / 1024))} KB` : `${(value / (1024 * 1024)).toFixed(1)} MB`; }
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a'); link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export function friendly(error: unknown) {
  if (error instanceof Error && (error.name === 'NotSupportedError' || error.name === 'SecurityError')) return 'This browser cannot open private Garden storage. Use a current browser over HTTPS.';
  return error instanceof Error && error.name !== 'ZodError' ? error.message : 'That could not be completed. Please check the details and try again.';
}
