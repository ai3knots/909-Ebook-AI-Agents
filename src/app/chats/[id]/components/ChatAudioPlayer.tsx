'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Play, Pause, Volume2, Download, AlertCircle } from 'lucide-react';

interface ChatAudioPlayerProps {
  url: string;
  name?: string;
  isUser: boolean;
  isAdmin?: boolean;
  platform?: 'messenger' | 'instagram' | 'web';
}

function formatTime(seconds: number): string {
  if (isNaN(seconds) || !isFinite(seconds)) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export default function ChatAudioPlayer({
  url,
  name,
  isUser,
  isAdmin = false,
  platform = 'messenger',
}: ChatAudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [hasError, setHasError] = useState(false);

  // Outbound sender bubbles (right) use colored/dark backgrounds; incoming visitor bubbles (left) use light surfaces
  const isDarkBubble = !isUser || Boolean(isAdmin && false);
  void platform;

  const togglePlay = () => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
    } else {
      audioRef.current.play().catch((err) => {
        console.warn('Audio play failed:', err);
        setHasError(true);
      });
    }
  };

  const handleTimeUpdate = () => {
    if (audioRef.current) {
      setCurrentTime(audioRef.current.currentTime);
    }
  };

  const handleLoadedMetadata = () => {
    if (audioRef.current) {
      setDuration(audioRef.current.duration || 0);
      setHasError(false);
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const time = parseFloat(e.target.value);
    setCurrentTime(time);
    if (audioRef.current) {
      audioRef.current.currentTime = time;
    }
  };

  const toggleSpeed = () => {
    if (!audioRef.current) return;
    const speeds = [1, 1.5, 2];
    const nextIndex = (speeds.indexOf(playbackRate) + 1) % speeds.length;
    const nextRate = speeds[nextIndex];
    audioRef.current.playbackRate = nextRate;
    setPlaybackRate(nextRate);
  };

  const progressPercent = duration > 0 ? (currentTime / duration) * 100 : 0;

  // Visual waveform bars
  const waveformBars = [40, 75, 55, 90, 60, 80, 45, 95, 65, 85, 50, 70, 90, 60, 40];

  return (
    <div
      className={`rounded-2xl p-3 sm:p-3.5 my-1.5 transition-all select-none ${
        isDarkBubble
          ? 'bg-black/15 text-white border border-white/15 backdrop-blur-xs'
          : 'bg-white text-slate-800 border border-slate-200/80 shadow-xs'
      }`}
    >
      <audio
        ref={audioRef}
        src={url}
        preload="metadata"
        onTimeUpdate={handleTimeUpdate}
        onLoadedMetadata={handleLoadedMetadata}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
        }}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onError={() => setHasError(true)}
      />

      <div className="flex items-center gap-3">
        {/* Play / Pause Circular Button */}
        <button
          type="button"
          onClick={togglePlay}
          className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-transform active:scale-95 shadow-sm cursor-pointer ${
            isDarkBubble
              ? 'bg-white text-slate-900 hover:bg-slate-100'
              : platform === 'messenger'
              ? 'bg-[#0084FF] text-white hover:bg-blue-600'
              : platform === 'instagram'
              ? 'bg-gradient-to-tr from-[#833ab4] via-[#c13584] to-[#fd1d1d] text-white'
              : 'bg-amber-600 text-white hover:bg-amber-700'
          }`}
          title={isPlaying ? 'Pause' : 'Play audio'}
        >
          {isPlaying ? (
            <Pause size={17} className="fill-current" />
          ) : (
            <Play size={17} className="fill-current ml-0.5" />
          )}
        </button>

        {/* Audio Information & Interactive Scrubber */}
        <div className="flex-1 min-w-0 space-y-1">
          <div className="flex items-center justify-between text-[11px] font-bold">
            <span className="flex items-center gap-1.5 truncate">
              <Volume2 size={13} className={isDarkBubble ? 'text-white/80' : 'text-slate-500'} />
              <span className="truncate">{name || 'Voice Message'}</span>
            </span>
            <span className={`font-mono text-[10px] ${isDarkBubble ? 'text-white/80' : 'text-slate-500'}`}>
              {formatTime(currentTime)} / {formatTime(duration)}
            </span>
          </div>

          {/* Interactive Progress Slider with Simulated Waveform */}
          <div className="relative flex items-center h-4 group cursor-pointer">
            {/* Waveform graphic overlay */}
            <div className="absolute inset-0 flex items-center justify-between gap-1 px-1 pointer-events-none opacity-40 group-hover:opacity-60 transition-opacity">
              {waveformBars.map((h, i) => {
                const barPercent = (i / waveformBars.length) * 100;
                const isPassed = barPercent <= progressPercent;
                return (
                  <span
                    key={i}
                    style={{ height: `${h}%` }}
                    className={`w-1 rounded-full transition-colors ${
                      isPassed
                        ? isDarkBubble
                          ? 'bg-white'
                          : 'bg-[#0084FF]'
                        : isDarkBubble
                        ? 'bg-white/40'
                        : 'bg-slate-300'
                    }`}
                  />
                );
              })}
            </div>

            <input
              type="range"
              min="0"
              max={duration || 100}
              step="0.05"
              value={currentTime}
              onChange={handleSeek}
              disabled={duration === 0}
              className="w-full h-1.5 bg-transparent appearance-none cursor-pointer z-10 focus:outline-none"
            />
          </div>
        </div>

        {/* Right Action: Speed Switch & Download */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={toggleSpeed}
            className={`px-1.5 py-0.5 rounded text-[10px] font-black transition-colors cursor-pointer ${
              isDarkBubble
                ? 'bg-white/20 text-white hover:bg-white/30'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
            title="Adjust playback speed"
          >
            {playbackRate}x
          </button>

          <a
            href={url}
            download={name || 'voice-note.mp3'}
            target="_blank"
            rel="noopener noreferrer"
            className={`p-1.5 rounded-lg transition-colors ${
              isDarkBubble
                ? 'text-white/80 hover:text-white hover:bg-white/20'
                : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
            }`}
            title="Download or open audio file"
          >
            <Download size={14} />
          </a>
        </div>
      </div>

      {hasError && (
        <div className="mt-2 pt-2 border-t border-rose-300/30 flex items-center gap-1.5 text-rose-500 text-[10px] font-semibold">
          <AlertCircle size={12} className="shrink-0" />
          <span>Cannot stream audio directly in browser.</span>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-rose-700 ml-1 font-bold"
          >
            Open Audio Link ↗
          </a>
        </div>
      )}
    </div>
  );
}
