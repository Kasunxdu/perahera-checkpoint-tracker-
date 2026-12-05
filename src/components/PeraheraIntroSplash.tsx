import React, { useEffect, useState } from 'react';

interface PeraheraIntroSplashProps {
  onComplete: () => void;
}

/**
 * Ceremonial line-vector opening animation for "හැඳල මහ පෙරහැර - 2026".
 * Plays every time the web app link is opened before revealing Team Sign In.
 * Traditional procession order: Fire Balls (Gini Bola) -> Flags & Sesath ->
 * Ves Dancers & Drummers -> Decorated Tusker carrying the Sacred Karanduwa.
 */
export const PeraheraIntroSplash: React.FC<PeraheraIntroSplashProps> = ({ onComplete }) => {
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const holdMs = prefersReduced ? 1400 : 3800;
    const fadeTimer = window.setTimeout(() => {
      setExiting(true);
    }, holdMs);

    const doneTimer = window.setTimeout(() => {
      onComplete();
    }, holdMs + 420);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, [onComplete]);

  const handleSkip = () => {
    setExiting(true);
    window.setTimeout(onComplete, 180);
  };

  return (
    <div
      className={`fixed inset-0 z-50 bg-[#090d16] text-amber-50 flex flex-col items-center justify-between overflow-hidden select-none transition-opacity duration-400 ${
        exiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      role="region"
      aria-label="හැඳල මහ පෙරහැර - 2026"
    >
      {/* Subtle warm radial ceremonial backdrop glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 80% 50% at 50% 48%, rgba(245, 158, 11, 0.14) 0%, rgba(15, 23, 42, 0.4) 55%, rgba(9, 13, 22, 1) 100%)',
        }}
      />

      {/* Top Bar with Skip Control (44px+ touch target) */}
      <div className="relative z-10 w-full max-w-2xl px-4 pt-4 pt-safe flex items-center justify-end">
        <button
          type="button"
          onClick={handleSkip}
          className="min-h-[44px] px-4 rounded-xl border border-amber-400/35 bg-amber-500/10 hover:bg-amber-500/20 text-amber-200 font-display font-bold text-xs tracking-wide transition-colors cursor-pointer"
        >
          Skip
        </button>
      </div>

      {/* Center Stage: Line-Vector Procession + Ceremonial Title */}
      <div className="relative z-10 w-full flex flex-col items-center justify-center px-3 my-auto">
        {/* Procession Frieze Viewport */}
        <div className="w-full max-w-2xl overflow-hidden relative py-3">
          {/* Soft side vignettes so the marching frieze enters & exits gracefully */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 w-10 sm:w-16 z-10"
            style={{
              background: 'linear-gradient(to right, #090d16 0%, rgba(9,13,22,0) 100%)',
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-10 sm:w-16 z-10"
            style={{
              background: 'linear-gradient(to left, #090d16 0%, rgba(9,13,22,0) 100%)',
            }}
          />

          {/* Marching Line-Vector SVG Procession */}
          <div className="perahera-march-track w-[135%] sm:w-[118%] -ml-[17%] sm:-ml-[9%]">
            <svg
              viewBox="0 0 920 210"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="w-full h-auto block"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="goldStroke" x1="0" y1="0" x2="920" y2="0" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#fde68a" />
                  <stop offset="50%" stopColor="#f59e0b" />
                  <stop offset="100%" stopColor="#fef3c7" />
                </linearGradient>
                <radialGradient id="fireGlow" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#fbbf24" stopOpacity="0.8" />
                  <stop offset="55%" stopColor="#f97316" stopOpacity="0.3" />
                  <stop offset="100%" stopColor="#f97316" stopOpacity="0" />
                </radialGradient>
              </defs>

              {/* Ceremonial Ground Line */}
              <line
                x1="20"
                y1="186"
                x2="900"
                y2="186"
                stroke="url(#goldStroke)"
                strokeOpacity="0.45"
                strokeWidth="1.4"
                strokeDasharray="6 6"
              />

              {/* ============================================================
                  1. FIRE BALLS (GINI BOLA / WHIP CRACKER) — Vanguard Left
                 ============================================================ */}
              <g className="perahera-bob-1" stroke="url(#goldStroke)" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                {/* Warm fire ball glow */}
                <circle cx="52" cy="54" r="24" fill="url(#fireGlow)" stroke="none" className="perahera-flame" />
                {/* Twin spinning fire-ball arcs */}
                <path d="M36 62 C34 40, 56 26, 74 42 C82 50, 80 68, 66 76" stroke="#fb923c" strokeWidth="1.9" />
                <circle cx="52" cy="54" r="6" stroke="#fde68a" fill="#f59e0b" fillOpacity="0.28" />
                <path d="M52 44 L54 37 M61 48 L67 44 M44 48 L39 43" stroke="#fde68a" strokeWidth="1.6" />
                {/* Whip / Gini Bola rod */}
                <path d="M52 54 L90 100" stroke="#fbbf24" strokeWidth="1.8" />
                {/* Vanguard bearer figure */}
                <circle cx="102" cy="88" r="8.5" />
                {/* Headscarf */}
                <path d="M94 84 C97 77, 108 77, 111 84" />
                {/* Torso & raised arm */}
                <path d="M102 97 L101 132" />
                <path d="M101 105 L88 100" />
                <path d="M101 107 L112 119" />
                {/* Traditional waist cloth (Sarong/Dhoti) */}
                <path d="M94 132 L110 132 L113 175 L103 175 L101 150 L97 175 L88 175 Z" />
                {/* Feet */}
                <path d="M88 175 L84 185 M108 175 L112 185" />
              </g>

              {/* ============================================================
                  2. FLAGS & SESATH (කොඩි හා සේසත්)
                 ============================================================ */}
              <g className="perahera-bob-2" stroke="url(#goldStroke)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                {/* Tall Ceremonial Flag (Ira-Handa Kodiya) */}
                <line x1="168" y1="36" x2="168" y2="178" />
                <path d="M168 42 C188 37, 204 47, 224 41 L219 72 C202 77, 186 68, 168 74 Z" fill="#f59e0b" fillOpacity="0.14" />
                <circle cx="192" cy="56" r="5" strokeWidth="1.4" />
                <path d="M206 52 A5 5 0 1 0 206 61 A3.6 3.6 0 1 1 206 52 Z" strokeWidth="1.3" />
                {/* Flag Bearer */}
                <circle cx="182" cy="92" r="8" />
                <path d="M175 88 C179 83, 188 83, 190 89" />
                <path d="M182 100 L182 134" />
                <path d="M182 108 L168 112 M182 112 L168 122" />
                <path d="M174 134 L190 134 L192 178 L173 178 Z" />
                <path d="M176 178 L172 185 M188 178 L192 185" />

                {/* Ceremonial Sesatha (Circular Sun-Shade Standard) */}
                <line x1="252" y1="60" x2="252" y2="178" />
                <circle cx="252" cy="52" r="18" fill="#f59e0b" fillOpacity="0.1" />
                <circle cx="252" cy="52" r="11" strokeWidth="1.3" strokeDasharray="3 3" />
                <circle cx="252" cy="52" r="4" strokeWidth="1.4" />
                {/* Sesath Bearer */}
                <circle cx="266" cy="94" r="8" />
                <path d="M266 102 L266 135" />
                <path d="M266 110 L252 114 M266 116 L252 124" />
                <path d="M258 135 L274 135 L276 178 L257 178 Z" />
                <path d="M260 178 L256 185 M272 178 L276 185" />
              </g>

              {/* ============================================================
                  3. VES DANCER & DRUMMER (වෙස් නැටුම් හා ගැට බෙර)
                 ============================================================ */}
              <g className="perahera-bob-1" stroke="url(#goldStroke)" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                {/* Ves Dancer Crown (Ves Thattuwa) */}
                <path d="M333 76 L342 64 L351 76" fill="#f59e0b" fillOpacity="0.18" />
                <path d="M328 77 C334 73, 350 73, 356 77" />
                {/* Flowing ribbon trails */}
                <path d="M352 75 C362 72, 366 84, 359 94" strokeWidth="1.6" />
                <circle cx="342" cy="86" r="8" />
                {/* Ornamented Chest (Avulhara) */}
                <path d="M332 98 L352 98 L347 125 L337 125 Z" fill="#f59e0b" fillOpacity="0.1" />
                {/* Dynamic Kandyan dance arms */}
                <path d="M332 102 L316 112 L324 122" />
                <path d="M352 102 L368 112 L360 122" />
                {/* Layered Frilled Skirt (Uludaya) */}
                <path d="M334 125 L350 125 L361 166 L346 160 L342 172 L338 160 L323 166 Z" />
                {/* Dancing stance legs */}
                <path d="M334 166 L328 184 L322 185 M350 166 L356 184 L362 185" />

                {/* Traditional Geta Bera Drummer */}
                <circle cx="412" cy="88" r="8" />
                <path d="M404 84 C408 79, 418 79, 421 85" />
                <path d="M412 96 L412 134" />
                {/* Drum slung horizontally at waist */}
                <ellipse cx="403" cy="128" rx="17" ry="10" fill="#f59e0b" fillOpacity="0.14" />
                <line x1="395" y1="119" x2="395" y2="137" strokeWidth="1.4" />
                <line x1="411" y1="119" x2="411" y2="137" strokeWidth="1.4" />
                {/* Arms striking drum */}
                <path d="M412 104 L394 118 L388 128" />
                <path d="M412 106 L422 119 L418 128" />
                {/* Waist drape & legs */}
                <path d="M404 137 L420 137 L422 178 L403 178 Z" />
                <path d="M406 178 L402 185 M418 178 L422 185" />
              </g>

              {/* ============================================================
                  4. DECORATED TUSKER CARRYING THE SACRED KARANDUWA
                     (මංගල හස්තිරාජයා සහ සධාතුක කරඬුව)
                 ============================================================ */}
              <g className="perahera-bob-elephant" stroke="url(#goldStroke)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                {/* Sacred Ransivige Canopy & Golden Karanduwa Casket */}
                <path d="M582 26 L618 26 L628 38 L572 38 Z" fill="#f59e0b" fillOpacity="0.22" />
                <path d="M600 14 L600 26" strokeWidth="2.4" />
                <circle cx="600" cy="12" r="3" fill="#fde68a" />
                {/* Canopy pillars */}
                <line x1="576" y1="38" x2="576" y2="78" />
                <line x1="624" y1="38" x2="624" y2="78" />
                <line x1="569" y1="78" x2="631" y2="78" strokeWidth="2.6" />
                {/* Sacred Stupa Casket (Karanduwa) inside canopy */}
                <path d="M588 78 L588 64 C588 53, 612 53, 612 64 L612 78 Z" fill="#fbbf24" fillOpacity="0.34" />
                <path d="M600 44 L600 54" strokeWidth="2" />
                <circle cx="600" cy="43" r="2.2" fill="#fef3c7" />

                {/* Tusker Head, Trunk & Forehead Ornament (Netti Maliya) */}
                <path
                  d="M524 88 C512 88, 502 100, 499 116 C496 134, 492 152, 488 166 C485 174, 495 178, 500 170 C505 160, 508 144, 513 130"
                  fill="#f59e0b"
                  fillOpacity="0.09"
                />
                {/* Long Curved Ivory Tusks */}
                <path d="M510 128 C492 135, 474 134, 462 128" stroke="#fef3c7" strokeWidth="2.8" />
                <path d="M514 134 C498 140, 482 141, 470 137" stroke="#fde68a" strokeWidth="2.1" />
                {/* Forehead ornament dots */}
                <circle cx="513" cy="105" r="2.2" fill="#fde68a" />
                <path d="M505 114 L520 110" strokeWidth="1.4" strokeDasharray="2 3" />

                {/* Ornate Elephant Ear */}
                <path d="M542 89 C558 84, 568 97, 564 114 C560 126, 545 129, 536 118" fill="#f59e0b" fillOpacity="0.12" />

                {/* Elephant Back & Ornate Caparison Drape (Ath Hette) */}
                <path
                  d="M524 88 C542 74, 574 74, 602 78 C634 80, 668 92, 676 118 L676 149 L542 149 L536 124"
                  fill="#f59e0b"
                  fillOpacity="0.12"
                />
                {/* Scalloped decorative patterns on caparison */}
                <path d="M558 102 C578 96, 616 96, 650 108" strokeWidth="1.5" strokeDasharray="5 4" />
                <path d="M552 120 C582 114, 624 115, 662 126" strokeWidth="1.5" />
                <path d="M546 138 Q556 146 566 138 Q576 146 586 138 Q596 146 606 138 Q616 146 626 138 Q636 146 646 138 Q656 146 666 138" strokeWidth="1.4" />

                {/* Four Sturdy Marching Legs with Anklets */}
                <path d="M542 149 L536 184 L554 184 L558 149" />
                <path d="M568 149 L570 184 L586 184 L584 149" />
                <path d="M624 149 L620 184 L636 184 L640 149" />
                <path d="M652 149 L656 184 L672 184 L668 149" />
                <line x1="538" y1="175" x2="554" y2="175" strokeWidth="1.5" />
                <line x1="654" y1="175" x2="670" y2="175" strokeWidth="1.5" />
                {/* Tail */}
                <path d="M676 118 C684 128, 686 142, 682 154" />
              </g>

              {/* ============================================================
                  5. REAR ESCORT: HORANAWA PLAYER & VES DANCER
                 ============================================================ */}
              <g className="perahera-bob-2" stroke="url(#goldStroke)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                {/* Horanawa (Traditional Oboe) Player */}
                <circle cx="742" cy="90" r="8" />
                <path d="M735 86 C739 81, 748 81, 751 87" />
                {/* Horanawa pipe */}
                <path d="M734 93 L711 96 L710 90 L734 92" fill="#f59e0b" fillOpacity="0.24" />
                <path d="M742 98 L742 135" />
                <path d="M742 106 L724 100 M742 110 L728 106" />
                <path d="M734 135 L750 135 L752 178 L733 178 Z" />
                <path d="M736 178 L732 185 M748 178 L752 185" />

                {/* Rear Ves Dancer */}
                <path d="M816 76 L825 64 L834 76" fill="#f59e0b" fillOpacity="0.16" />
                <circle cx="825" cy="86" r="8" />
                <path d="M816 98 L834 98 L830 126 L820 126 Z" />
                <path d="M816 102 L802 114 L810 123 M834 102 L848 114 L840 123" />
                <path d="M818 126 L832 126 L842 168 L825 162 L808 168 Z" />
                <path d="M816 168 L812 185 M834 168 L838 185" />
              </g>
            </svg>
          </div>
        </div>

        {/* Ceremonial Title Block */}
        <div className="perahera-title-reveal mt-3 text-center space-y-2.5 px-4">
          <div className="flex items-center justify-center gap-3">
            <span className="h-[1px] w-10 sm:w-16 bg-gradient-to-r from-transparent to-amber-400/75" />
            <span className="w-2 h-2 rotate-45 border border-amber-400 bg-amber-400/30" />
            <span className="h-[1px] w-10 sm:w-16 bg-gradient-to-l from-transparent to-amber-400/75" />
          </div>

          <h1 className="font-display font-extrabold text-2xl sm:text-4xl tracking-wide text-amber-100">
            හැඳල මහ පෙරහැර - 2026
          </h1>

          <p className="text-xs sm:text-sm font-medium tracking-[0.18em] uppercase text-amber-400/85">
            Perahera Checkpoint Tracker
          </p>
        </div>
      </div>

      {/* Subtle Bottom Progress Line */}
      <div className="relative z-10 w-full max-w-xs px-6 pb-8 pb-safe">
        <div className="h-1 w-full rounded-full bg-amber-500/15 overflow-hidden">
          <div className="h-full bg-gradient-to-r from-amber-500 via-amber-300 to-amber-500 perahera-progress-bar" />
        </div>
      </div>
    </div>
  );
};
