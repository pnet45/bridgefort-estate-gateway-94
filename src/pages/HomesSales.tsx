import React from 'react';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import WhatsAppChat from '../components/WhatsAppChat';
import PropertyFilters from '../components/properties/PropertyFilters';
import PropertyGrid from '../components/properties/PropertyGrid';
import { PropertyProvider } from '../contexts/property';
import { Home, MapPin, Bed, Bath, DollarSign } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';

const HomesSales = () => {
  return (
    <PropertyProvider>
      <div className="flex min-h-screen flex-col overflow-x-clip bg-background text-foreground">
        <Helmet>
          <title>Luxury Homes & Apartments for Sale and Rent | Bridgefort Homes</title>
          <meta name="description" content="Discover luxury houses, apartments and rental properties in Lagos, Ogun and other Nigerian locations. Explore property details and contact Bridgefort Homes to arrange an inspection." />
          <link rel="canonical" href="https://www.bridgeforthomes.com/homes-sales" />
          <meta property="og:title" content="Luxury Homes & Apartments | Bridgefort Homes" />
          <meta property="og:description" content="Explore homes, apartments and rental properties across Nigeria." />
          <meta property="og:url" content="https://www.bridgeforthomes.com/homes-sales" />
          <meta property="og:type" content="website" />
        </Helmet>
        <Navbar />
        
        {/* Hero Section */}
        <section className="relative bg-gradient-to-r from-estate-blue to-estate-darkBlue text-white py-20">
          <div className="container-custom text-center">
            <div className="flex justify-center mb-6">
              <Home size={60} className="text-white" />
            </div>
            <h1 className="text-4xl md:text-6xl font-bold mb-6">Luxury Homes for Sale & Rent</h1>
            <p className="text-xl md:text-2xl max-w-3xl mx-auto">
              Discover premium residential properties across Lagos, Asaba, and Ogun State. 
              From modern apartments to luxury detached homes.
            </p>
          </div>
        </section>

        {/* Properties Section */}
        <section className="section-padding bg-muted/40">
          <div className="container-custom">
            <div className="text-center mb-12">
              <h2 className="text-3xl font-bold mb-4">Available Homes for Sale & Rent</h2>
              <p className="text-muted-foreground max-w-2xl mx-auto">
                Browse our collection of luxury homes, apartments, and rental properties in prime locations. Find your dream home for purchase or rent.
              </p>
              <div className="mt-4">
                <Link 
                  to="/properties" 
                  className="text-estate-blue dark:text-blue-300 hover:text-estate-darkBlue dark:hover:text-blue-200 underline"
                >
                  View All Properties →
                </Link>
              </div>
            </div>
            
            <PropertyFilters />
            <PropertyGrid filterCategory="home" enhanced={true} />
          </div>
        </section>

        {/* Features Section */}
        <section className="section-padding bg-background">
          <div className="container-custom">
            <h2 className="text-3xl font-bold text-center mb-12">Why Choose Our Homes?</h2>
            <div className="grid md:grid-cols-3 gap-8">
              <div className="text-center">
                <MapPin size={50} className="text-estate-blue mx-auto mb-4" />
                <h3 className="text-xl font-semibold mb-3">Prime Locations</h3>
                <p className="text-muted-foreground">Properties in the most desirable areas of Lagos, Asaba, and Ogun State</p>
              </div>
              <div className="text-center">
                <Bed size={50} className="text-estate-red mx-auto mb-4" />
                <h3 className="text-xl font-semibold mb-3">Modern Amenities</h3>
                <p className="text-muted-foreground">Fully equipped with contemporary features and luxury finishes</p>
              </div>
              <div className="text-center">
                <DollarSign size={50} className="text-green-600 mx-auto mb-4" />
                <h3 className="text-xl font-semibold mb-3">Flexible Payment</h3>
                <p className="text-muted-foreground">Multiple payment options for both purchase and rental agreements</p>
              </div>
            </div>
          </div>
        </section>

        <Footer />
        <WhatsAppChat />
      </div>
    </PropertyProvider>
  );
};

export default HomesSales;