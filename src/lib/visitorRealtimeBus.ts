import { EventEmitter } from 'events';

export type VisitorRealtimeEventType =
  | 'VISITOR_ARRIVED'
  | 'VISITOR_REVISIT'
  | 'VISITOR_STAY_UPDATE'
  | 'VISITOR_EXIT'
  | 'CHAT_MESSAGE_ADDED'
  | 'CHAT_SEEN'
  | 'VISITOR_TYPING'
  | 'WIDGET_STATE_CHANGED'
  | 'ADMIN_OPEN_WIDGET'
  | 'CALL_TRIGGERED'
  | 'CALL_STATUS_CHANGED';

export interface VisitorRealtimeEventPayload {
  type: VisitorRealtimeEventType;
  sessionId: string;
  timestamp: string;
  chatId?: string;
  isTyping?: boolean;
  previewText?: string;
  seenRole?: 'visitor' | 'admin';
  seenAt?: string;
  messages?: any[];
  isInitialGreeting?: boolean;
  isVisitorReply?: boolean;
  latestRole?: 'user' | 'agent' | 'admin' | 'system';
  latestMessageText?: string;
  widgetIsOpen?: boolean;
  widgetState?: 'open' | 'minimized';
  commandId?: string;
  stayDurationSeconds?: number;
  visitCount?: number;
  pageViews?: number;
  isOnline?: boolean;
  engagementOutcome?: string;
  exitReason?: string;
  hasInteracted?: boolean;
  activeTabCount?: number;
  pageUrl?: string;
  country?: string;
  countryCode?: string;
  city?: string;
  ip?: string;
  chat?: any;
  lead?: any;
  callDetails?: {
    leadName?: string;
    phoneNumber?: string;
    conversationId?: string;
    status?: string;
    outcome?: string;
    advisorName?: string;
    bookTopic?: string;
  };
}

class VisitorRealtimeBus extends EventEmitter {
  constructor() {
    super();
    this.setMaxListeners(100);
  }

  publish(event: VisitorRealtimeEventPayload) {
    try {
      this.emit('visitor_event', event);
    } catch (err) {
      console.warn('[VisitorRealtimeBus] Non-fatal emit warning:', err);
    }
  }

  subscribe(listener: (event: VisitorRealtimeEventPayload) => void): () => void {
    this.on('visitor_event', listener);
    return () => {
      this.off('visitor_event', listener);
    };
  }
}

declare global {
  // eslint-disable-next-line no-var
  var __mphVisitorRealtimeBus: VisitorRealtimeBus | undefined;
}

export const visitorRealtimeBus: VisitorRealtimeBus =
  globalThis.__mphVisitorRealtimeBus ||
  (globalThis.__mphVisitorRealtimeBus = new VisitorRealtimeBus());

