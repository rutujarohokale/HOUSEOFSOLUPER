import React from 'react';
import { ExternalLink, Mail, Users } from 'lucide-react';
import { SectionTitle } from '../../shared/components/SectionTitle';
import { Button } from '../../shared/components/Button';
import { scrollToContact } from '../../shared/utils/navigation';
import { COLLABORATIONS } from './data/collaborationsData';

export const CollaborationsPage = ({ theme }) => {
  const isBot = theme === 'bot';
  const isLight = theme === 'light';

  const cardSurfaceClass = isBot
    ? 'bg-black/90 border-green-900 hover:border-green-500'
    : isLight
      ? 'bg-white border-slate-200 shadow-sm hover:shadow-lg hover:border-[#886237]/60'
      : 'bg-slate-900/80 border-slate-800 shadow-sm hover:shadow-lg hover:border-[#886237]/70';

  const logoStageClass = isBot
    ? 'bg-white/95 border-green-800/60'
    : isLight
      ? 'bg-slate-50 border-slate-200/80'
      : 'bg-white border-white/10';

  const linkClass = isBot
    ? 'text-green-400 hover:text-green-300 border-green-800 hover:border-green-500 focus-visible:ring-green-500 font-mono'
    : isLight
      ? 'text-[#910000] hover:text-[#750000] border-[#886237]/40 hover:border-[#910000] hover:bg-[#fdf2f2] focus-visible:ring-[#910000]'
      : 'text-[#ebc0c0] hover:text-white border-[#886237]/60 hover:border-[#910000] hover:bg-[#910000]/20 focus-visible:ring-[#886237]';

  return (
    <section
      aria-label="Our Collaborations & Community Network"
      className="px-6 pb-24 min-h-screen pt-24 bg-transparent relative z-10 overflow-hidden"
    >
      {/* Subtle Background Network Grid */}
      <div className="absolute inset-0 pointer-events-none opacity-20" aria-hidden="true">
        <div
          className={`absolute top-1/4 -right-20 w-96 h-96 rounded-full blur-[100px] ${
            isBot ? 'bg-green-900' : 'bg-amber-500'
          }`}
        />
        <div
          className={`absolute bottom-0 -left-20 w-80 h-80 rounded-full blur-[80px] ${
            isBot ? 'bg-green-900' : 'bg-[#886237]'
          }`}
        />
        <svg className="absolute inset-0 w-full h-full" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <pattern id="collabs-grid" width="40" height="40" patternUnits="userSpaceOnUse">
              <path
                d="M 40 0 L 0 0 0 40"
                fill="none"
                stroke={isBot ? '#22c55e' : isLight ? '#cbd5e1' : '#334155'}
                strokeWidth="0.5"
                opacity="0.3"
              />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#collabs-grid)" />
        </svg>
      </div>

      <div className="max-w-7xl mx-auto relative z-10">
        <div className="flex flex-col items-center mb-12">
          <SectionTitle
            theme={theme}
            title="Our Collaborations & Community Network"
            subtitle="Connecting students with developer communities, industry technologies, and opportunities to learn, build, and innovate."
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 items-stretch">
          {COLLABORATIONS.map((item) => (
            <article
              key={item.id}
              className={`group h-full flex flex-col rounded-2xl border p-6 backdrop-blur-md transition-all duration-300 hover:-translate-y-1 motion-reduce:transition-none motion-reduce:hover:translate-y-0 ${cardSurfaceClass}`}
            >
              {/* Logo Stage */}
              <div
                className={`h-28 w-full rounded-xl border flex items-center justify-center p-5 mb-6 ${logoStageClass}`}
              >
                <img
                  src={item.logo}
                  alt={item.logoAlt}
                  loading="lazy"
                  decoding="async"
                  className={`w-auto h-auto object-contain select-none ${item.logoClassName}`}
                />
              </div>

              {/* Card Body */}
              <div className="flex flex-col flex-1">
                <h3
                  className={`text-xl font-bold tracking-tight mb-1 ${
                    isBot
                      ? 'text-green-400 font-mono'
                      : isLight
                        ? 'text-slate-900'
                        : 'text-white'
                  }`}
                >
                  {item.name}
                </h3>
                {item.subtitle && (
                  <p
                    className={`text-xs font-semibold uppercase tracking-wider mb-3 ${
                      isBot
                        ? 'text-green-600 font-mono'
                        : isLight
                          ? 'text-[#886237]'
                          : 'text-[#d9b382]'
                    }`}
                  >
                    {item.subtitle}
                  </p>
                )}
                <p
                  className={`text-sm leading-relaxed mb-6 ${
                    isBot
                      ? 'text-green-700 font-mono'
                      : isLight
                        ? 'text-slate-600'
                        : 'text-slate-300'
                  }`}
                >
                  {item.desc}
                </p>

                {item.url && (
                  <div
                    className={`mt-auto pt-4 border-t ${
                      isBot
                        ? 'border-green-900'
                        : isLight
                          ? 'border-slate-100'
                          : 'border-slate-800'
                    }`}
                  >
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`inline-flex w-full items-center justify-center gap-2 rounded-full border px-4 py-2.5 text-xs font-bold uppercase tracking-wider transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 motion-reduce:transition-none ${linkClass} ${
                        isLight ? 'focus-visible:ring-offset-white' : 'focus-visible:ring-offset-slate-900'
                      }`}
                    >
                      <span>Explore Community</span>
                      <ExternalLink className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
                    </a>
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>

        {/* Neutral Community Contact Callout */}
        <div
          className={`mt-16 p-8 sm:p-10 rounded-3xl text-center border relative overflow-hidden ${
            isBot
              ? 'bg-green-900/10 border-green-800'
              : isLight
                ? 'bg-gradient-to-r from-[#fdf2f2] to-slate-50 border-slate-200'
                : 'bg-slate-900/80 border-slate-800'
          }`}
        >
          <div
            className={`inline-flex items-center justify-center p-3.5 rounded-full mb-4 ${
              isBot ? 'bg-green-900/20 text-green-500' : 'bg-[#910000]/10 text-[#910000]'
            }`}
          >
            <Users className="w-7 h-7" aria-hidden="true" />
          </div>
          <h3
            className={`text-2xl font-bold mb-3 ${
              isBot ? 'text-green-400 font-mono' : isLight ? 'text-slate-900' : 'text-white'
            }`}
          >
            Connect With House of Solupers
          </h3>
          <p
            className={`max-w-xl mx-auto mb-8 text-sm sm:text-base ${
              isBot ? 'text-green-700 font-mono' : isLight ? 'text-slate-600' : 'text-slate-400'
            }`}
          >
            Interested in hosting a workshop, hackathon session, or student developer initiative together? Reach out to our team.
          </p>
          <Button type="button" onClick={scrollToContact} theme={theme} variant="primary" icon={Mail}>
            Get in Touch
          </Button>
        </div>
      </div>
    </section>
  );
};
