import React from 'react';
const WhyRealEstate = () => {
  return <section className="section-padding my-0">
      <div className="container-custom">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12">
          <div>
            <h2 className="text-3xl font-bold mb-6 text-estate-blue">
              Unlock the Future with Bridgefort Homes Development Ltd
            </h2>
            <p className="text-muted-foreground mb-6">
              Did you know that over 90% of the world's millionaires have built wealth through real estate? In Nigeria, real estate is not just a wealth creation tool; it's a hedge against inflation, a symbol of generational wealth, and a cornerstone of economic growth. With Nigeria's urban population set to double by 2050, the demand for quality housing and strategically located properties has never been higher.
            </p>
            <p className="text-muted-foreground mb-6">
              At Bridgefort Homes Development Ltd, we're not just selling properties—we're building legacies. We provide secure, affordable, and strategically located real estate solutions designed to help you achieve financial freedom and secure your future.
            </p>

            <h3 className="text-2xl font-bold mb-4">Why Real Estate, Why Now?</h3>
            <ul className="space-y-3 mb-6">
              <li className="flex items-start">
                <span className="text-estate-blue mr-2 font-bold">•</span>
                <span className="text-muted-foreground">
                  <strong>Unprecedented Growth:</strong> Real estate in Nigeria has consistently outperformed most investment classes, yielding high returns even during economic downturns.
                </span>
              </li>
              <li className="flex items-start">
                <span className="text-estate-blue mr-2 font-bold">•</span>
                <span className="text-muted-foreground">
                  <strong>Safety and Stability:</strong> Unlike volatile markets, land and property are tangible assets that appreciate over time.
                </span>
              </li>
              <li className="flex items-start">
                <span className="text-estate-blue mr-2 font-bold">•</span>
                <span className="text-muted-foreground">
                  <strong>Demand Surge:</strong> Urbanization and population growth mean real estate will remain a hotcake in both the short and long term.
                </span>
              </li>
            </ul>
            <img src="/images/propertyforsale.jpg" alt="Bridgefort Luxury Apartments Promo" className="w-full max-w-xs sm:max-w-sm md:max-w-md mx-auto rounded-lg shadow-lg mb-6 animate-fade-in transition-transform duration-300 block" style={{
            objectFit: 'cover'
          }} />
          </div>
          <div>
            <img alt="Real Estate Investment" className="w-full h-auto rounded-lg shadow-lg mb-8 hover:scale-[1.02] transition-transform duration-300 object-scale-down" src="/lovable-uploads/0894eeae-21d6-4870-ada2-1d871b045dee.jpg" loading="lazy" decoding="async" />
            <h3 className="text-2xl font-bold mb-4">Why Choose Bridgefort Homes Development Ltd?</h3>
            <p className="text-muted-foreground mb-6">
              At Bridgefort Homes Development Ltd, we stand out because of our unwavering commitment to excellence, transparency, and customer satisfaction. With estates strategically located in high-demand areas, we ensure our clients get maximum returns on investment (ROI) while enjoying the peace of mind that comes with secure land ownership.
            </p>

            <h3 className="text-2xl font-bold mb-4">Our Unique Offerings:</h3>
            <div className="space-y-4">
              <div>
                <h4 className="text-xl font-semibold mb-2">1. Strategic Locations:</h4>
                <p className="text-muted-foreground">
                  We have estates in prime areas that promise high appreciation value, excellent connectivity, and proximity to essential amenities like schools, hospitals, and business districts.
                </p>
              </div>
              <div>
                <h4 className="text-xl font-semibold mb-2">2. Flexible Payment Plans:</h4>
                <p className="text-muted-foreground">
                  We understand that affordability is key. That's why we offer payment plans tailored to suit your budget, making it easier for you to own your dream property.
                </p>
              </div>
              <div>
                <h4 className="text-xl font-semibold mb-2">3. Verified and Secure Titles:</h4>
                <p className="text-muted-foreground">
                  Every property we sell is thoroughly vetted, ensuring you receive genuine documentation and total peace of mind.
                </p>
              </div>
              <div>
                <h4 className="text-xl font-semibold mb-2">4. Customer-Centric Approach:</h4>
                <p className="text-muted-foreground">
                  We're not just selling land; we're partnering with you to secure your future. From initial inquiries to after-sales support, we're with you every step of the way.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>;
};
export default WhyRealEstate;