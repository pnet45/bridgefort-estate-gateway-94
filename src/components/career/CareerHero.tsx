import React from 'react';
import { Link } from 'react-router-dom';
const CareerHero = () => {
  return <section className="relative pt-[88px] lg:pt-[104px]">
      <div className="relative h-[60vh] min-h-[520px] max-h-[760px] bg-cover bg-center" style={{
      backgroundImage: 'url(/lovable-uploads/b006d931-462b-4646-97c9-0b2f3bc1d210.jpg)'
    }}>
        <div className="absolute inset-0 hero-overlay flex items-center py-10">
          <div className="container-custom text-white">
            <div className="max-w-3xl rounded-none mx-0 px-0 py-px my-px">
              <h1 className="text-3xl font-bold leading-tight text-white sm:text-4xl md:text-6xl mb-6 animate-slide-in-left">
                Build Your Career With Us
              </h1>
              <p className="mb-8 max-w-2xl text-base leading-7 text-white/95 animate-fade-in sm:text-lg md:text-xl hero-text">
                Join Nigeria's leading real estate company and be part of a team that's 
                transforming the property investment landscape across the country.
              </p>
              <div className="flex flex-wrap gap-4 animate-scale-in">
                <Link to="#positions" className="btn-primary bg-estate-blue hover:bg-estate-darkBlue">
                  View Open Positions
                </Link>
                <Link to="/contact" className="bg-transparent border-2 border-white text-white hover:bg-white hover:text-estate-blue font-medium py-2 px-6 rounded transition duration-300">
                  Contact HR
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>;
};
export default CareerHero;