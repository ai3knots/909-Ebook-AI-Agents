import type { BrandWidgetTheme } from '@/lib/brands/types';
import { LiveChatSequenceConfig } from '@/lib/liveChatSequenceConfig';
import { LiveChatAdvisorPersona } from '@/lib/liveChatAdvisorConfig';

export interface WidgetAttachment {
  type: 'image' | 'file' | 'audio' | 'video';
  url: string;
  previewUrl?: string;
  name?: string;
  size?: number;
}

export interface Message {
  id: string;
  role: 'user' | 'agent' | 'admin' | 'system';
  text: string;
  attachments?: WidgetAttachment[];
  timestamp: string;
  options?: string[];
  seen?: boolean;
  seenAt?: string | Date;
  deliverAt?: string | Date;
}

export interface RuntimeDelayConfig {
  delayEnabled: boolean;
  delaySeconds: number;
  typingSpeedCps: number;
  bubbleDelaySeconds: number;
  preTypingDelaySeconds?: number;
  inactivitySeconds?: number;
  sequenceConfig: LiveChatSequenceConfig;
}

export interface ActiveCallBannerState {
  isCalling: boolean;
  phone?: string;
}

export interface QueuedOutboundItem {
  id: string;
  text: string;
  attachments?: WidgetAttachment[];
}

export interface ChatWidgetProps {
  initialOpen?: boolean;
  inline?: boolean;
  customSessionId?: string;
  apiEndpoint?: string;
  proactive?: boolean;
  initialAdvisorPersona?: LiveChatAdvisorPersona;
  initialAdvisorName?: string;
  /** Company name shown in the widget header and footer (brand legal name). */
  companyName?: string;
  /** Brand colours of the widget (defaults to the MPH theme). */
  theme?: BrandWidgetTheme;
  /** Advisor photo (defaults to Alex); brands with their own advisor pass theirs. */
  advisorAvatarSrc?: string;
  initialRuntimeConfig?: {
    delayEnabled?: boolean;
    delaySeconds?: number;
    typingSpeedCps?: number;
    bubbleDelaySeconds?: number;
    preTypingDelaySeconds?: number;
    inactivitySeconds?: number;
    sequenceConfig?: LiveChatSequenceConfig;
  };
  showClearChat?: boolean;
  showTimestamps?: boolean;
}
