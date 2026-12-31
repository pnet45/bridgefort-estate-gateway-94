
import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import PropertyCard from '../PropertyCard';
import { usePropertyContext } from '@/contexts/property';

const FeaturedProperties = () => {
  const { filteredProperties, loading } = usePropertyContext();

  // Show the latest 3 properties from database
  const featured = filteredProperties.slice(0, 3);

  return (
    <section className="section-padding bg-muted/40">
      <div className="container-custom">
        <div className="text-center mb-12 animate-fade-in focus-box-in">
          <h2 className="text-3xl font-bold mb-4">Featured Properties</h2>
          <p className="text-muted-foreground max-w-2xl mx-auto">
            Explore our selection of premium properties, handpicked for their exceptional value and investment potential. Buy plots directly online!
          </p>
        </div>
        {loading ? (
          <div className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((slot) => (
              <div key={slot} className="overflow-hidden rounded-2xl border border-border bg-card">
                <div className="aspect-[16/10] animate-pulse bg-muted" />
                <div className="space-y-3 p-5">
                  <div className="h-3 w-24 animate-pulse rounded bg-muted" />
                  <div className="h-5 w-3/4 animate-pulse rounded bg-muted" />
                  <div className="h-3 w-1/2 animate-pulse rounded bg-muted" />
                  <div className="h-9 w-full animate-pulse rounded-xl bg-muted" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {featured.map((property, index) => (
              <div
                key={property.id}
                className="animate-fade-in focus-box-in"
                style={{ animationDelay: `${index * 0.2}s` }}
              >
                <PropertyCard property={property} />
              </div>
            ))}
          </div>
        )}
        <div className="mt-12 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Button asChild size="lg" className="min-h-11 px-6 font-semibold">
            <Link to="/properties">
              View all properties <ArrowRight size={18} className="ml-2" />
            </Link>
          </Button>
          <Button asChild size="lg" variant="outline" className="min-h-11 border-estate-blue px-6 font-semibold text-estate-blue hover:bg-estate-blue hover:text-white dark:border-blue-300 dark:text-blue-200 dark:hover:bg-blue-700 dark:hover:text-white">
            <Link to="https://forms.gle/AdJt5YcxiG118Bo56" target="_blank" rel="noopener noreferrer">
              Land Purchase Inquiry <ArrowRight size={18} className="ml-2" />
            </Link>
          </Button>
        </div>
      </div>
    </section>
  );
};

export default FeaturedProperties;
