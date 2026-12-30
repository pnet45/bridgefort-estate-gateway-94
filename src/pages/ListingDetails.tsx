import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Listing } from '@/types/listing';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { MapPin, Bed, Bath, Car, Maximize, Calendar, ArrowLeft, Star, Shield, ChevronLeft, ChevronRight } from 'lucide-react';

import PropertyReviews from '@/components/reviews/PropertyReviews';
import { usePropertyView } from '@/hooks/usePropertyViews';
import ListingInquiryActions from '@/components/listings/ListingInquiryActions';
import { listenForPublicDataRevalidation, readPublicDataCache, subscribePublicDataCache, writePublicDataCache } from '@/lib/publicDataCache';

const ListingDetails = () => {
  const { id } = useParams<{ id: string }>();
  const [listing, setListing] = useState<Listing | null>(() => id ? readPublicDataCache<Listing>(`public-listing-detail-v2:${id}`) : null);
  const [loading, setLoading] = useState(() => !id || !readPublicDataCache<Listing>(`public-listing-detail-v2:${id}`));
  const [activePhoto, setActivePhoto] = useState(0);

  // Track view
  usePropertyView(id || '', 'listing');

  useEffect(() => {
    if (!id) return;
    let active = true;
    const cacheKey = `public-listing-detail-v2:${id}`;
    // Retire the previous wildcard snapshot, which could contain owner contact PII.
    window.localStorage.removeItem(`bridgefort:public-data:v1:public-listing-detail:${id}`);
    const cached = readPublicDataCache<Listing>(cacheKey);
    if (cached) {
      setListing(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }

    const fetchListing = async () => {
      const { data, error } = await supabase
        .from('listings')
        .select('id,region,city,estate,title,description,property_type,price_amount,price_currency,price_period,address,latitude,longitude,built_sqm,land_sqm,bedrooms,bathrooms,parking,parking_type,year_built,amenities,photos,video_tours,drone_footage,floor_plans,tour_3d_url,deposit_amount,monthly_rent,annual_rent,payment_options,maintenance_fees,hoa_fees,min_rental_months,max_rental_months,price_negotiable,hotspot,roi_percent,ownership_status,tax_status,encumbrances,is_featured,is_published,created_at,updated_at')
        .eq('id', id)
        .eq('is_published', true)
        .maybeSingle();

      if (!active) return;
      if (!error && data) {
        const nextListing = data as unknown as Listing;
        writePublicDataCache(cacheKey, nextListing);
        setListing(nextListing);
      } else if (!error || !cached) {
        if (!error) window.localStorage.removeItem(`bridgefort:public-data:v1:${cacheKey}`);
        setListing(null);
      }
      setLoading(false);
    };

    void fetchListing();
    const channel = supabase
      .channel(`public_listing_detail_${id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'listings' }, (payload) => {
        const previous = payload.old as Record<string, unknown> | undefined;
        const next = payload.new as Record<string, unknown> | undefined;
        if (previous?.id === id || next?.id === id) void fetchListing();
      })
      .subscribe();
    const stopRevalidation = listenForPublicDataRevalidation(cacheKey, () => void fetchListing());
    const stopCacheSync = subscribePublicDataCache<Listing>(cacheKey, (nextListing) => {
      setListing(nextListing);
      setLoading(false);
    });

    return () => {
      active = false;
      stopRevalidation();
      stopCacheSync();
      void supabase.removeChannel(channel);
    };
  }, [id]);

  const formatPrice = (amount: number) =>
    new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 }).format(amount);

  if (loading) {
    return (
      <div className="flex flex-col min-h-screen">
        <Navbar />
        <main className="container-custom flex-1 space-y-6 px-4 pb-16 pt-[112px]">
          <div className="h-5 w-36 animate-pulse rounded bg-muted" />
          <div className="h-64 animate-pulse rounded-2xl bg-muted sm:h-96 lg:h-[500px]" />
          <div className="grid gap-8 lg:grid-cols-[2fr_1fr]">
            <div className="space-y-4"><div className="h-8 w-3/4 animate-pulse rounded bg-muted" /><div className="h-4 w-1/2 animate-pulse rounded bg-muted" /><div className="h-4 w-full animate-pulse rounded bg-muted" /><div className="h-4 w-5/6 animate-pulse rounded bg-muted" /></div>
            <div className="h-64 animate-pulse rounded-2xl bg-muted" />
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  if (!listing) {
    return (
      <div className="flex flex-col min-h-screen">
        <Navbar />
        <div className="flex-1 flex flex-col items-center justify-center pt-20 gap-4">
          <p className="text-xl font-semibold">Listing not found</p>
          <Link to="/listings"><Button variant="outline"><ArrowLeft className="w-4 h-4 mr-2" />Back to Listings</Button></Link>
        </div>
        <Footer />
      </div>
    );
  }

  const photos = listing.photos?.length ? listing.photos : ['/placeholder.svg'];

  return (
    <div className="flex flex-col min-h-screen">
      <Navbar />
      <main className="flex-1 pt-[88px] lg:pt-[104px]">
        {/* Breadcrumb */}
        <div className="container-custom py-4">
          <Link to="/listings" className="text-sm text-muted-foreground hover:text-primary flex items-center gap-1">
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Listings
          </Link>
        </div>

        {/* Gallery */}
        <div className="container-custom">
          <div className="relative rounded-2xl overflow-hidden bg-muted h-64 sm:h-96 lg:h-[500px]">
            <img src={photos[activePhoto]} alt={listing.title} className="w-full h-full object-cover" loading="eager" decoding="async" fetchPriority="high" />
            {photos.length > 1 && (
              <>
                <button type="button" aria-label="Show previous property photo" onClick={() => setActivePhoto(p => (p - 1 + photos.length) % photos.length)} className="absolute left-3 top-1/2 -translate-y-1/2 bg-background/80 backdrop-blur-sm rounded-full p-2 hover:bg-background transition">
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button type="button" aria-label="Show next property photo" onClick={() => setActivePhoto(p => (p + 1) % photos.length)} className="absolute right-3 top-1/2 -translate-y-1/2 bg-background/80 backdrop-blur-sm rounded-full p-2 hover:bg-background transition">
                  <ChevronRight className="w-5 h-5" />
                </button>
                <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex gap-1.5">
                  {photos.map((_, i) => (
                    <button key={i} type="button" aria-label={`Show property photo ${i + 1}`} aria-pressed={i === activePhoto} onClick={() => setActivePhoto(i)} className={`w-2 h-2 rounded-full transition ${i === activePhoto ? 'bg-primary scale-125' : 'bg-white/60'}`} />
                  ))}
                </div>
              </>
            )}
            <div className="absolute top-3 left-3 flex gap-2">
              {listing.is_featured && <Badge className="bg-accent text-accent-foreground"><Star className="w-3 h-3 mr-1" />Featured</Badge>}
              <Badge className="bg-primary text-primary-foreground capitalize">{listing.price_period}</Badge>
              <Badge variant="secondary">{listing.property_type}</Badge>
            </div>
          </div>

          {/* Thumbnails */}
          {photos.length > 1 && (
            <div className="flex gap-2 mt-3 overflow-x-auto pb-2">
              {photos.map((p, i) => (
                <button key={i} type="button" aria-label={`View property photo ${i + 1}`} aria-pressed={i === activePhoto} onClick={() => setActivePhoto(i)} className={`flex-shrink-0 w-20 h-14 rounded-lg overflow-hidden border-2 transition ${i === activePhoto ? 'border-primary' : 'border-transparent'}`}>
                  <img src={p} alt="" className="w-full h-full object-cover" loading="lazy" decoding="async" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Content */}
        <div className="container-custom py-8">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* Main details */}
            <div className="lg:col-span-2 space-y-6">
              <div>
                <h1 className="text-2xl lg:text-4xl font-bold text-foreground">{listing.title}</h1>
                <p className="text-muted-foreground flex items-center gap-1 mt-2 text-lg">
                  <MapPin className="w-4 h-4" />{listing.address || listing.city || listing.region}
                  {listing.hotspot && <span className="text-primary ml-2">· {listing.hotspot}</span>}
                </p>
                <p className="text-3xl font-bold text-primary mt-4">{formatPrice(listing.price_amount)}</p>
                {listing.price_negotiable && <Badge variant="outline" className="mt-2">Price Negotiable</Badge>}
              </div>

              {/* Specs */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {listing.bedrooms > 0 && (
                  <div className="bg-muted/50 rounded-xl p-4 text-center">
                    <Bed className="w-6 h-6 mx-auto text-primary" />
                    <p className="font-bold mt-1">{listing.bedrooms}</p>
                    <p className="text-xs text-muted-foreground">Bedrooms</p>
                  </div>
                )}
                {listing.bathrooms > 0 && (
                  <div className="bg-muted/50 rounded-xl p-4 text-center">
                    <Bath className="w-6 h-6 mx-auto text-primary" />
                    <p className="font-bold mt-1">{listing.bathrooms}</p>
                    <p className="text-xs text-muted-foreground">Bathrooms</p>
                  </div>
                )}
                {listing.parking > 0 && (
                  <div className="bg-muted/50 rounded-xl p-4 text-center">
                    <Car className="w-6 h-6 mx-auto text-primary" />
                    <p className="font-bold mt-1">{listing.parking}</p>
                    <p className="text-xs text-muted-foreground">Parking</p>
                  </div>
                )}
                {(listing.built_sqm || listing.land_sqm) && (
                  <div className="bg-muted/50 rounded-xl p-4 text-center">
                    <Maximize className="w-6 h-6 mx-auto text-primary" />
                    <p className="font-bold mt-1">{listing.built_sqm || listing.land_sqm}m²</p>
                    <p className="text-xs text-muted-foreground">{listing.built_sqm ? 'Built Area' : 'Land Area'}</p>
                  </div>
                )}
              </div>

              {/* Description */}
              {listing.description && (
                <div>
                  <h2 className="text-xl font-bold mb-3">Description</h2>
                  <p className="text-muted-foreground whitespace-pre-line">{listing.description}</p>
                </div>
              )}

              {/* Amenities */}
              {listing.amenities?.length > 0 && (
                <div>
                  <h2 className="text-xl font-bold mb-3">Amenities</h2>
                  <div className="flex flex-wrap gap-2">
                    {listing.amenities.map(a => <Badge key={a} variant="secondary">{a}</Badge>)}
                  </div>
                </div>
              )}

              {/* Payment options */}
              {listing.payment_options?.length > 0 && (
                <div>
                  <h2 className="text-xl font-bold mb-3">Payment Options</h2>
                  <div className="flex flex-wrap gap-2">
                    {listing.payment_options.map(p => <Badge key={p} variant="outline">{p}</Badge>)}
                  </div>
                </div>
              )}
            </div>

            {/* Sidebar */}
            <div className="space-y-6">
              {/* Contact card */}
              <div className="bg-card border border-border rounded-2xl p-6 space-y-4 sticky top-24">
                <h3 className="font-bold text-lg">Interested in this property?</h3>
                <p className="text-sm text-muted-foreground">Contact the listing agent to schedule a viewing or request more information.</p>
                <ListingInquiryActions listingId={listing.id} title={listing.title} />
              </div>

              {/* Disclosures */}
              <div className="bg-muted/30 border border-border rounded-2xl p-6 space-y-3">
                <h3 className="font-bold flex items-center gap-2"><Shield className="w-4 h-4 text-primary" />Property Disclosures</h3>
                <div className="text-sm space-y-2 text-muted-foreground">
                  <p>Ownership: <span className="font-medium text-foreground">{listing.ownership_status || 'N/A'}</span></p>
                  <p>Tax Status: <span className="font-medium text-foreground">{listing.tax_status || 'N/A'}</span></p>
                  <p>Encumbrances: <span className="font-medium text-foreground">{listing.encumbrances || 'N/A'}</span></p>
                </div>
                {listing.year_built && (
                  <p className="text-sm text-muted-foreground flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5" /> Built in {listing.year_built}
                  </p>
                )}
                {listing.roi_percent && (
                  <p className="text-sm font-medium text-primary">Est. ROI: {listing.roi_percent}%</p>
                )}
              </div>
            </div>
          </div>

          {/* Reviews Section */}
          <div className="max-w-4xl mx-auto px-4 py-12">
            <h2 className="text-2xl font-bold text-foreground mb-6">Reviews & Ratings</h2>
            <PropertyReviews propertyId={id!} propertyType="listing" />
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
};

export default ListingDetails;
