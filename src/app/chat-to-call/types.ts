export interface Message {
  id: string;
  role: 'user' | 'agent' | 'admin';
  text: string;
  timestamp: string;
}

export interface SessionData {
  conversationStage: string;
  chatOutcome: string;
  callTriggered: boolean;
  activeAgentId?: string;
  lead: {
    name?: string;
    phone?: string;
    email?: string;
    bookTopic?: string;
    writingStage?: string;
  } | null;
  fullChatTranscript?: string;
}

export interface ActiveVoiceConfig {
  agentId: string;
  agentName: string;
  phoneNumberId: string;
  phoneNumber: string;
}

export type SimulationMode = 'meta-delay' | 'instant';
export type TurnStatus = 'idle' | 'reading' | 'typing';
export type ChannelMode = 'live' | 'smm';
