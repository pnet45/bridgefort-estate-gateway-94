import React from 'react';
const ServicesHero = () => {
  return <section className="relative pt-[88px] lg:pt-[104px]">
      <div className="h-[60vh] min-h-[440px] max-h-[680px] md:h-[50vh] bg-cover bg-center" style={{
      backgroundImage: 'url(https://images.unsplash.com/photo-1487958449943-2429e8be8625?ixlib=rb-4.0.3&auto=format&fit=crop&w=1500&q=80)'
    }}>
        <div className="absolute inset-0 hero-overlay flex items-center py-10">
          <div className="container-custom text-white">
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold mb-4 leading-tight text-white">Investment Services</h1>
            <p className="text-base sm:text-lg md:text-xl leading-7 max-w-2xl text-white/95 hero-text">Discover our comprehensive range of real estate investment services designed to maximize your returns and secure your future.</p>
          </div>
        </div>
      </div>
    </section>;
};
export default ServicesHero;