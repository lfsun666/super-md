import React, { useEffect, useRef, useState } from 'react';
import { Bell, CheckCircle2, XCircle, AlertTriangle, Info, Trash2 } from 'lucide-react';
import { useNotificationStore, NotificationKind } from '../../stores/notificationStore';

const KIND_ICONS: Record<NotificationKind, React.ReactNode> = {
  success: <CheckCircle2 size={12} className="text-green-500 shrink-0 mt-0.5" />,
  error: <XCircle size={12} className="text-red-500 shrink-0 mt-0.5" />,
  warning: <AlertTriangle size={12} className="text-yellow-500 shrink-0 mt-0.5" />,
  info: <Info size={12} className="text-blue-400 shrink-0 mt-0.5" />,
};

function formatTime(ts: number): string {
  const d = new Date(ts);
  const sameDay = new Date().toDateString() === d.toDateString();
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  return sameDay ? time : `${d.toLocaleDateString()} ${time}`;
}

/** Bell button in the status bar with a popover listing past notifications. */
export default function NotificationCenter() {
  const entries = useNotificationStore((s) => s.entries);
  const unread = useNotificationStore((s) => s.unread);
  const markAllRead = useNotificationStore((s) => s.markAllRead);
  const clear = useNotificationStore((s) => s.clear);
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  // Close the popover on any outside click.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const toggle = () => {
    setOpen((v) => {
      if (!v) markAllRead();
      return !v;
    });
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        onClick={toggle}
        className="relative flex items-center opacity-80 hover:opacity-100 transition-opacity"
        title="Notifications"
      >
        <Bell size={11} />
        {unread > 0 && (
          <span className="absolute -top-1.5 -right-2 min-w-[13px] h-[13px] px-0.5 rounded-full bg-red-500 text-white text-[8px] leading-[13px] text-center tabular-nums">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute bottom-full right-0 mb-1.5 w-80 rounded-md border border-jb-border bg-jb-bg-dark text-jb-text text-2xs shadow-xl jb-pop z-50">
          <div className="flex items-center justify-between px-3 py-1.5 border-b border-jb-border">
            <span className="text-jb-text-dim font-semibold uppercase tracking-wider text-[10px]">
              Notifications
            </span>
            {entries.length > 0 && (
              <button
                onClick={clear}
                className="flex items-center gap-1 text-jb-text-dim hover:text-jb-text transition-colors"
                title="Clear all"
              >
                <Trash2 size={10} />
                Clear
              </button>
            )}
          </div>

          <div className="max-h-72 overflow-y-auto py-1">
            {entries.length === 0 ? (
              <div className="px-3 py-4 text-center text-jb-text-dim">
                No notifications yet
              </div>
            ) : (
              entries.map((n) => (
                <div key={n.id} className="flex gap-2 px-3 py-1.5 hover:bg-white/5">
                  {KIND_ICONS[n.kind]}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate">{n.title}</span>
                      <span className="shrink-0 text-jb-text-dim tabular-nums text-[10px]">
                        {formatTime(n.timestamp)}
                      </span>
                    </div>
                    {n.description && (
                      <div className="text-jb-text-dim break-words">{n.description}</div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
