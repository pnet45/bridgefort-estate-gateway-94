import React from 'react';
import { Award, Shield, Wallet, Clock } from 'lucide-react';

const reasons = [
  {
    icon: Award,
    title: 'Expertise',
    body: 'With our years of experience and knowledge in the Nigerian real estate market.'
  },
  {
    icon: Shield,
    title: 'Security',
    body: 'All properties have verified titles, surveys and necessary documentation.'
  },
  {
    icon: Wallet,
    title: 'High Returns',
    body: 'Explore property opportunities designed around long-term value and informed investment.'
  },
  {
    icon: Clock,
    title: 'Support',
    body: 'Dedicated customer service and after-sales support for all clients.'
  }
];

const WhyChooseUs = () => {
  return (
    <section className="section-padding relative overflow-hidden bg-background text-foreground">
      <div className="container-custom relative z-10">
        <div className="text-center mb-8 md:mb-10">
          <p className="text-xs sm:text-sm font-semibold uppercase tracking-[0.16em] text-estate-purple dark:text-purple-300 mb-3">
            The Bridgefort Difference
          </p>
          <h2 className="text-2xl sm:text-3xl font-bold mb-3 text-foreground font-display">
            Why Choose Bridgefort Homes Development Ltd
          </h2>
          <p className="max-w-2xl mx-auto text-sm sm:text-base text-muted-foreground">
            We are committed to providing exceptional service and investment opportunities.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
          {reasons.map(({ icon: Icon, title, body }) => (
            <article
              key={title}
              className="group flex items-center gap-4 rounded-xl border border-border bg-card p-4 sm:p-5 text-left shadow-sm transition-colors hover:border-estate-purple/40 hover:bg-muted/40 md:flex-col md:items-center md:p-5 md:text-center"
            >
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-estate-purple/15 bg-estate-purple/10 dark:border-purple-300/20 dark:bg-purple-400/10 md:mb-1">
                <Icon size={24} strokeWidth={1.8} className="text-estate-purple dark:text-purple-300" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h3 className="text-base sm:text-lg font-semibold mb-1 text-foreground">{title}</h3>
                <p className="text-sm leading-relaxed text-muted-foreground">{body}</p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
};

export default WhyChooseUs;
