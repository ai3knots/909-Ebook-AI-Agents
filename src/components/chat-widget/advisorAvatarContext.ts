'use client';

import { createContext, useContext } from 'react';
import { LIVE_CHAT_ADVISOR } from '@/lib/liveChatAdvisorConfig';

/** Photo of the advisor shown in the widget; ChatWidget provides the brand's (Studio: Michael). */
export const AdvisorAvatarContext = createContext<string>(LIVE_CHAT_ADVISOR.widgetAvatarSrc);

export function useAdvisorAvatarSrc(): string {
  return useContext(AdvisorAvatarContext);
}
