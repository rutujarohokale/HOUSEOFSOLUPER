import React, { useState, useRef } from 'react';
import { Radio, ArrowLeft, ArrowRight } from 'lucide-react';
import { NOTICES, SECONDARY_NOTICES } from './data/homeData';
import { useSiteContent } from '../../context/siteContentState';

const BroadcastFeedCard = ({ items, theme, feedLabel }) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const touchStartX = useRef(null);

  if (!items || items.length === 0) return null;

  const handleNext = () => {
    setActiveIndex((prev) => (prev + 1) % items.length);
  };

  const handlePrev = () => {
    setActiveIndex((prev) => (prev - 1 + items.length) % items.length);
  };

  const activeNotice = items[activeIndex];

  const getTagColor = (type) => {
    if (type === 'Urgent') return theme === 'bot' ? 'border-red-900 bg-red-950/40 text-red-400' : 'bg-[#910000] text-white border-white/25';
    if (type === 'System') return theme === 'bot' ? 'border-amber-900 bg-amber-950/40 text-amber-400' : 'bg-white/95 text-[#910000] border-[#910000]/40';
    return theme === 'bot' ? 'border-green-900 bg-green-950/40 text-green-400' : 'bg-white/95 text-emerald-800 border-emerald-700/30';
  };

  return (
    <div
      onTouchStart={(e) => {
        touchStartX.current = e.touches[0].clientX;
      }}
      onTouchEnd={(e) => {
        if (touchStartX.current === null) return;
        const deltaX = e.changedTouches[0].clientX - touchStartX.current;
        touchStartX.current = null;
        if (Math.abs(deltaX) < 35) return;
        if (deltaX < 0) handleNext();
        else handlePrev();
      }}
      className={`rounded-2xl sm:rounded-3xl overflow-hidden flex flex-col transition-all duration-500 h-auto md:h-[260px] relative touch-pan-y ${theme === 'bot'
        ? 'border bg-black border-green-900 rounded-none shadow-[0_0_15px_rgba(34,197,94,0.1)]'
        : 'border-2 bg-[#886237] border-[#910000] shadow-[0_12px_32px_rgba(145,0,0,0.3)]'
        }`}
    >
      <div className="relative flex-1 flex flex-col md:flex-row w-full min-w-0 md:overflow-hidden">
        {/* Card Image */}
        <div className="w-full md:w-2/5 h-44 sm:h-52 md:h-full relative overflow-hidden bg-slate-800 flex-shrink-0">
          <img
            src={activeNotice.image}
            alt={activeNotice.title}
            className="w-full h-full object-cover transition-transform duration-700 hover:scale-105"
          />
          <div className="absolute inset-0 bg-gradient-to-t md:bg-gradient-to-r from-black/60 via-black/20 to-transparent"></div>
        </div>

        {/* Card Details */}
        <div className="flex-1 min-w-0 p-4 sm:p-5 flex flex-col justify-between text-left gap-3">
          <div className="min-w-0">
            <div className="flex items-center justify-between gap-2 sm:gap-4 mb-2">
              <span className={`text-[9px] px-2 py-0.5 rounded border font-bold uppercase tracking-wider ${getTagColor(activeNotice.type)}`}>
                {activeNotice.type}
              </span>
              <span className={`text-[10px] flex-shrink-0 ${theme === 'bot' ? 'text-green-700 font-mono' : 'text-white/85 font-medium'}`}>
                {activeNotice.date}
              </span>
            </div>

            <h4 className={`text-sm sm:text-base md:text-sm font-bold mb-1.5 md:line-clamp-2 ${theme === 'bot' ? 'text-green-400 font-mono' : 'text-white'}`}>
              {activeNotice.title}
            </h4>

            <p className={`text-xs leading-relaxed md:line-clamp-3 ${theme === 'bot' ? 'text-green-800 font-mono' : 'text-white/90'}`}>
              {activeNotice.desc}
            </p>
          </div>

          {/* Navigation and Indicators */}
          <div className={`flex items-center justify-between pt-2.5 mt-auto border-t ${theme === 'bot' ? 'border-green-900/60' : 'border-white/25'}`}>
            {/* Dot Indicators + Per-Card Counter */}
            <div className="flex items-center gap-2.5">
              <div className="flex items-center gap-1.5">
                {items.map((notice, idx) => (
                  <button
                    key={notice.id}
                    type="button"
                    aria-label={`View ${feedLabel} item ${idx + 1}`}
                    onClick={() => setActiveIndex(idx)}
                    className={`h-1.5 transition-all duration-300 rounded-full ${idx === activeIndex
                      ? (theme === 'bot' ? 'w-5 bg-green-500' : 'w-5 bg-[#910000]')
                      : (theme === 'bot' ? 'w-1.5 bg-green-900' : 'w-1.5 bg-white/45 hover:bg-white/75')
                      }`}
                  />
                ))}
              </div>
              <span className={`text-[10px] font-mono font-semibold ${theme === 'bot' ? 'text-green-700' : 'text-white/80'}`}>
                {String(activeIndex + 1).padStart(2, '0')} / {String(items.length).padStart(2, '0')}
              </span>
            </div>

            {/* Arrow Buttons */}
            <div className="flex items-center gap-2 sm:gap-1.5">
              <button
                type="button"
                aria-label={`Previous ${feedLabel}`}
                onClick={handlePrev}
                className={`p-2 sm:p-1.5 rounded-full border transition-all ${theme === 'bot'
                  ? 'border-green-800 text-green-500 hover:border-green-500 hover:bg-green-950/30 rounded-none'
                  : 'border-[#910000] bg-[#910000]/85 text-white hover:bg-[#910000] shadow-sm'
                  }`}
              >
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label={`Next ${feedLabel}`}
                onClick={handleNext}
                className={`p-2 sm:p-1.5 rounded-full border transition-all ${theme === 'bot'
                  ? 'border-green-800 text-green-500 hover:border-green-500 hover:bg-green-950/30 rounded-none'
                  : 'border-[#910000] bg-[#910000]/85 text-white hover:bg-[#910000] shadow-sm'
                  }`}
              >
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const NoticeSection = ({ theme }) => {
  const cms = useSiteContent();
  const noticeData = cms?.siteContent?.notices;
  const primaryItems = Array.isArray(noticeData?.items) && noticeData.items.length > 0
    ? noticeData.items
    : NOTICES;
  const secondaryItems =
    Array.isArray(noticeData?.secondaryItems) && noticeData.secondaryItems.length > 0
      ? noticeData.secondaryItems
      : SECONDARY_NOTICES;
  const feedHeading = noticeData?.primaryTitle || 'Broadcast Feed';

  return (
  <div className="w-full min-w-0 max-w-xl mx-auto px-0 sm:px-2 relative z-20 flex flex-col">
    <div className="mb-3 sm:mb-4 min-h-[28px] flex items-center justify-between gap-2">
      <h3 className={`text-xs sm:text-sm font-bold uppercase tracking-widest flex items-center gap-2 ${theme === 'bot' ? 'text-green-500 font-mono' : (theme === 'light' ? 'text-slate-500' : 'text-slate-400')}`}>
        <Radio className={`w-4 h-4 flex-shrink-0 ${theme === 'bot' ? 'animate-pulse' : ''}`} />
        <span>{theme === 'bot' ? 'SYSTEM_BROADCAST' : feedHeading}</span>
      </h3>
      <span className={`text-[10px] sm:text-xs font-mono font-semibold flex-shrink-0 ${theme === 'bot' ? 'text-green-700' : 'text-slate-500'}`}>
        02 FEEDS
      </span>
    </div>

    <div className="flex flex-col gap-4">
      <BroadcastFeedCard items={primaryItems} theme={theme} feedLabel="primary broadcast" />
      <BroadcastFeedCard items={secondaryItems} theme={theme} feedLabel="secondary broadcast" />
    </div>
  </div>
  );
};
