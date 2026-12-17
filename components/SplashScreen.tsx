import React, { useEffect } from 'react';
import { motion } from 'motion/react';
import { ArrowRight } from 'lucide-react';
import Logo from './Logo';

interface SplashScreenProps {
  onComplete: () => void;
  darkMode?: boolean;
}

const SPLASH_DURATION_MS = 2600;

const SplashScreen: React.FC<SplashScreenProps> = ({ onComplete, darkMode = true }) => {
  useEffect(() => {
    const timer = setTimeout(() => {
      onComplete();
    }, SPLASH_DURATION_MS);

    return () => clearTimeout(timer);
  }, [onComplete]);

  return (
    <motion.div
      initial={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.02 }}
      transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
      className={`fixed inset-0 z-[1000] flex flex-col items-center justify-between overflow-hidden px-6 py-10 sm:py-14 select-none ${
        darkMode ? 'bg-[#0B0E14] text-slate-100' : 'bg-[#F8FAFC] text-slate-900'
      }`}
      onClick={onComplete}
    >
      {/* Subtle atmospheric ambient backdrop */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div
          className={`absolute -top-32 left-1/2 -translate-x-1/2 w-[520px] h-[520px] rounded-full blur-[120px] ${
            darkMode ? 'bg-indigo-600/20' : 'bg-indigo-500/12'
          }`}
        />
        <div
          className={`absolute -bottom-40 right-1/4 w-[380px] h-[380px] rounded-full blur-[110px] ${
            darkMode ? 'bg-emerald-500/10' : 'bg-emerald-500/8'
          }`}
        />
      </div>

      {/* Top spacer for vertical optical centering */}
      <div className="h-10" aria-hidden="true" />

      {/* Center Brand Lockup */}
      <div className="relative z-10 flex flex-col items-center text-center max-w-md w-full">
        <motion.div
          initial={{ opacity: 0, y: 14, scale: 0.92 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
          className="mb-7"
        >
          <Logo size={88} darkMode={darkMode} />
        </motion.div>

        <motion.h1
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
          className="text-4xl sm:text-5xl font-black tracking-tight leading-none"
        >
          <span>Ambu</span>
          <span className="text-indigo-500">Flow</span>
        </motion.h1>

        <motion.p
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.24, ease: [0.16, 1, 0.3, 1] }}
          className={`mt-3 text-sm sm:text-base font-medium tracking-tight ${
            darkMode ? 'text-slate-400' : 'text-slate-500'
          }`}
        >
          Votre journée, maîtrisée
        </motion.p>

        {/* Smooth GPU-composited progress indicator */}
        <div
          className={`mt-8 w-44 sm:w-52 h-1 rounded-full overflow-hidden ${
            darkMode ? 'bg-white/10' : 'bg-slate-200'
          }`}
          aria-hidden="true"
        >
          <motion.div
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: SPLASH_DURATION_MS / 1000, ease: [0.22, 1, 0.36, 1] }}
            style={{ transformOrigin: 'left center' }}
            className="h-full w-full rounded-full bg-indigo-500"
          />
        </div>
      </div>

      {/* Bottom skip action */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.4, delay: 0.4 }}
        className="relative z-10"
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onComplete();
          }}
          className={`inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap ${
            darkMode
              ? 'text-slate-400 hover:text-white hover:bg-white/5'
              : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/60'
          }`}
        >
          <span>Continuer</span>
          <ArrowRight size={14} />
        </button>
      </motion.div>
    </motion.div>
  );
};

export default SplashScreen;
