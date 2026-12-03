import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { Clock, X, Check, RotateCcw, Minus, Plus } from 'lucide-react';

export type QuickTimePresetKind = 'start' | 'end' | 'break' | 'auto';

interface QuickTimePickerProps {
  value: string;
  onChange: (value: string) => void;
  darkMode: boolean;
  label?: string;
  allowEmpty?: boolean;
  emptyLabel?: string;
  presetKind?: QuickTimePresetKind;
  presets?: string[];
  variant?: 'card' | 'inline' | 'compact';
  className?: string;
  accentColor?: 'indigo' | 'emerald' | 'amber';
}

const DEFAULT_PRESETS: Record<QuickTimePresetKind, string[]> = {
  start: ['06:00', '07:00', '08:00', '12:00', '14:00', '19:00'],
  end: ['14:00', '16:00', '18:00', '19:00', '20:00', '22:00'],
  break: ['10:00', '12:00', '12:30', '13:00', '15:00', '20:00'],
  auto: ['05:30', '06:00', '06:30', '07:00', '07:30', '08:00'],
};

const pad2 = (n: number) => String(n).padStart(2, '0');

const parseTimeValue = (val: string, fallbackHour = 8, fallbackMinute = 0) => {
  if (!val || val === '--:--' || !val.includes(':')) {
    return { hours: fallbackHour, minutes: fallbackMinute, isEmpty: true };
  }
  const [hStr, mStr] = val.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (isNaN(h) || isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return { hours: fallbackHour, minutes: fallbackMinute, isEmpty: true };
  }
  return { hours: h, minutes: m, isEmpty: false };
};

