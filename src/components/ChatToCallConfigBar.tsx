'use client';

import React, { useState, useEffect, useTransition } from 'react';
import {
  Bot,
  Phone,
  Check,
  ChevronDown,
  RefreshCw,
  Sparkles,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  getChatToCallConfig,
  saveChatToCallConfig,
  ChatToCallConfigResponse,
} from '@/actions/chatToCallConfig.actions';

interface ChatToCallConfigBarProps {
  channel?: 'live' | 'smm';
  onConfigChanged?: (config: {
    agentId: string;
    agentName: string;
    phoneNumberId: string;
    phoneNumber: string;
  }) => void;
}

export default function ChatToCallConfigBar({ channel = 'live', onConfigChanged }: ChatToCallConfigBarProps) {
  const [config, setConfig] = useState<ChatToCallConfigResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isPending, startTransition] = useTransition();

  const [agentDropdownOpen, setAgentDropdownOpen] = useState(false);
  const [phoneDropdownOpen, setPhoneDropdownOpen] = useState(false);

  // Load config on mount or channel switch
  const loadConfig = async () => {
    setIsLoading(true);
    try {
      const res = await getChatToCallConfig(channel);
      if (res.success) {
        setConfig(res);
        if (onConfigChanged) {
          onConfigChanged({
            agentId: res.agentId,
            agentName: res.agentName,
            phoneNumberId: res.phoneNumberId,
            phoneNumber: res.phoneNumber,
          });
        }
      } else {
        toast.error('Could not load voice credentials');
      }
    } catch (e: any) {
      console.error('Error loading config:', e);
      toast.error('Failed to load ElevenLabs configuration');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadConfig();
  }, [channel]);

  // Handle switching agent
  const handleSelectAgent = (agent: { agent_id: string; name: string }) => {
    if (!config) return;
    setAgentDropdownOpen(false);

    if (agent.agent_id === config.agentId) return;

    startTransition(async () => {
      const res = await saveChatToCallConfig({
        channel,
        agentId: agent.agent_id,
        phoneNumberId: config.phoneNumberId,
        agentName: agent.name,
        phoneNumber: config.phoneNumber,
      });

      if (res.success) {
        setConfig((prev) =>
          prev
            ? {
                ...prev,
                agentId: agent.agent_id,
                agentName: agent.name,
              }
            : null
        );
        toast.success(`Active Agent updated to: ${agent.name}`, { icon: '🤖' });
        if (onConfigChanged) {
          onConfigChanged({
            agentId: agent.agent_id,
            agentName: agent.name,
            phoneNumberId: config.phoneNumberId,
            phoneNumber: config.phoneNumber,
          });
        }
      } else {
        toast.error(res.error || 'Failed to update agent');
      }
    });
  };

  // Handle switching phone number
  const handleSelectPhone = (phone: {
    phone_number_id: string;
    phone_number: string;
    label?: string;
  }) => {
    if (!config) return;
    setPhoneDropdownOpen(false);

    if (phone.phone_number_id === config.phoneNumberId) return;

    startTransition(async () => {
      const res = await saveChatToCallConfig({
        channel,
        agentId: config.agentId,
        phoneNumberId: phone.phone_number_id,
        agentName: config.agentName,
        phoneNumber: phone.phone_number,
      });

      if (res.success) {
        setConfig((prev) =>
          prev
            ? {
                ...prev,
                phoneNumberId: phone.phone_number_id,
                phoneNumber: phone.phone_number,
              }
            : null
        );
        toast.success(`Caller ID updated to: ${phone.phone_number}`, { icon: '📞' });
        if (onConfigChanged) {
          onConfigChanged({
            agentId: config.agentId,
            agentName: config.agentName,
            phoneNumberId: phone.phone_number_id,
            phoneNumber: phone.phone_number,
          });
        }
      } else {
        toast.error(res.error || 'Failed to update phone number');
      }
    });
  };

  if (isLoading) {
    return (
      <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 flex items-center justify-between shadow-lg animate-pulse">
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <RefreshCw className="w-4 h-4 animate-spin text-indigo-400" />
          Loading ElevenLabs Voice Agent & Caller ID credentials for {channel === 'live' ? 'Live Chat' : 'SMM Chat'}...
        </div>
      </div>
    );
  }

  const isLive = channel === 'live';

  return (
    <div className={`border rounded-2xl p-4 shadow-xl space-y-3 relative z-30 transition-all ${
      isLive 
        ? 'bg-gradient-to-r from-slate-950 via-slate-900 to-amber-950/30 border-amber-500/30'
        : 'bg-gradient-to-r from-slate-950 via-slate-900 to-indigo-950/40 border-slate-800/80'
    }`}>
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-800/80">
        <div className="flex items-center gap-2.5">
          <div className={`w-8 h-8 rounded-xl border flex items-center justify-center shadow-sm ${
            isLive ? 'bg-amber-500/10 border-amber-400/30 text-amber-400' : 'bg-indigo-500/10 border-indigo-400/30 text-indigo-400'
          }`}>
            <Settings className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h4 className="text-xs sm:text-sm font-bold text-white">
                {isLive ? '🌐 Live Chat Voice Agent & Caller ID' : '💬 SMM Social Voice Agent & Caller ID'}
              </h4>
              <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold border ${
                isLive
                  ? 'bg-amber-500/20 text-amber-300 border-amber-400/30'
                  : 'bg-indigo-500/20 text-indigo-300 border-indigo-400/30'
              }`}>
                {isLive ? 'Website / PPC' : 'Messenger / IG'}
              </span>
              <span className={`text-[10px] px-2 py-0.5 rounded-md font-semibold ${
                isLive
                  ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-500/30'
                  : 'bg-blue-950/60 text-blue-300 border border-blue-500/30'
              }`}>
                {isLive 
                  ? 'Rates: $299 Ballpark • $699 / $999 / $1,799' 
                  : 'Rates: $199 Ballpark • $199 / $399 / $599'}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Select which ElevenLabs Voice Agent the AI triggers when an outbound call connects for this channel.
            </p>
          </div>
        </div>

        <button
          onClick={loadConfig}
          disabled={isPending || isLoading}
          className="self-start md:self-auto flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-700 border border-slate-700/80 text-slate-300 text-xs font-medium transition-all active:scale-95 disabled:opacity-50"
          title="Reload agents and phone numbers from ElevenLabs"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isPending ? 'animate-spin text-indigo-400' : ''}`} />
          {isPending ? 'Updating...' : 'Refresh API'}
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pt-1">
        {/* Agent Selector Dropdown */}
        <div className="relative">
          <label className="text-[10px] uppercase font-bold text-slate-400 block mb-1.5 flex items-center gap-1.5">
            <Bot className="w-3.5 h-3.5 text-indigo-400" />
            Active ElevenLabs Agent
          </label>
          <button
            type="button"
            onClick={() => {
              setAgentDropdownOpen(!agentDropdownOpen);
              setPhoneDropdownOpen(false);
            }}
            disabled={isPending}
            className="w-full flex items-center justify-between px-3.5 py-2.5 bg-slate-900/90 hover:bg-slate-850 border border-slate-700/80 hover:border-indigo-500/60 rounded-xl text-xs font-semibold text-white shadow-sm transition-all focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
          >
            <div className="flex items-center gap-2 truncate">
              <span className="w-2 h-2 rounded-full bg-emerald-400 flex-shrink-0 animate-pulse"></span>
              <span className="truncate">{config?.agentName || 'Select Agent'}</span>
              <span className="text-[10px] text-slate-500 font-mono hidden sm:inline truncate">
                ({config?.agentId?.slice(0, 14)}...)
              </span>
            </div>
            <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${agentDropdownOpen ? 'rotate-180 text-indigo-400' : ''}`} />
          </button>

          {agentDropdownOpen && (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setAgentDropdownOpen(false)}></div>
              <div className="absolute left-0 mt-1.5 w-full bg-slate-900 border border-slate-700 rounded-xl shadow-2xl z-40 py-1.5 max-h-64 overflow-y-auto backdrop-blur-md">
                <div className="px-3 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider border-b border-slate-800">
                  Select Workspace Agent ({config?.agents?.length || 0})
                </div>
                {config?.agents && config.agents.length > 0 ? (
                  config.agents.map((agent) => {
                    const isSelected = agent.agent_id === config.agentId;
                    return (
                      <button
                        key={agent.agent_id}
                        type="button"
                        onClick={() => handleSelectAgent(agent)}
                        className={`w-full text-left px-3.5 py-2 text-xs transition-colors flex items-center justify-between hover:bg-indigo-600/20 ${
                          isSelected ? 'bg-indigo-600/30 text-indigo-200 font-bold' : 'text-slate-200'
                        }`}
                      >
                        <div className="truncate pr-2">
                          <span className="block truncate">{agent.name}</span>
                          <span className="text-[10px] text-slate-400 font-mono block truncate">{agent.agent_id}</span>
                        </div>
                        {isSelected && <Check className="w-4 h-4 text-emerald-400 flex-shrink-0" />}
                      </button>
                    );
                  })
                ) : (
                  <div className="px-4 py-3 text-xs text-slate-400 text-center">No agents found in ElevenLabs</div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Caller ID Phone Number Selector Dropdown */}
        <div className="relative">
          <label className="text-[10px] uppercase font-bold text-slate-400 block mb-1.5 flex items-center gap-1.5">
            <Phone className="w-3.5 h-3.5 text-emerald-400" />
            Outbound Caller ID Phone Number
          </label>
          <button
            type="button"
            onClick={() => {
              setPhoneDropdownOpen(!phoneDropdownOpen);
              setAgentDropdownOpen(false);
            }}
            disabled={isPending}
            className="w-full flex items-center justify-between px-3.5 py-2.5 bg-slate-900/90 hover:bg-slate-850 border border-slate-700/80 hover:border-emerald-500/60 rounded-xl text-xs font-semibold text-white shadow-sm transition-all focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
          >
            <div className="flex items-center gap-2 truncate">
              <span className="w-2 h-2 rounded-full bg-emerald-400 flex-shrink-0"></span>
              <span className="truncate">{config?.phoneNumber || 'Select Phone Number'}</span>
              <span className="text-[10px] text-slate-500 font-mono hidden sm:inline truncate">
                ({config?.phoneNumberId?.slice(0, 14)}...)
              </span>
            </div>
            <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${phoneDropdownOpen ? 'rotate-180 text-emerald-400' : ''}`} />
          </button>

          {phoneDropdownOpen && (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setPhoneDropdownOpen(false)}></div>
              <div className="absolute left-0 mt-1.5 w-full bg-slate-900 border border-slate-700 rounded-xl shadow-2xl z-40 py-1.5 max-h-64 overflow-y-auto backdrop-blur-md">
                <div className="px-3 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider border-b border-slate-800">
                  Select Provisioned Number ({config?.phoneNumbers?.length || 0})
                </div>
                {config?.phoneNumbers && config.phoneNumbers.length > 0 ? (
                  config.phoneNumbers.map((phone) => {
                    const isSelected = phone.phone_number_id === config.phoneNumberId;
                    return (
                      <button
                        key={phone.phone_number_id}
                        type="button"
                        onClick={() => handleSelectPhone(phone)}
                        className={`w-full text-left px-3.5 py-2 text-xs transition-colors flex items-center justify-between hover:bg-emerald-600/20 ${
                          isSelected ? 'bg-emerald-600/30 text-emerald-200 font-bold' : 'text-slate-200'
                        }`}
                      >
                        <div className="truncate pr-2">
                          <span className="block truncate font-mono text-white">
                            {phone.phone_number}
                            {phone.label && (
                              <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-sans">
                                {phone.label}
                              </span>
                            )}
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono block truncate">{phone.phone_number_id}</span>
                        </div>
                        {isSelected && <Check className="w-4 h-4 text-emerald-400 flex-shrink-0" />}
                      </button>
                    );
                  })
                ) : (
                  <div className="px-4 py-3 text-xs text-slate-400 text-center">No phone numbers found in ElevenLabs</div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
