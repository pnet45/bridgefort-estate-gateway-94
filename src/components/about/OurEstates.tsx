import React from 'react';
import { Link } from 'react-router-dom';
const OurEstates = () => {
  return <section className="section-padding">
      <div className="container-custom">
        <div className="text-center mb-10">
          <h2 className="text-3xl font-bold mb-4 text-estate-blue">Our Estates: A World of Opportunity</h2>
          <p className="text-muted-foreground max-w-3xl mx-auto">
            Whether you're looking for a place to call home or an investment opportunity, our estates offer something for everyone:
          </p>
        </div>
        
        <div className="grid grid-cols-1 gap-5 sm:gap-6 md:grid-cols-3 md:gap-8">
          <div className="glass-card h-full p-5 sm:p-6 rounded-2xl text-center">
            <div className="h-64 mb-4 overflow-hidden rounded-md">
              <img src="/lovable-uploads/dfe26401-712e-4dfd-b08f-69abac4fec61.png" alt="Residential Estate" className="w-full h-full object-cover" loading="lazy" decoding="async" />
            </div>
            <h3 className="text-xl font-bold mb-2 text-estate-blue">Residential Estates</h3>
            <p className="text-muted-foreground">
              Located in serene, family-friendly environments designed for modern living.
            </p>
          </div>
          
          <div className="glass-card h-full p-5 sm:p-6 rounded-2xl text-center">
            <div className="h-64 mb-4 overflow-hidden rounded-md">
              <img src="/lovable-uploads/2d407224-4f01-42be-9972-34d176414967.png" alt="Commercial Estate" className="w-full h-full object-cover" loading="lazy" decoding="async" />
            </div>
            <h3 className="text-xl font-bold mb-2 text-estate-blue">Commercial Estates</h3>
            <p className="text-muted-foreground">
              Prime plots perfect for businesses, warehouses, or rental properties.
            </p>
          </div>
          
          <div className="glass-card h-full p-5 sm:p-6 rounded-2xl text-center">
            <div className="h-64 mb-4 overflow-hidden rounded-md">
              <img src="/lovable-uploads/c16c53fa-e9b8-4d11-829b-fbf589bfdb5a.png" alt="Land Banking" className="w-full h-full object-cover" loading="lazy" decoding="async" />
            </div>
            <h3 className="text-xl font-bold mb-2 text-estate-blue">Land Banking Options</h3>
            <p className="text-muted-foreground">
              For savvy investors looking to capitalize on land appreciation over time.
            </p>
          </div>
        </div>
        
        <div className="text-center mt-10 bg-opacity-6 p-6 sm:p-8 rounded-lg bg-gray-950">
          <h3 className="text-2xl font-bold mb-4 text-estate-blue">Join the Bridgefort Homes Development Ltd Family Today</h3>
          <p className="mb-6 max-w-3xl mx-auto text-zinc-50">
            At Bridgefort Homes Development Ltd, we're more than a real estate company; we're a bridge to your dreams. Let's help you turn your aspirations into reality, one property at a time.
          </p>
          <p className="text-lg font-medium text-estate-red mb-6">Invest now, because tomorrow begins today.</p>
          
          <Link to="/contact" className="btn-cta py-3 px-8 text-lg bg-indigo-900">
            Contact Us Today
          </Link>
        </div>
      </div>
    </section>;
};
export default OurEstates;