export const QuickTimePicker: React.FC<QuickTimePickerProps> = ({
  value,
  onChange,
  darkMode,
  label = 'Sélectionner l’heure',
  allowEmpty = false,
  emptyLabel = 'En cours',
  presetKind = 'start',
  presets,
  variant = 'card',
  className = '',
  accentColor = 'indigo',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [dialMode, setDialMode] = useState<'hours' | 'minutes'>('hours');

  const defaultHour = presetKind === 'end' ? 18 : presetKind === 'break' ? 12 : 8;
  const parsedProp = parseTimeValue(value, defaultHour, 0);

  const [draftHours, setDraftHours] = useState<number>(parsedProp.hours);
  const [draftMinutes, setDraftMinutes] = useState<number>(parsedProp.minutes);
  const [isDraggingDial, setIsDraggingDial] = useState(false);

  const dialRef = useRef<HTMLDivElement | null>(null);
  const pointerStartedOnDial = useRef(false);

  useEffect(() => {
    if (isOpen) {
      const parsed = parseTimeValue(value, defaultHour, 0);
      setDraftHours(parsed.hours);
      setDraftMinutes(parsed.minutes);
      setDialMode('hours');
    }
  }, [isOpen, value, defaultHour]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  const activePresets = presets || DEFAULT_PRESETS[presetKind];

  const updateFromPointer = useCallback(
    (clientX: number, clientY: number, mode: 'hours' | 'minutes') => {
      const el = dialRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = clientX - cx;
      const dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      const radius = rect.width / 2;

      // Angle in degrees where 12 o'clock is 0 deg, clockwise
      let angle = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
      if (angle < 0) angle += 360;

      if (mode === 'hours') {
        const sector = Math.round(angle / 30) % 12; // 0..11
        // Outer ring = 00..11, Inner ring = 12..23
        const isInner = dist < radius * 0.63;
        const selectedHour = isInner ? sector + 12 : sector;
        setDraftHours(selectedHour);
      } else {
        const minute = Math.round(angle / 6) % 60;
        setDraftMinutes(minute);
      }
    },
    []
  );

  const handleDialPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    pointerStartedOnDial.current = true;
    setIsDraggingDial(true);
    updateFromPointer(e.clientX, e.clientY, dialMode);
  };

  const handleDialPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingDial) return;
    updateFromPointer(e.clientX, e.clientY, dialMode);
  };

  const handleDialPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingDial) return;
    setIsDraggingDial(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if not captured
    }
    if (pointerStartedOnDial.current && dialMode === 'hours') {
      pointerStartedOnDial.current = false;
      setDialMode('minutes');
    }
  };

  const handleSetNow = () => {
    const now = new Date();
    setDraftHours(now.getHours());
    setDraftMinutes(now.getMinutes());
  };

  const handleConfirm = () => {
    onChange(`${pad2(draftHours)}:${pad2(draftMinutes)}`);
    setIsOpen(false);
  };

  const handleClear = () => {
    onChange('');
    setIsOpen(false);
  };

  const nudgeMinutes = (delta: number) => {
    const total = (draftHours * 60 + draftMinutes + delta + 1440) % 1440;
    setDraftHours(Math.floor(total / 60));
    setDraftMinutes(total % 60);
  };

  // Dial hand geometry (center 110, 110 in 220x220 viewBox)
  const dialSize = 220;
  const center = dialSize / 2;
  const isInnerHour = dialMode === 'hours' && draftHours >= 12;
  const handAngleDeg =
    dialMode === 'hours' ? (draftHours % 12) * 30 : draftMinutes * 6;
  const handLength =
    dialMode === 'hours' ? (isInnerHour ? 54 : 84) : 84;
  const handRad = ((handAngleDeg - 90) * Math.PI) / 180;
  const handX = center + Math.cos(handRad) * handLength;
  const handY = center + Math.sin(handRad) * handLength;

  const accentClasses =
    accentColor === 'emerald'
      ? {
          badge: 'text-emerald-500',
          solidBg: 'bg-emerald-600 hover:bg-emerald-700',
          softBg: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30',
          ring: 'focus:border-emerald-500',
          handStroke: '#10b981',
        }
      : accentColor === 'amber'
      ? {
          badge: 'text-amber-500',
          solidBg: 'bg-amber-600 hover:bg-amber-700',
          softBg: 'bg-amber-500/15 text-amber-500 border-amber-500/30',
          ring: 'focus:border-amber-500',
          handStroke: '#f59e0b',
        }
      : {
          badge: 'text-indigo-500',
          solidBg: 'bg-indigo-600 hover:bg-indigo-700',
          softBg: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30',
          ring: 'focus:border-indigo-500',
          handStroke: '#6366f1',
        };

  const formattedDisplay = parsedProp.isEmpty
    ? allowEmpty
      ? emptyLabel
      : '--:--'
    : `${pad2(parsedProp.hours)}:${pad2(parsedProp.minutes)}`;

  const renderTrigger = () => {
    if (variant === 'compact') {
      return (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className={`min-h-[44px] px-3.5 py-2 rounded-xl border font-black text-sm tabular-nums flex items-center gap-2 transition-all active:scale-95 ${
            darkMode
              ? 'bg-slate-950/60 border-white/10 text-white hover:border-indigo-500/50'
              : 'bg-white border-slate-200 text-slate-900 shadow-sm hover:border-indigo-400'
          } ${className}`}
        >
          <Clock size={15} className={accentClasses.badge} />
          <span>{formattedDisplay}</span>
        </button>
      );
    }

    if (variant === 'inline') {
      return (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className={`min-h-[44px] px-3.5 py-2 rounded-xl border font-black text-base tabular-nums flex items-center gap-2 transition-all active:scale-95 ${
            darkMode
              ? 'bg-indigo-500/10 border-indigo-500/30 text-indigo-400 hover:bg-indigo-500/20'
              : 'bg-indigo-50 border-indigo-200 text-indigo-600 hover:bg-indigo-100'
          } ${className}`}
        >
          <Clock size={16} />
          <span>{formattedDisplay}</span>
        </button>
      );
    }

    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className={`w-full min-h-[54px] px-4 py-3.5 rounded-2xl border font-black outline-none transition-all flex items-center justify-between gap-2 active:scale-[0.98] ${
          darkMode
            ? 'bg-[#0F1221] border-white/10 text-white hover:border-indigo-500/60'
            : 'bg-slate-50 border-slate-200 text-slate-900 hover:border-indigo-400 hover:bg-white'
        } ${className}`}
      >
        <span
          className={`tabular-nums text-lg tracking-tight ${
            parsedProp.isEmpty && allowEmpty
              ? darkMode
                ? 'text-slate-400 text-sm font-bold'
                : 'text-slate-500 text-sm font-bold'
              : ''
          }`}
        >
          {formattedDisplay}
        </span>
        <Clock size={18} className="text-indigo-500 shrink-0" />
      </button>
    );
  };

  const sheetContent = (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[750] flex items-end sm:items-center justify-center p-0 sm:p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setIsOpen(false)}
            className="absolute inset-0 bg-slate-950/80 backdrop-blur-md"
          />

          <motion.div
            initial={{ opacity: 0, y: 40, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 40, scale: 0.98 }}
            transition={{ type: 'spring', damping: 28, stiffness: 320 }}
            onClick={(e) => e.stopPropagation()}
            className={`relative w-full sm:max-w-sm rounded-t-[32px] sm:rounded-[32px] border shadow-2xl overflow-hidden flex flex-col max-h-[92vh] ${
              darkMode
                ? 'bg-[#15192D] border-white/10 text-white'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            {/* Mobile Drag Handle */}
            <div className="sm:hidden pt-3 pb-1 flex justify-center shrink-0">
              <div
                className={`w-10 h-1.5 rounded-full ${
                  darkMode ? 'bg-white/20' : 'bg-slate-300'
                }`}
              />
            </div>

            {/* Header */}
            <div className="px-6 pt-3 sm:pt-5 pb-3 flex items-center justify-between shrink-0">
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-indigo-500">
                  Sélecteur rapide
                </p>
                <h4 className="text-base font-black tracking-tight">{label}</h4>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSetNow}
                  className={`min-h-[44px] px-3 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all ${
                    darkMode
                      ? 'bg-white/5 hover:bg-white/10 text-slate-300'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  Maintenant
                </button>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label="Fermer"
                  className={`min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center transition-colors ${
                    darkMode
                      ? 'bg-white/5 hover:bg-white/10 text-slate-300'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                  }`}
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="px-6 pb-4 overflow-y-auto no-scrollbar space-y-5">
              {/* Digital HH : MM Readout + Mode Switch + Fine Nudge */}
              <div
                className={`p-3 rounded-2xl border flex items-center justify-between gap-2 ${
                  darkMode
                    ? 'bg-[#0F1221] border-white/10'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => nudgeMinutes(-15)}
                  className={`min-w-[44px] min-h-[44px] rounded-xl flex flex-col items-center justify-center text-[10px] font-black transition-all active:scale-95 ${
                    darkMode
                      ? 'bg-white/5 hover:bg-white/10 text-slate-300'
                      : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
                  }`}
                  title="-15 minutes"
                >
                  <Minus size={12} />
                  <span>15m</span>
                </button>

                <div className="flex items-center gap-1 tabular-nums">
                  <button
                    type="button"
                    onClick={() => setDialMode('hours')}
                    className={`min-h-[48px] px-3 rounded-xl text-3xl font-black tracking-tight transition-all ${
                      dialMode === 'hours'
                        ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30'
                        : darkMode
                        ? 'text-slate-300 hover:bg-white/5'
                        : 'text-slate-700 hover:bg-slate-200/70'
                    }`}
                  >
                    {pad2(draftHours)}
                  </button>
                  <span className="text-2xl font-black opacity-40 px-0.5">:</span>
                  <button
                    type="button"
                    onClick={() => setDialMode('minutes')}
                    className={`min-h-[48px] px-3 rounded-xl text-3xl font-black tracking-tight transition-all ${
                      dialMode === 'minutes'
                        ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30'
                        : darkMode
                        ? 'text-slate-300 hover:bg-white/5'
                        : 'text-slate-700 hover:bg-slate-200/70'
                    }`}
                  >
                    {pad2(draftMinutes)}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => nudgeMinutes(15)}
                  className={`min-w-[44px] min-h-[44px] rounded-xl flex flex-col items-center justify-center text-[10px] font-black transition-all active:scale-95 ${
                    darkMode
                      ? 'bg-white/5 hover:bg-white/10 text-slate-300'
                      : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
                  }`}
                  title="+15 minutes"
                >
                  <Plus size={12} />
                  <span>15m</span>
                </button>
              </div>

              {/* Interactive Touch Radial Clock Dial */}
              <div className="flex flex-col items-center">
                <div
                  ref={dialRef}
                  onPointerDown={handleDialPointerDown}
                  onPointerMove={handleDialPointerMove}
                  onPointerUp={handleDialPointerUp}
                  onPointerCancel={handleDialPointerUp}
                  style={{ width: dialSize, height: dialSize }}
                  className={`relative rounded-full select-none touch-none cursor-pointer border ${
                    darkMode
                      ? 'bg-[#0F1221] border-white/10 shadow-inner'
                      : 'bg-slate-100 border-slate-200 shadow-inner'
                  }`}
                >
                  {/* Hand SVG */}
                  <svg
                    width={dialSize}
                    height={dialSize}
                    viewBox={`0 0 ${dialSize} ${dialSize}`}
                    className="absolute inset-0 pointer-events-none"
                  >
                    <line
                      x1={center}
                      y1={center}
                      x2={handX}
                      y2={handY}
                      stroke={accentClasses.handStroke}
                      strokeWidth="2.5"
                      strokeLinecap="round"
                    />
                    <circle
                      cx={center}
                      cy={center}
                      r="4"
                      fill={accentClasses.handStroke}
                    />
                    <circle
                      cx={handX}
                      cy={handY}
                      r="17"
                      fill={accentClasses.handStroke}
                      fillOpacity="0.92"
                    />
                  </svg>

                  {dialMode === 'hours' ? (
                    <>
                      {/* Outer ring: 00..11 */}
                      {Array.from({ length: 12 }, (_, i) => {
                        const rad = ((i * 30 - 90) * Math.PI) / 180;
                        const r = 84;
                        const x = center + Math.cos(rad) * r;
                        const y = center + Math.sin(rad) * r;
                        const isSelected = draftHours === i;
                        return (
                          <span
                            key={`outer-${i}`}
                            style={{ left: x, top: y }}
                            className={`absolute -translate-x-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-full text-xs font-black tabular-nums pointer-events-none transition-colors ${
                              isSelected
                                ? 'text-white'
                                : darkMode
                                ? 'text-slate-200'
                                : 'text-slate-800'
                            }`}
                          >
                            {pad2(i)}
                          </span>
                        );
                      })}
                      {/* Inner ring: 12..23 */}
                      {Array.from({ length: 12 }, (_, i) => {
                        const hourVal = i + 12;
                        const rad = ((i * 30 - 90) * Math.PI) / 180;
                        const r = 54;
                        const x = center + Math.cos(rad) * r;
                        const y = center + Math.sin(rad) * r;
                        const isSelected = draftHours === hourVal;
                        return (
                          <span
                            key={`inner-${hourVal}`}
                            style={{ left: x, top: y }}
                            className={`absolute -translate-x-1/2 -translate-y-1/2 w-7 h-7 flex items-center justify-center rounded-full text-[10px] font-bold tabular-nums pointer-events-none transition-colors ${
                              isSelected
                                ? 'text-white font-black'
                                : darkMode
                                ? 'text-slate-400'
                                : 'text-slate-500'
                            }`}
                          >
                            {hourVal}
                          </span>
                        );
                      })}
                    </>
                  ) : (
                    <>
                      {/* Minutes markers: 00..55 */}
                      {Array.from({ length: 12 }, (_, i) => {
                        const minVal = i * 5;
                        const rad = ((i * 30 - 90) * Math.PI) / 180;
                        const r = 84;
                        const x = center + Math.cos(rad) * r;
                        const y = center + Math.sin(rad) * r;
                        const isSelected = draftMinutes === minVal;
                        return (
                          <span
                            key={`min-${minVal}`}
                            style={{ left: x, top: y }}
                            className={`absolute -translate-x-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-full text-xs font-black tabular-nums pointer-events-none transition-colors ${
                              isSelected
                                ? 'text-white'
                                : darkMode
                                ? 'text-slate-200'
                                : 'text-slate-800'
                            }`}
                          >
                            {pad2(minVal)}
                          </span>
                        );
                      })}
                    </>
                  )}
                </div>

                <p className="text-[10px] font-bold text-slate-400 mt-2">
                  {dialMode === 'hours'
                    ? 'Touchez ou glissez pour choisir l’heure (ext. 00–11, int. 12–23)'
                    : 'Glissez pour régler les minutes à la minute près'}
                </p>
              </div>

              {/* Dual Quick Sliders */}
              <div
                className={`p-4 rounded-2xl border space-y-3.5 ${
                  darkMode
                    ? 'bg-[#0F1221] border-white/10'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider">
                    <span className="text-slate-400">Curseur Heure</span>
                    <span className="text-indigo-500 tabular-nums">{pad2(draftHours)}h</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={23}
                    step={1}
                    value={draftHours}
                    onChange={(e) => setDraftHours(Number(e.target.value))}
                    className="w-full h-2.5 rounded-full accent-indigo-500 cursor-pointer"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider">
                    <span className="text-slate-400">Curseur Minutes</span>
                    <span className="text-indigo-500 tabular-nums">{pad2(draftMinutes)} min</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={59}
                    step={1}
                    value={draftMinutes}
                    onChange={(e) => setDraftMinutes(Number(e.target.value))}
                    className="w-full h-2.5 rounded-full accent-indigo-500 cursor-pointer"
                  />
                  <div className="grid grid-cols-4 gap-1.5 pt-1">
                    {[0, 15, 30, 45].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setDraftMinutes(m)}
                        className={`min-h-[44px] rounded-xl text-[11px] font-black tabular-nums transition-all ${
                          draftMinutes === m
                            ? 'bg-indigo-600 text-white shadow-sm'
                            : darkMode
                            ? 'bg-white/5 text-slate-300 hover:bg-white/10'
                            : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        :{pad2(m)}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* 1-Tap Quick Presets */}
              <div className="space-y-2">
                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 px-1">
                  Horaires fréquents
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {activePresets.map((preset) => {
                    const isCurrent = `${pad2(draftHours)}:${pad2(draftMinutes)}` === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          const p = parseTimeValue(preset);
                          setDraftHours(p.hours);
                          setDraftMinutes(p.minutes);
                        }}
                        className={`min-h-[44px] rounded-xl text-xs font-black tabular-nums border transition-all active:scale-95 ${
                          isCurrent
                            ? 'bg-indigo-600 border-indigo-500 text-white shadow-md'
                            : darkMode
                            ? 'bg-white/5 border-white/10 text-slate-200 hover:bg-white/10'
                            : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
                        }`}
                      >
                        {preset}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Footer CTA */}
            <div
              className={`px-6 py-4 border-t flex items-center gap-3 shrink-0 ${
                darkMode
                  ? 'border-white/10 bg-[#15192D]'
                  : 'border-slate-200 bg-white'
              }`}
            >
              {allowEmpty && (
                <button
                  type="button"
                  onClick={handleClear}
                  className={`min-h-[48px] px-4 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 border transition-all active:scale-95 ${
                    darkMode
                      ? 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                      : 'border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <RotateCcw size={14} />
                  <span>{emptyLabel}</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleConfirm}
                className={`flex-1 min-h-[48px] rounded-2xl text-white font-black uppercase tracking-widest text-xs flex items-center justify-center gap-2 shadow-lg transition-all active:scale-[0.98] ${accentClasses.solidBg}`}
              >
                <Check size={16} strokeWidth={3} />
                <span>Valider {pad2(draftHours)}:{pad2(draftMinutes)}</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );

  return (
    <>
      {renderTrigger()}
      {typeof document !== 'undefined' ? createPortal(sheetContent, document.body) : null}
    </>
  );
};
