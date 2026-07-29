import { toast } from 'sonner';
import { useNotificationStore, NotificationKind } from '../stores/notificationStore';

/** Best-effort conversion of a toast message/description to plain text. */
function toText(value: unknown): string | undefined {
  if (value == null) return undefined;
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return undefined;
}

const KINDS: NotificationKind[] = ['success', 'error', 'warning', 'info'];

/**
 * Wrap sonner's toast methods so every notification is also recorded in the
 * notification history store. All call sites keep importing `toast` from
 * 'sonner' unchanged; patching the shared export object affects them all.
 */
export function installNotificationHistory(): void {
  for (const kind of KINDS) {
    const original = toast[kind].bind(toast);
    (toast as Record<NotificationKind, typeof original>)[kind] = ((
      message: Parameters<typeof original>[0],
      data?: Parameters<typeof original>[1]
    ) => {
      const title = toText(message);
      if (title) {
        useNotificationStore
          .getState()
          .add(kind, title, toText((data as { description?: unknown } | undefined)?.description));
      }
      return original(message, data);
    }) as typeof original;
  }
}
