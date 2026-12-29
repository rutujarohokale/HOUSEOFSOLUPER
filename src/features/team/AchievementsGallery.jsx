import React from 'react';
import { Trophy } from 'lucide-react';
import { isRenderableImageUrl } from '../../shared/utils/navigation';

export const AchievementsGallery = ({ soluper, theme, textClass, subTextClass, profDesign }) => {
  const achievements = soluper.personalAchievements || [];

  if (achievements.length === 0) {
    return (
      <div className={`p-12 text-center rounded-2xl border border-dashed ${theme === 'bot' ? 'border-green-800 text-green-700' : 'border-slate-700 text-slate-500'}`}>
        <Trophy className="w-12 h-12 mx-auto mb-4 opacity-50" />
        <p>No specific achievements listed yet for this Soluper.</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 animate-fade-in">
      {achievements.map((ach, idx) => {
        const hasImage = isRenderableImageUrl(ach.image);
        return (
          <div key={idx} className={`group relative overflow-hidden rounded-2xl border transition-all hover:-translate-y-1 ${theme === 'bot' ? 'border-green-900' : (theme === 'light' ? 'border-slate-200' : profDesign.accentBorder)}`}>
            <div
              className={`aspect-video w-full overflow-hidden flex items-center justify-center ${
                theme === 'bot'
                  ? 'bg-green-950/20'
                  : theme === 'light'
                    ? 'bg-slate-100'
                    : 'bg-slate-800'
              }`}
            >
              {hasImage ? (
                <img
                  src={ach.image}
                  alt={ach.title}
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
              ) : (
                <div className="flex flex-col items-center justify-center gap-2 p-6 text-center">
                  <Trophy
                    className={`w-10 h-10 ${
                      theme === 'bot'
                        ? 'text-green-500/70'
                        : theme === 'light'
                          ? 'text-amber-600/70'
                          : 'text-[#D4AF37]/70'
                    }`}
                  />
                  <span className={`text-xs uppercase tracking-widest font-bold ${subTextClass}`}>
                    Achievement Highlight
                  </span>
                </div>
              )}
            </div>
            <div className={`p-6 ${theme === 'bot' ? 'bg-black' : (theme === 'light' ? 'bg-white' : 'bg-slate-900')}`}>
              <h4 className={`text-lg font-bold mb-2 ${textClass}`}>{ach.title}</h4>
              <p className={`text-sm ${subTextClass}`}>{ach.desc}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
};
