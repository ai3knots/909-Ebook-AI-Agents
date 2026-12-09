'use client';

import React, { useState, useEffect, useRef } from 'react';
import toast from 'react-hot-toast';
import ChatToCallConfigBar from '@/components/ChatToCallConfigBar';
import ChatConfigCard from '@/components/ChatConfigCard';
import { calculatePhaseSplit } from '@/lib/chatConfig';
import { LIVE_CHAT_ADVISOR } from '@/lib/liveChatAdvisorConfig';
import {
  ChatToCallHeroBanner,
  ChatToCallChatBox,
  ChatToCallStateCard,
  ChatToCallDirectDialCard,
  ChatToCallTranscriptCard,
} from './components';
import { Message, SessionData, ActiveVoiceConfig, SimulationMode, TurnStatus, ChannelMode } from './types';

const LIVE_TEST_PROMPTS = [
  "I'm exploring publishing packages on your website. What is the ballpark cost?",
  "Can you explain what's included in the $699 Kickstarter Publishing Kit?",
  "Tell me about the $999 Nationwide Publishing Plan.",
  "I have a completed manuscript of 65,000 words.",
  "Can someone call me right now to answer a quick question?",
  "My number is 404-555-0199 and email is author@gmail.com",
  "Yes, call me right now!",
  "Nationwide plan looks good, let's schedule a call tomorrow at 3 PM EST",
];

const SMM_TEST_PROMPTS = [
  "I saw your ad on Facebook about publishing. Can you call me to discuss options?",
  "I am writing a romantic novel",
  "Completed manuscript, 65,000 words",
  "What is the starting ballpark price?",
  "I want broad nationwide distribution",
  "Yes, let's do a quick call",
  "My number is 404-555-0199 and email is author@gmail.com",
  "Nationwide plan looks good",
];

