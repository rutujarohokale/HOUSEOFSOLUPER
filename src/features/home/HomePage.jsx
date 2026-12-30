import React from 'react';
import { Terminal, ChevronRight, Code2 } from 'lucide-react';
import { useSiteContent } from '../../context/siteContentState';
import { Button } from '../../shared/components/Button';
import { FoundersCarousel } from './FoundersCarousel';
import { NoticeSection } from './NoticeSection';
import { TechTicker } from './TechTicker';
import { InitiativesSection } from './InitiativesSection';
import { MissionSection } from './MissionSection';

export const HomePage = ({ theme, onNavigate }) => {
  const cms = useSiteContent();
  const hero = cms?.siteContent?.hero;
  const line1 = hero?.line1 || 'SOLVE FUTURE';
  const line2 = hero?.line2 || 'DEVELOP TODAY.';
  const subtitle = hero?.subtitle || 'Once A Soluper , Always a Solution Developer.';
  const primaryCta = hero?.primaryCtaLabel || 'Meet the Squad';
  const secondaryCta = hero?.secondaryCtaLabel || 'View Arsenal';

  return (
  <>
    <section className="min-h-[90vh] flex items-center justify-center relative overflow-hidden bg-transparent">
      <div className="w-full min-w-0 max-w-7xl mx-auto px-4 sm:px-6 relative z-10 text-center pt-24 sm:pt-28">
        <h1
          className={`mb-5 sm:mb-6 leading-[1.15] ${
            theme === 'bot'
              ? 'font-black tracking-tighter text-green-500 font-mono text-[clamp(2.15rem,8.8vw,6.75rem)]'
              : 'font-india font-normal tracking-normal text-[clamp(2.2rem,9.5vw,7.75rem)]'
          }`}
        >
          <span className={`block ${theme === 'bot' ? '' : 'hero-solve-text'}`}>
            {theme === 'bot' ? (
              <>
                INITIATE_{' '}
                <span className="text-transparent bg-clip-text bg-green-400 animate-pulse">
                  FUTURE
                </span>
              </>
            ) : (
              line1
            )}
          </span>
          <span
            className={`block mt-2 sm:mt-3 ${
              theme === 'bot'
                ? 'text-green-800 text-[clamp(1.6rem,7vw,5.25rem)]'
                : 'hero-india-text text-[clamp(1.8rem,7.8vw,6rem)]'
            }`}
          >
            {theme === 'bot' ? '>> DEVELOP_TODAY();' : line2}
          </span>
        </h1>
        <p className={`text-base sm:text-xl max-w-2xl mx-auto mb-5 sm:mb-6 leading-relaxed ${theme === 'bot' ? 'text-green-700 font-mono text-xs sm:text-sm' : (theme === 'light' ? 'text-slate-600' : 'text-slate-400')}`}>{subtitle}</p>

        {/* Side-by-side Founders Carousel and Interactive Notice Board */}
        <div className="w-full grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6 lg:gap-4 max-w-6xl mx-auto mb-6 sm:mb-8 items-stretch">
          <FoundersCarousel theme={theme} />
          <NoticeSection theme={theme} />
        </div>

        <div className="flex flex-col sm:flex-row gap-4 justify-center mb-14 sm:mb-16">
          <Button theme={theme} variant="primary" icon={theme === 'bot' ? Terminal : ChevronRight} onClick={() => onNavigate('team')}>{theme === 'bot' ? 'EXECUTE: MEET_SQUAD' : primaryCta}</Button>
          <Button theme={theme} variant="secondary" icon={theme === 'bot' ? Code2 : Terminal} onClick={() => onNavigate('projects')}>{theme === 'bot' ? 'SCAN ARSENAL' : secondaryCta}</Button>
        </div>

        <TechTicker theme={theme} />
      </div>
    </section>
    <InitiativesSection theme={theme} />
    <MissionSection theme={theme} />
  </>
  );
};
