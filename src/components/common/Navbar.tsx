import React, { useState, useEffect, useRef } from 'react';
import {
  Volume2,
  VolumeX,
  Users,
  Sun,
  Sunset,
  Moon,
  LogOut,
  TrendingUp,
  X,
  Clock,
  Compass,
  Maximize,
  Minimize,
  Check,
} from 'lucide-react';
import type { LocationId, StudentPresence, TimeOfDay } from '../../types/studyverse';
import { ALL_CAMPUS_NAV_ITEMS, type CampusNavigationItem } from '../../constants/locations';
import { soundService } from '../../services/soundService';
import { AvatarRenderer } from './AvatarRenderer';
import { ConnectionModal } from './ConnectionModal';
import { TimerLauncherButton } from '../study/TimerLauncherButton';

interface NavbarProps {
  currentLocation: LocationId;
  onNavigate: (loc: LocationId) => void;
  currentUser: StudentPresence;
  onExitCampus: () => void;
  timeOfDay: TimeOfDay;
  onChangeTimeOfDay: (time: TimeOfDay) => void;
  stats: {
    totalOnline: number;
    libraryCount: number;
    lhcCount: number;
    banyanCount: number;
    oatCount: number;
    cafeCount: number;
    parkCount: number;
    gcCount: number;
  };
  isDnd?: boolean;
  onToggleDnd?: () => void;
  onEditAvatar?: () => void;
}

interface LocationOption {
  id: LocationId;
  name: string;
  icon: string;
  category: string;
  tagline: string;
  statKey: keyof NavbarProps['stats'];
}

const SEVEN_CAMPUS_LOCATIONS: LocationOption[] = [
  {
    id: 'library',
    name: 'Central Library',
    icon: '🏛️',
    category: 'Academic',
    tagline: 'Quiet reference stacks & desks',
    statKey: 'libraryCount',
  },
  {
    id: 'lhc',
    name: 'Lecture Hall Complex',
    icon: '🎓',
    category: 'Academic',
    tagline: 'Tiered amphitheatre desks',
    statKey: 'lhcCount',
  },
  {
    id: 'banyan',
    name: 'Banyan Tree',
    icon: '🌳',
    category: 'Outdoor',
    tagline: 'Ancient shady canopy grove',
    statKey: 'banyanCount',
  },
  {
    id: 'oat',
    name: 'Open Air Theatre',
    icon: '🎭',
    category: 'Iconic Landmark',
    tagline: 'Open amphitheatre tiers',
    statKey: 'oatCount',
  },
  {
    id: 'cafe',
    name: 'Campus Café',
    icon: '☕',
    category: 'Cafeteria',
    tagline: 'Coffee tables & casual focus',
    statKey: 'cafeCount',
  },
  {
    id: 'park',
    name: 'Sangam Gardens',
    icon: '🌿',
    category: 'Outdoor',
    tagline: 'Garden pavilion & flower benches',
    statKey: 'parkCount',
  },
  {
    id: 'gc',
    name: 'Gajendra Circle',
    icon: '🐘',
    category: 'Iconic Landmark',
    tagline: 'Elephant statue plaza benches',
    statKey: 'gcCount',
  },
];