export default function ChatToCallSandboxPage() {
  const [channel, setChannel] = useState<ChannelMode>('live');
  const [sessionId, setSessionId] = useState<string>('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [sessionData, setSessionData] = useState<SessionData | null>(null);
  const [isRefreshingData, setIsRefreshingData] = useState(false);

  // Configured chat delay (in seconds) from CRM Chat Config
  const [delayEnabled, setDelayEnabled] = useState(true);
  const [configuredDelaySeconds, setConfiguredDelaySeconds] = useState(10);

  // Manual test dial form state
  const [testPhone, setTestPhone] = useState('');
  const [testName, setTestName] = useState('');
  const [testTopic, setTestTopic] = useState('');
  const [testWritingStage, setTestWritingStage] = useState('');
  const [testCallReason, setTestCallReason] = useState('');
  const [isDialingTest, setIsDialingTest] = useState(false);
  const [testCallResult, setTestCallResult] = useState<any>(null);

  const [activeVoiceConfig, setActiveVoiceConfig] = useState<ActiveVoiceConfig | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Simulation mode (Instant ~300ms if delay is disabled or 0s; Delay countdown if delay > 0)
  const [simulationMode, setSimulationMode] = useState<SimulationMode>('meta-delay');
  const [turnStatus, setTurnStatus] = useState<TurnStatus>('idle');
  const [secondsRemaining, setSecondsRemaining] = useState<number>(0);
  const [bufferedCount, setBufferedCount] = useState<number>(0);

  const pendingTextsRef = useRef<string[]>([]);
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const countdownIntervalRef = useRef<NodeJS.Timeout | null>(null);

  const clearSimulationTimers = () => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
    debounceTimerRef.current = null;
    countdownIntervalRef.current = null;
    pendingTextsRef.current = [];
    setTurnStatus('idle');
    setSecondsRemaining(0);
    setBufferedCount(0);
  };

  // Initialize or reset session
  const initNewSession = (targetChannel: ChannelMode = channel) => {
    clearSimulationTimers();
    const isLive = targetChannel === 'live';
    const newId = isLive ? `live_test_${Date.now()}` : `smm_test_${Date.now()}`;
    setSessionId(newId);
    setMessages([
      {
        id: 'msg_initial',
        role: 'agent',
        text: isLive
          ? `Hello! Welcome to ${LIVE_CHAT_ADVISOR.companyName}. I'm ${LIVE_CHAT_ADVISOR.name}, your ${LIVE_CHAT_ADVISOR.roleTitle}. How can I help you with your book today?`
          : "Hello! Welcome to Marketing And Publishing House. I'm Emma. What kind of book or project are you working on?",
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
    // Honor the configured delay: if delay is enabled and > 0, use delay simulation!
    const shouldDelay = delayEnabled && configuredDelaySeconds > 0;
    setSimulationMode(shouldDelay ? 'meta-delay' : 'instant');
    setSessionData(null);
    setTestCallResult(null);
    setTestPhone('');
    setTestName('');
    setTestTopic('');
    setTestWritingStage('');
    setTestCallReason('');
    toast.success(`Switched to ${isLive ? 'Website Live Chat (PPC)' : 'SMM Social Chat (Messenger)'} Lab!`);
  };

  const handleChannelSwitch = (newChannel: ChannelMode) => {
    if (newChannel === channel) return;
    setChannel(newChannel);
    initNewSession(newChannel);
  };

  useEffect(() => {
    initNewSession('live');
    return () => {
      clearSimulationTimers();
    };
  }, []);

  // Poll session data from backend inspector
  const refreshSessionInspector = async (currentSid: string) => {
    if (!currentSid) return;
    setIsRefreshingData(true);
    try {
      const res = await fetch(
        `/api/chat-to-call?sessionId=${encodeURIComponent(currentSid)}&channel=${channel}`,
        {
          cache: 'no-store',
        }
      );
      if (res.ok) {
        const data = await res.json();
        setSessionData({
          conversationStage: data.conversationStage || 'INITIAL_ENGAGEMENT',
          chatOutcome: data.chatOutcome || 'ongoing',
          callTriggered: data.callTriggered || false,
          activeAgentId: data.activeAgentId || 'agent_3701m52xrn67ezt9b2c3xsn53qse',
          lead: data.lead || null,
          fullChatTranscript: data.fullChatTranscript || '',
        });

        // Automatically populate test dial fields from live conversation memory
        if (data.lead) {
          if (data.lead.phone) setTestPhone((prev) => prev || data.lead.phone);
          if (data.lead.name) setTestName((prev) => prev || data.lead.name);
          if (data.lead.bookTopic) setTestTopic((prev) => prev || data.lead.bookTopic);
          if (data.lead.writingStage) setTestWritingStage((prev) => prev || data.lead.writingStage);
        }
      }
    } catch (e) {
      console.error('Failed to inspect session:', e);
    } finally {
      setIsRefreshingData(false);
    }
  };

  // Direct test outbound call handler
  const handleDirectTestCall = async () => {
    if (!testPhone.trim()) {
      toast.error('Please enter a phone number to test');
      return;
    }
    setIsDialingTest(true);
    setTestCallResult(null);
    try {
      const res = await fetch('/api/calls/initiate-chat-call', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: sessionId || `direct_dial_${Date.now()}`,
          phoneNumber: testPhone.trim(),
          fullName: testName.trim(),
          bookTopic: testTopic.trim(),
          writingStage: testWritingStage.trim() || sessionData?.lead?.writingStage || 'Completed manuscript',
          callReason:
            testCallReason.trim() ||
            (channel === 'live'
              ? 'Website live chat publishing options consultation'
              : 'SMM publishing options consultation'),
          agentId: activeVoiceConfig?.agentId,
          agentPhoneNumberId: activeVoiceConfig?.phoneNumberId,
          channel,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setTestCallResult(data);
        toast.success(`📞 Outbound call dialed to ${data.dialedPhone}! Ringing now...`, { duration: 8000 });
        await refreshSessionInspector(sessionId);
      } else {
        toast.error(data.error || 'Failed to place test call');
        setTestCallResult({ success: false, error: data.error });
      }
    } catch (e: any) {
      console.error('Direct dial error:', e);
      toast.error(e.message || 'Error placing test call');
      setTestCallResult({ success: false, error: e.message });
    } finally {
      setIsDialingTest(false);
    }
  };

  // Auto-scroll messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading, turnStatus]);

  // Send message to segregated /api/chat-to-call
  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend || inputValue).trim();
    if (!text || !sessionId) return;

    // Add user turn to chat window immediately
    const userMsg: Message = {
      id: `usr_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      role: 'user',
      text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputValue('');

    // Instant Mode: execute directly without delay
    if (simulationMode === 'instant' || !delayEnabled || configuredDelaySeconds <= 0) {
      setIsLoading(true);
      try {
        const res = await fetch('/api/chat-to-call', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sessionId,
            message: text,
            channel,
            visitor: {
              appId: channel === 'live' ? 'Website Live Chat (PPC Lab)' : 'SMM Chat Lab (Meta Sandbox)',
              pageUrl: channel === 'live' ? 'https://marketingandpublishinghousellc.com/publishing-plans' : undefined,
            },
          }),
        });
        const data = await res.json();
        if (data.success && data.reply) {
          const replies: string[] = data.replies && data.replies.length > 0 ? data.replies : [data.reply];
          for (const rep of replies) {
            setMessages((prev) => [
              ...prev,
              {
                id: `agt_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
                role: 'agent',
                text: rep,
                timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              },
            ]);
          }
          if (data.callTriggered) {
            toast.success(
              `📞 Live Outbound Call Triggered via ElevenLabs (${channel === 'live' ? 'Live Chat Agent' : 'SMM Agent'})!`,
              { duration: 6000 }
            );
          }
        } else {
          toast.error(data.error || 'Failed to get response');
        }
        await refreshSessionInspector(sessionId);
      } catch (err: any) {
        toast.error('Network error during chat');
      } finally {
        setIsLoading(false);
        setTimeout(() => inputRef.current?.focus(), 50);
      }
      return;
    }

    // -------------------------------------------------------------
    // Meta / Configured Delay Simulation (Silent Read + Typing + Debounce)
    // -------------------------------------------------------------
    pendingTextsRef.current.push(text);
    const count = pendingTextsRef.current.length;
    setBufferedCount(count);

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
      toast('🔄 Rapid message debounced! Timer reset.', { icon: '⏱️' });
    }

    const totalSecs = configuredDelaySeconds || (channel === 'live' ? 10 : 30);
    const { silentSeconds, typingSeconds } = calculatePhaseSplit(totalSecs);

    // Phase 1: Silent Reading Pause - Mark Seen, NO typing dots
    setTurnStatus('reading');
    let timeLeft = silentSeconds;
    setSecondsRemaining(timeLeft);

    countdownIntervalRef.current = setInterval(() => {
      timeLeft -= 1;
      setSecondsRemaining(Math.max(timeLeft, 0));
    }, 1000);

    debounceTimerRef.current = setTimeout(async () => {
      if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);

      // Phase 2: Typing dots active
      setTurnStatus('typing');
      let typingLeft = typingSeconds;
      setSecondsRemaining(typingLeft);

      countdownIntervalRef.current = setInterval(() => {
        typingLeft -= 1;
        setSecondsRemaining(Math.max(typingLeft, 0));
      }, 1000);

      const combinedText = pendingTextsRef.current.join('\n');
      pendingTextsRef.current = [];
      setBufferedCount(0);

      try {
        const fetchPromise = fetch('/api/chat-to-call', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sessionId,
            message: combinedText,
            channel,
            visitor: {
              appId: channel === 'live' ? 'Website Live Chat (PPC Lab)' : 'SMM Chat Lab (Meta Sandbox)',
              pageUrl: channel === 'live' ? 'https://marketingandpublishinghousellc.com/publishing-plans' : undefined,
            },
          }),
        }).then((res) => res.json());

        // Wait to simulate natural typing
        const typingWaitMs = Math.min(Math.max(typingSeconds * 1000, 2000), 7000);
        await new Promise((resolve) => setTimeout(resolve, typingWaitMs));
        const data = await fetchPromise;

        if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);

        if (data.success && data.reply) {
          const replies: string[] = data.replies && data.replies.length > 0 ? data.replies : [data.reply];
          for (let i = 0; i < replies.length; i++) {
            const rep = replies[i];
            if (i > 0) {
              setTurnStatus('typing');
              await new Promise((resolve) => setTimeout(resolve, 1800));
            }
            setMessages((prev) => [
              ...prev,
              {
                id: `agt_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
                role: 'agent',
                text: rep,
                timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              },
            ]);
          }

          if (data.callTriggered) {
            toast.success(
              `📞 Live Outbound Call Triggered via ElevenLabs (${channel === 'live' ? 'Live Chat Agent' : 'SMM Agent'})!`,
              { duration: 6000 }
            );
          }
        } else {
          toast.error(data.error || 'Failed to get response');
        }

        await refreshSessionInspector(sessionId);
      } catch (err: any) {
        toast.error('Network error during chat');
      } finally {
        if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
        setTurnStatus('idle');
        setSecondsRemaining(0);
        setTimeout(() => inputRef.current?.focus(), 50);
      }
    }, silentSeconds * 1000);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 lg:p-8 font-sans">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Top Header Banner with Channel Switcher */}
        <ChatToCallHeroBanner
          channel={channel}
          onChannelChange={handleChannelSwitch}
          onResetChat={() => initNewSession(channel)}
        />

        {/* Global Chat Config & Pacing Section */}
        <ChatConfigCard
          theme="dark"
          channel={channel}
          onConfigChanged={(cfg) => {
            setConfiguredDelaySeconds(cfg.delaySeconds);
            setDelayEnabled(cfg.delayEnabled);
            if (cfg.delayEnabled && cfg.delaySeconds > 0) {
              setSimulationMode('meta-delay');
            } else {
              setSimulationMode('instant');
            }
          }}
        />

        {/* Live Voice Agent & Caller ID Selector */}
        <ChatToCallConfigBar
          channel={channel}
          onConfigChanged={(cfg) => {
            setActiveVoiceConfig(cfg);
          }}
        />

        {/* Main Grid: Left Chat Sandbox (7 cols) / Right Context Inspector (5 cols) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Interactive Chat Box */}
          <div className="lg:col-span-7">
            <ChatToCallChatBox
              sessionId={sessionId}
              messages={messages}
              inputValue={inputValue}
              onInputChange={setInputValue}
              onSendMessage={handleSendMessage}
              isLoading={isLoading}
              simulationMode={simulationMode}
              onToggleSimulationMode={() => {
                clearSimulationTimers();
                const nextMode = simulationMode === 'meta-delay' ? 'instant' : 'meta-delay';
                setSimulationMode(nextMode);
                setDelayEnabled(nextMode === 'meta-delay');
                toast.success(
                  nextMode === 'meta-delay'
                    ? `⏱️ Delay Active (${configuredDelaySeconds}s)`
                    : '⚡ Instant Mode Active (~300ms)'
                );
              }}
              configuredDelaySeconds={configuredDelaySeconds}
              turnStatus={turnStatus}
              secondsRemaining={secondsRemaining}
              bufferedCount={bufferedCount}
              callTriggered={sessionData?.callTriggered}
              testPrompts={channel === 'live' ? LIVE_TEST_PROMPTS : SMM_TEST_PROMPTS}
              channel={channel}
              messagesEndRef={messagesEndRef}
              inputRef={inputRef}
            />
          </div>

          {/* Right Column: Live Context & ElevenLabs Transcript Inspector */}
          <div className="lg:col-span-5 space-y-4">
            {/* Live Chat-to-Call State Card */}
            <ChatToCallStateCard
              sessionData={sessionData}
              isRefreshing={isRefreshingData}
              onRefresh={() => refreshSessionInspector(sessionId)}
            />

            {/* Direct Outbound Dial Test Card */}
            <ChatToCallDirectDialCard
              channel={channel}
              activeVoiceConfig={activeVoiceConfig}
              testPhone={testPhone}
              testName={testName}
              testTopic={testTopic}
              testWritingStage={testWritingStage}
              testCallReason={testCallReason}
              onPhoneChange={setTestPhone}
              onNameChange={setTestName}
              onTopicChange={setTestTopic}
              onWritingStageChange={setTestWritingStage}
              onCallReasonChange={setTestCallReason}
              isDialingTest={isDialingTest}
              testCallResult={testCallResult}
              onDirectTestCall={handleDirectTestCall}
            />

            {/* ElevenLabs Dynamic Context Transcript */}
            <ChatToCallTranscriptCard
              activeAgentId={sessionData?.activeAgentId}
              fullChatTranscript={sessionData?.fullChatTranscript}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
