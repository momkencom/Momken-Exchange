import { EventEmitter } from 'node:events';

export type ExchangeEventType =
  | 'EMAIL_RECEIVED'
  | 'EMAIL_UPDATED'
  | 'EMAIL_SENT'
  | 'QUARANTINE_UPDATED'
  | 'DELIVERY_LOGGED'
  | 'CALENDAR_UPDATED'
  | 'TASK_UPDATED'
  | 'CONTACT_UPDATED'
  | 'DOMAIN_UPDATED'
  | 'WORKSPACE_REFRESH';

export interface ExchangeEventPayload {
  type: ExchangeEventType;
  organizationId: string;
  mailboxId?: string;
  messageId?: string;
  timestamp: string;
  summary?: string;
  data?: Record<string, unknown>;
}

class ExchangeEventEmitter extends EventEmitter {
  constructor() {
    super();
    this.setMaxListeners(100);
  }

  broadcast(event: ExchangeEventPayload) {
    this.emit('exchange-event', event);
    if (event.organizationId) {
      this.emit(`exchange-event:${event.organizationId}`, event);
    }
  }
}

const globalForEvents = globalThis as unknown as { exchangeEventEmitter?: ExchangeEventEmitter };
export const exchangeEvents = globalForEvents.exchangeEventEmitter ?? new ExchangeEventEmitter();
if (process.env.NODE_ENV !== 'production') {
  globalForEvents.exchangeEventEmitter = exchangeEvents;
}

export function broadcastExchangeEvent(event: Omit<ExchangeEventPayload, 'timestamp'>) {
  exchangeEvents.broadcast({
    ...event,
    timestamp: new Date().toISOString(),
  });
}
