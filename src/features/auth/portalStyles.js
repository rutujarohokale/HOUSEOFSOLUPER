export function getPortalThemeClasses(theme = 'dark') {
  const isBot = theme === 'bot';
  const isLight = theme === 'light';

  return {
    cardClass: isBot
      ? 'bg-black/90 border-green-900 rounded-none text-green-400 font-mono'
      : isLight
        ? 'bg-white/95 border-slate-200 rounded-2xl text-slate-900 shadow-lg'
        : 'bg-slate-900/90 border-slate-800 rounded-2xl text-white shadow-xl',
    subCardClass: isBot
      ? 'border-green-900 bg-green-950/15'
      : isLight
        ? 'border-slate-200 bg-slate-50 rounded-xl'
        : 'border-slate-800 bg-slate-950/50 rounded-xl',
    inputClass: isBot
      ? 'border-green-800 bg-black text-green-400 rounded-none focus:border-green-500 font-mono'
      : isLight
        ? 'border-slate-200 bg-white text-slate-900 rounded-xl focus:border-amber-500'
        : 'border-slate-700 bg-slate-950 text-white rounded-xl focus:border-amber-500',
    mutedText: isBot ? 'text-green-700' : isLight ? 'text-slate-600' : 'text-slate-400',
    primaryBtnClass: isBot
      ? 'bg-green-500 text-black hover:bg-green-400 rounded-none'
      : 'bg-amber-600 hover:bg-amber-500 text-white rounded-xl',
  };
}
