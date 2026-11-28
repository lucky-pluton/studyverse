import React, { useEffect, useState } from 'react';
import { Timer } from 'lucide-react';
import { getTimerStatus, subscribeTimerStatus, toggleStudyTimers } from './timerLauncher';

const DOT: Record<string, string> = {
  focus: 'bg-emerald-500 animate-pulse',
  break: 'bg-amber-500 animate-pulse',
  stopwatch: 'bg-amber-500 animate-pulse',
};

/**
 * Opens and closes the study timers. In the left navigation rail ('rail') it is an icon with a
 * small dot while a timer runs and the time in its hover label.
 */
export const TimerLauncherButton: React.FC<{ variant?: 'pill' | 'rail' }> = ({ variant = 'pill' }) => {
  const [status, setStatus] = useState(getTimerStatus);
  useEffect(() => subscribeTimerStatus(setStatus), []);
  const running = status.tone !== 'idle';
  const common = {
    type: 'button' as const,
    onClick: toggleStudyTimers,
    'aria-label': status.open ? 'Close Study Timers' : 'Open Study Timers',
    'aria-expanded': status.open,
  };

  if (variant === 'rail') {
    return (
      <button
        {...common}
        className={`relative group w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
          status.open ? 'bg-[#2d5a43] text-white' : 'text-[#2d5a43] hover:bg-[#e7efe9]'
        }`}
      >
        <Timer className="w-5 h-5" />
        {running && (
          <span className={`absolute top-1.5 right-1.5 w-2 h-2 rounded-full ring-2 ring-[#faf7f2] ${DOT[status.tone]}`} aria-hidden="true" />
        )}
        <span className="rail-tip">{running ? `Study timers · ${status.time}` : 'Study timers'}</span>
      </button>
    );
  }

  return (
    <button
      {...common}
      title="Study timers"
      className={`h-[38px] min-w-[38px] px-2.5 flex items-center justify-center gap-1.5 rounded-2xl backdrop-blur-md border shadow-lg hover:shadow-xl transition-all cursor-pointer ${
        status.open ? 'bg-[#2d5a43] border-[#2d5a43] text-white' : 'bg-white/95 border-[#cbe1d5] text-[#2d5a43] hover:bg-[#edf5f0]'
      }`}
    >
      {running && <span className={`w-2 h-2 rounded-full ${DOT[status.tone]}`} aria-hidden="true" />}
      <Timer className="w-4 h-4" />
      {running && <span className="font-mono-timer text-xs font-bold tracking-tight">{status.time}</span>}
    </button>
  );
};