export const Navbar: React.FC<NavbarProps> = ({
  currentLocation,
  onNavigate,
  currentUser,
  onExitCampus,
  timeOfDay,
  onChangeTimeOfDay,
  stats,
  isDnd = false,
  onToggleDnd,
  onEditAvatar,
}) => {
  const [isMuted, setIsMuted] = useState(soundService.getIsMuted());
  const [volume, setVolume] = useState(soundService.getVolume());
  const [showVolumeSlider, setShowVolumeSlider] = useState(false);
  const [showConnectionModal, setShowConnectionModal] = useState(false);
  const [selectedUpcomingItem, setSelectedUpcomingItem] = useState<CampusNavigationItem | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(typeof document !== 'undefined' ? !!document.fullscreenElement : false);
  const [isLocationDropdownOpen, setIsLocationDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleFsChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  // Close dropdown on click outside or Escape key
  useEffect(() => {
    if (!isLocationDropdownOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsLocationDropdownOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsLocationDropdownOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isLocationDropdownOpen]);

  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  const handleToggleSound = () => {
    const muted = soundService.toggleMute();
    setIsMuted(muted);
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    setVolume(val);
    soundService.setVolume(val);
    if (isMuted && val > 0) {
      soundService.toggleMute();
      setIsMuted(false);
    }
  };

  const cycleTimeOfDay = () => {
    if (timeOfDay === 'day') onChangeTimeOfDay('sunset');
    else if (timeOfDay === 'sunset') onChangeTimeOfDay('night');
    else onChangeTimeOfDay('day');
  };

  const isAtCampus = currentLocation === 'campus' || currentLocation === 'city';
  const activeStudyLoc = SEVEN_CAMPUS_LOCATIONS.find((loc) => loc.id === currentLocation);

  const currentDisplay = isAtCampus
    ? {
        name: 'Campus Map',
        icon: '🗺️',
      }
    : {
        name: activeStudyLoc?.name || 'Central Library',
        icon: activeStudyLoc?.icon || '🏛️',
      };

  // icon buttons in the left navigation rail; each shows its name on hover
  const railBtn =
    'relative group w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer text-[#2d5a43] hover:bg-[#e7efe9]';

  return (
    <>
      {/* TOP BAR: only the student's profile, at the left */}
      <header className="sticky top-0 z-40 w-full backdrop-blur-md bg-[#faf7f2]/95 border-b border-[#dce7e1] shadow-2xs transition-colors">
        <div className="w-full px-3 sm:px-4 h-14 flex items-center">
          <button
            type="button"
            onClick={() => {
              if (onEditAvatar) onEditAvatar();
              else window.dispatchEvent(new CustomEvent('studyverse:open-avatar-customizer'));
            }}
            className="flex items-center gap-2 py-1 pl-1 pr-2.5 rounded-xl hover:bg-[#eaf3ee] transition-all cursor-pointer group text-left"
            title="Click to customize your student avatar & status"
          >
            <div className="relative w-9 h-9 rounded-full overflow-hidden bg-[#e0eee6] border border-[#bcd2c6] group-hover:border-[#2d5a43] flex items-center justify-center shrink-0 shadow-2xs transition-all">
              <AvatarRenderer config={currentUser.avatarConfig} size="xs" showProp={false} />
            </div>
            <div className="flex flex-col text-left min-w-0">
              <span className="text-sm font-semibold text-[#1f3529] group-hover:text-[#2d5a43] leading-tight truncate max-w-[180px] flex items-center gap-1">
                <span className="truncate">{currentUser.name}</span>
                {isDnd && <span title="Do Not Disturb Active" className="text-[11px]">🌙</span>}
              </span>
              <span className="text-[10px] text-[#55695d] flex items-center gap-1">
                <span>Edit Avatar</span>
                <span className="opacity-0 group-hover:opacity-100 transition-opacity">✏️</span>
              </span>
            </div>
          </button>
        </div>
      </header>

      {/* LEFT NAVIGATION RAIL: every other control as an icon */}
      <nav
        aria-label="Campus controls"
        className="fixed left-0 top-14 bottom-0 z-50 w-12 sm:w-16 flex flex-col items-center gap-1 py-3 bg-[#faf7f2]/95 backdrop-blur-md border-r border-[#dce7e1]"
      >
        {/* Home: back to the campus map */}
        <button
          type="button"
          onClick={() => onNavigate('campus')}
          className="relative group w-10 h-10 rounded-xl bg-[#2d5a43] flex items-center justify-center text-white shadow-xs hover:scale-105 transition-transform cursor-pointer mb-1"
          title="Return to Campus Map Overview"
        >
          <span className="text-base">🏛️</span>
          <span className="rail-tip">Sahej-Shala · Campus Map</span>
        </button>

        {/* Go to a study place */}
        <div className="relative" ref={dropdownRef}>
          <button
            type="button"
            data-testid="location-dropdown-trigger"
            onClick={() => setIsLocationDropdownOpen((prev) => !prev)}
            aria-expanded={isLocationDropdownOpen}
            aria-haspopup="listbox"
            aria-label={`Go to a place (now: ${currentDisplay.name})`}
            className={`${railBtn} ${isLocationDropdownOpen ? 'bg-[#e5eee8] ring-1 ring-[#2d5a43]/30' : ''}`}
          >
            <span className="text-lg leading-none">{currentDisplay.icon}</span>
            {!isLocationDropdownOpen && <span className="rail-tip">{currentDisplay.name} · go to a place</span>}
          </button>

          {/* Places menu, opening to the right of the rail */}
          {isLocationDropdownOpen && (
            <div
              role="listbox"
              aria-label="Campus Destinations"
              className="absolute left-full ml-3 top-0 w-[calc(100vw-5rem)] xs:w-72 sm:w-80 max-w-xs sm:max-w-none bg-[#fffdfa] border border-[#d6e3db] rounded-2xl shadow-xl z-50 overflow-hidden py-1.5 animate-in fade-in zoom-in-95 duration-150"
            >
                  {/* Menu Header */}
                  <div className="px-3.5 py-1.5 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[#637b6d] border-b border-[#edf3ef]">
                    <span>Campus Destinations</span>
                    <span className="text-[9.5px] font-medium normal-case text-[#7b9184]">7 locations</span>
                  </div>

                  {/* Campus Map Option */}
                  <div className="p-1.5 pb-1">
                    <button
                      type="button"
                      role="option"
                      aria-selected={isAtCampus}
                      onClick={() => {
                        onNavigate('campus');
                        setIsLocationDropdownOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2 text-left text-xs rounded-xl transition-colors cursor-pointer ${
                        isAtCampus
                          ? 'bg-[#e5eee8] font-semibold text-[#1b3e2b]'
                          : 'text-[#2e4236] hover:bg-[#edf4f0]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="text-base shrink-0">🗺️</span>
                        <div className="truncate">
                          <div className="font-serif-title text-xs font-semibold text-[#1b3627]">Campus Map</div>
                          <div className="text-[10px] text-[#6b8275] truncate">Interactive aerial overview of IIT Madras</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 ml-2">
                        {isAtCampus && <Check className="w-4 h-4 text-[#2d5a43] shrink-0" />}
                      </div>
                    </button>
                  </div>

                  <div className="border-t border-[#edf3ef]" />

                  {/* Scrollable list of 7 Study Locations */}
                  <div className="p-1.5 max-h-[290px] overflow-y-auto space-y-0.5">
                    {SEVEN_CAMPUS_LOCATIONS.map((loc) => {
                      const isActive = currentLocation === loc.id;
                      const count = stats[loc.statKey] || 0;
                      return (
                        <button
                          key={loc.id}
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          data-nav-id={loc.id}
                          onClick={() => {
                            onNavigate(loc.id);
                            setIsLocationDropdownOpen(false);
                          }}
                          className={`w-full flex items-center justify-between px-3 py-2 text-left text-xs rounded-xl transition-colors cursor-pointer group ${
                            isActive
                              ? 'bg-[#e5eee8] font-semibold text-[#1b3e2b]'
                              : 'text-[#2c4034] hover:bg-[#edf4f0]'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="text-base shrink-0 group-hover:scale-110 transition-transform">
                              {loc.icon}
                            </span>
                            <div className="truncate">
                              <div className="font-serif-title text-xs text-[#1b3627]">
                                <span className={isActive ? 'font-bold' : 'font-medium'}>{loc.name}</span>
                              </div>
                              <div className="text-[10px] text-[#6b8275] truncate">
                                {loc.category} • {loc.tagline}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0 ml-2">
                            <span
                              className={`text-[9.5px] px-1.5 py-0.5 rounded-full font-bold ${
                                isActive
                                  ? 'bg-white text-[#2d5a43] shadow-2xs'
                                  : count > 0
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-[#edf3ee] text-[#718579]'
                              }`}
                            >
                              {count} {count === 1 ? 'student' : 'students'}
                            </span>
                            {isActive && <Check className="w-4 h-4 text-[#2d5a43] shrink-0" />}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Upcoming Zones Section in Dropdown */}
                  <div className="border-t border-[#edf3ef] px-3.5 py-2 bg-[#fbf9f5] flex items-center justify-between text-[10.5px] text-[#708477]">
                    <span className="font-semibold text-[9.5px] uppercase tracking-wider text-[#869b8f]">
                      Upcoming Zones
                    </span>
                    <div className="flex items-center gap-1.5">
                      {ALL_CAMPUS_NAV_ITEMS.filter((i) => !i.isAvailable).map((upcoming) => (
                        <button
                          key={upcoming.id}
                          type="button"
                          onClick={() => {
                            setSelectedUpcomingItem(upcoming);
                            setIsLocationDropdownOpen(false);
                          }}
                          className="hover:bg-[#eae3d8] px-1.5 py-0.5 rounded-md transition-colors text-xs cursor-pointer flex items-center gap-1"
                          title={`${upcoming.name} (${upcoming.statusBadge})`}
                        >
                          <span>{upcoming.icon}</span>
                          <span className="text-[10px] text-[#6b5847] hidden sm:inline">{upcoming.shortName}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
          )}
        </div>

        {/* Students online */}
        <button
          type="button"
          onClick={() => setShowConnectionModal(true)}
          className={railBtn}
          aria-label={`${stats.totalOnline} on campus`}
        >
          <Users className="w-5 h-5" />
          <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-emerald-500 text-white text-[9px] font-bold flex items-center justify-center">
            {stats.totalOnline}
          </span>
          <span className="rail-tip">{stats.totalOnline} on campus</span>
        </button>

        <div className="w-7 h-px bg-[#dce7e1] my-1" aria-hidden="true" />

        {/* Study timers */}
        <TimerLauncherButton variant="rail" />

        {/* Study statistics */}
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent('studyverse:open-timer-stats'))}
          className={railBtn}
          aria-label="Open Study Statistics"
        >
          <TrendingUp className="w-5 h-5" />
          <span className="rail-tip">Stats</span>
        </button>

        {/* Do Not Disturb */}
        <button
          type="button"
          onClick={onToggleDnd}
          aria-label="Toggle Do Not Disturb Mode"
          aria-pressed={isDnd}
          className={`${railBtn} ${isDnd ? '!bg-[#253f31] !text-amber-200' : ''}`}
        >
          <Moon className={`w-5 h-5 ${isDnd ? 'fill-amber-300 text-amber-300' : ''}`} />
          <span className="rail-tip">{isDnd ? 'Do Not Disturb: on' : 'Do Not Disturb'}</span>
        </button>

        {/* Ambient sound, with a volume slider on hover */}
        <div className="relative" onMouseLeave={() => setShowVolumeSlider(false)}>
          <button
            type="button"
            onClick={handleToggleSound}
            onMouseEnter={() => setShowVolumeSlider(true)}
            aria-label={isMuted ? 'Play ambient campus soundscape' : 'Mute ambient soundscape'}
            className={`${railBtn} ${isMuted ? '!text-[#938576]' : ''}`}
          >
            {isMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
          </button>
          {showVolumeSlider && (
            <div className="absolute left-full top-0 pl-3 z-50">
              <div className="p-3 bg-[#fffdf9] rounded-xl border border-[#d5e2d9] shadow-lg flex flex-col gap-2 w-40 animate-in fade-in">
                <div className="flex justify-between items-center text-[10px] text-[#4d6657] font-medium">
                  <span>Campus sound</span>
                  <span>{isMuted ? 'Muted' : `${Math.round(volume * 100)}%`}</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={volume}
                  onChange={handleVolumeChange}
                  className="w-full accent-[#2d5a43] cursor-pointer"
                  aria-label="Campus sound volume"
                />
              </div>
            </div>
          )}
        </div>

        {/* Day, sunset or night */}
        <button type="button" onClick={cycleTimeOfDay} className={railBtn} aria-label={`Campus atmosphere: ${timeOfDay}`}>
          {timeOfDay === 'day' && <Sun className="w-5 h-5 text-amber-600" />}
          {timeOfDay === 'sunset' && <Sunset className="w-5 h-5 text-rose-500" />}
          {timeOfDay === 'night' && <Moon className="w-5 h-5 text-indigo-500" />}
          <span className="rail-tip">{timeOfDay === 'day' ? 'Day' : timeOfDay === 'sunset' ? 'Sunset' : 'Night'}</span>
        </button>

        {/* Full screen */}
        <button type="button" onClick={handleToggleFullscreen} className={railBtn} aria-label="Toggle Full Screen">
          {isFullscreen ? <Minimize className="w-5 h-5" /> : <Maximize className="w-5 h-5" />}
          <span className="rail-tip">{isFullscreen ? 'Exit full screen' : 'Full screen'}</span>
        </button>

        {/* Leave the campus, at the bottom */}
        <button
          type="button"
          onClick={onExitCampus}
          className={`${railBtn} mt-auto !text-[#7a6d5f] hover:!bg-[#fce7e7] hover:!text-red-700`}
          title="Leave Campus & Reset Session"
        >
          <LogOut className="w-5 h-5" />
          <span className="rail-tip">Leave campus</span>
        </button>
      </nav>

      {/* Multiplayer info modal */}
      <ConnectionModal
        isOpen={showConnectionModal}
        onClose={() => setShowConnectionModal(false)}
      />

      {/* Upcoming Campus Destination Status Modal */}
      {selectedUpcomingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-[#fffdfa] border-2 border-[#d5e2d9] rounded-3xl p-5 sm:p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="text-3xl p-2.5 rounded-2xl bg-[#f0f6f2] border border-[#d2e3d7] flex items-center justify-center shadow-inner">
                  {selectedUpcomingItem.icon}
                </span>
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#355b46] bg-[#e3efe7] px-2 py-0.5 rounded-full">
                      {selectedUpcomingItem.category}
                    </span>
                    <span className="text-[10px] font-semibold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {selectedUpcomingItem.statusBadge}
                    </span>
                  </div>
                  <h3 className="font-serif-title text-base sm:text-lg font-bold text-[#1b3326]">
                    {selectedUpcomingItem.name}
                  </h3>
                </div>
              </div>
              <button
                onClick={() => setSelectedUpcomingItem(null)}
                className="p-1 rounded-full text-[#5e7769] hover:text-[#193224] hover:bg-black/5 transition-colors cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#f6faf7] border border-[#d6e5dc] text-xs text-[#2b4d3a] leading-relaxed">
              <p className="font-medium text-[#193424] mb-1">Status Details:</p>
              <p>{selectedUpcomingItem.statusDetail}</p>
            </div>

            <p className="text-xs text-[#526a5c] leading-relaxed">
              Sahej-Shala currently features 7 fully active, interactive study environments across IIT Madras. While this destination prepares for term, you can join your peers right now at:
            </p>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                onClick={() => {
                  onNavigate('library');
                  setSelectedUpcomingItem(null);
                }}
                className="p-2.5 rounded-xl bg-[#eef5f1] hover:bg-[#dcefe4] border border-[#cbe1d5] text-left transition-colors cursor-pointer group"
              >
                <div className="text-xs font-bold text-[#1b3a29] flex items-center gap-1.5">
                  <span>🏛️</span>
                  <span>Central Library</span>
                </div>
                <div className="text-[10px] text-[#4d705c]">
                  {stats.libraryCount} studying now →
                </div>
              </button>

              <button
                onClick={() => {
                  onNavigate('cafe');
                  setSelectedUpcomingItem(null);
                }}
                className="p-2.5 rounded-xl bg-[#fbf6f0] hover:bg-[#f6ede1] border border-[#ead8c4] text-left transition-colors cursor-pointer group"
              >
                <div className="text-xs font-bold text-[#442c19] flex items-center gap-1.5">
                  <span>☕</span>
                  <span>Campus Café</span>
                </div>
                <div className="text-[10px] text-[#7a583d]">
                  {stats.cafeCount} studying now →
                </div>
              </button>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                onClick={() => setSelectedUpcomingItem(null)}
                className="px-4 py-2 rounded-xl bg-[#2d5a43] hover:bg-[#204432] text-white text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <Compass className="w-3.5 h-3.5" />
                <span>Return to Campus</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
