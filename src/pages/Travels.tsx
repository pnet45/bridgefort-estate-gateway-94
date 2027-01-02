import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Plane, Hotel, MapPin, FileCheck, Shield, Headphones, BadgeDollarSign,
  Compass, CalendarCheck, Ticket, Globe2, Check, Star, Briefcase, GraduationCap, Stethoscope, Heart, SearchX, Clock, Wallet, House
} from 'lucide-react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { Button } from '@/components/ui/button';
import {
  Accordion, AccordionContent, AccordionItem, AccordionTrigger,
} from '@/components/ui/accordion';
import TravelsFilters, { TravelFiltersState, TravelType } from '@/components/travels/TravelsFilters';
import TravelsBookingForm from '@/components/travels/TravelsBookingForm';
import TravelPartnerSearch from '@/components/travels/TravelPartnerSearch';
import heroImg from '@/assets/travels-hero.jpg';

const valueProps = [
  { icon: FileCheck, title: 'Visa Assistance', desc: 'End-to-end visa processing for tourist, business, student, and pilgrimage travel.' },
  { icon: Plane, title: 'Flight Bookings', desc: 'Best fares on premium and budget airlines across every major route.' },
  { icon: Hotel, title: 'Hotel Reservations', desc: 'Hand-picked accommodations from boutique stays to 5-star luxury.' },
  { icon: MapPin, title: 'Tour Packages', desc: 'Curated leisure, group, and bespoke itineraries to dream destinations.' },
];

type DestType = Exclude<TravelType, 'all'>;
interface Destination {
  city: string; country: string; img?: string; from: string; price: number; types: DestType[]; workProgram?: boolean;
}

const travelTypeLabels: Record<DestType, string> = {
  tourist: 'Leisure',
  business: 'Business',
  student: 'Study',
  medical: 'Medical',
  pilgrimage: 'Pilgrimage',
  luxury: 'Luxury',
  work: 'Work programme',
};

const destinations: Destination[] = [
  { city: 'Dubai', country: 'United Arab Emirates', img: 'https://images.unsplash.com/photo-1512453979798-5ea266f8880c?w=900&q=80', from: '1,850,000', price: 1850000, types: ['tourist', 'business', 'luxury'] },
  { city: 'London', country: 'United Kingdom', img: 'https://images.unsplash.com/photo-1513635269975-59663e0ac1ad?w=900&q=80', from: '2,250,000', price: 2250000, types: ['tourist', 'business', 'student', 'medical'] },
  { city: 'Istanbul', country: 'Türkiye', img: 'https://images.unsplash.com/photo-1524231757912-21f4fe3a7200?w=900&q=80', from: '1,780,000', price: 1780000, types: ['tourist', 'medical', 'pilgrimage'] },
  { city: 'Cape Town', country: 'South Africa', img: 'https://images.unsplash.com/photo-1580060839134-75a5edca2e99?w=900&q=80', from: '920,000', price: 920000, types: ['tourist', 'luxury'] },
  { city: 'Bali', country: 'Indonesia', img: 'https://images.unsplash.com/photo-1537996194471-e657df975ab4?w=900&q=80', from: '1,250,000', price: 1250000, types: ['tourist', 'luxury'] },
  { city: 'New York', country: 'United States', img: 'https://images.unsplash.com/photo-1496442226666-8d4d0e62e6e9?w=900&q=80', from: '2,000,000', price: 2000000, types: ['tourist', 'business', 'student'] },
  // Work-abroad destinations from the supplied Bridgefort Travels campaign artwork.
  { city: 'Poland', country: 'Poland', img: 'https://images.unsplash.com/photo-1519197924294-4ba991a11128?w=900&q=80', from: '6,500,000', price: 6500000, types: ['work'], workProgram: true },
  { city: 'Czech Republic', country: 'Czech Republic', img: 'https://images.unsplash.com/photo-1541849546-216549ae216d?w=900&q=80', from: '6,500,000', price: 6500000, types: ['work'], workProgram: true },
  { city: 'Serbia', country: 'Serbia', img: 'https://images.unsplash.com/photo-1555990538-1e6c1e4c1f5d?w=900&q=80', from: '6,500,000', price: 6500000, types: ['work'], workProgram: true },
  { city: 'Romania', country: 'Romania', img: 'https://images.unsplash.com/photo-1565008447742-97f6f38c985c?w=900&q=80', from: '6,500,000', price: 6500000, types: ['work'], workProgram: true },
  { city: 'Portugal', country: 'Portugal', img: 'https://images.unsplash.com/photo-1555881400-74d7acaacd8b?w=900&q=80', from: '6,500,000', price: 6500000, types: ['work'], workProgram: true },
  { city: 'Belarus', country: 'Belarus', img: 'https://images.unsplash.com/photo-1513326738677-b0c1c9e8db6d?w=900&q=80', from: '6,500,000', price: 6500000, types: ['work'], workProgram: true },
  { city: 'Moldova', country: 'Moldova', img: 'https://images.unsplash.com/photo-1562835155-7b3b4c7c6f10?w=900&q=80', from: '6,500,000', price: 6500000, types: ['work'], workProgram: true },
  { city: 'Ukraine', country: 'Ukraine', img: 'https://images.unsplash.com/photo-1561542320-9a18cd340469?w=900&q=80', from: '6,500,000', price: 6500000, types: ['work'], workProgram: true },
];

const PRICE_MIN = 500000;
const PRICE_MAX = 12000000;

const packages = [
  {
    name: 'Explorer',
    price: '6,500,000',
    tagline: 'Perfect for first-time travelers',
    perks: ['Return economy flight', '3-night hotel stay', 'Airport transfers', 'Visa support', 'Travel insurance'],
    featured: false,
  },
  {
    name: 'Premium',
    price: '7,450,000',
    tagline: 'Our most popular package',
    perks: ['Premium economy flight', '5-night 4-star hotel', 'Private city tours', 'Visa priority processing (where available)', 'Travel insurance', '24/7 concierge'],
    featured: true,
  },
  {
    name: 'Luxury',
    price: '8,500,000',
    tagline: 'Bespoke five-star experience',
    perks: ['Business class flight', '7-night 5-star resort', 'Chauffeured transport', 'VIP visa handling', 'Premium insurance', 'Personal travel butler', 'Exclusive excursions'],
    featured: false,
  },
];

const visaCategories = [
  { icon: Compass, label: 'Tourist Visa', desc: 'Schengen, UK, US, Canada, UAE, and more.' },
  { icon: Briefcase, label: 'Business Visa', desc: 'Conference, trade, and corporate travel.' },
  { icon: GraduationCap, label: 'Student Visa', desc: 'Application support for top global universities.' },
  { icon: Stethoscope, label: 'Medical Visa', desc: 'India, Turkey, Germany and UAE medical travel.' },
  { icon: Heart, label: 'Pilgrimage', desc: 'Hajj, Umrah, and Holy Land tours.' },
  { icon: Globe2, label: 'Transit & Other', desc: 'Specialty visas and re-entry processing.' },
];

const steps = [
  { n: '01', icon: Headphones, title: 'Consult', desc: 'Tell us your destination, dates, and dream.' },
  { n: '02', icon: CalendarCheck, title: 'Plan', desc: 'We design a tailored itinerary and quote.' },
  { n: '03', icon: Ticket, title: 'Book', desc: 'Flights, hotels, and visas confirmed in one place.' },
  { n: '04', icon: Plane, title: 'Travel', desc: 'You fly while we stand by 24/7 worldwide.' },
];

const testimonials = [
  { name: 'Adaeze O.', trip: 'Dubai Family Vacation', quote: 'Bridgefort handled every detail flawlessly — from visa to hotel pickup. Absolutely stress-free.' },
  { name: 'Tunde A.', trip: 'London Business Trip', quote: 'They got me a Schengen visa in record time and an unbeatable business class fare.' },
  { name: 'Mrs. Okafor', trip: 'Umrah Pilgrimage', quote: 'Spiritually fulfilling and beautifully organised. I will travel with Bridgefort again and again.' },
];

const faqs = [
  { q: 'How long does visa processing take?', a: 'Processing times vary by destination, visa category, season and consular workload. Any priority service depends on the relevant authority and may not be available.' },
  { q: 'Do you offer payment plans?', a: 'Yes. Premium and Luxury packages can be split into flexible instalments. Speak to our consultant for details.' },
  { q: 'Can you arrange group travel?', a: 'Absolutely. We organise corporate retreats, family groups, pilgrimage groups, and student tours of any size.' },
  { q: 'What if my visa is denied?', a: 'If a visa is refused, any refund depends on the written service agreement and the refundable components of the booking. Further assistance and fees will be explained before proceeding.' },
  { q: 'Are flight prices guaranteed?', a: 'Fares are confirmed at the point of ticket issuance. We always source the best available rate at the time of booking.' },
];

const Travels = () => {
  const location = useLocation();
  const bmcReferralCode = new URLSearchParams(location.search).get('bmc_ref')?.trim().toUpperCase() || '';
  const referralQuery = bmcReferralCode ? `?bmc_ref=${encodeURIComponent(bmcReferralCode)}` : '';
  useEffect(() => {
    document.title = 'Bridgefort Travels — Flights, Visas & Tours';
    const meta = document.querySelector('meta[name="description"]');
    const content = 'Bridgefort Travels: visa processing, flight bookings, hotel reservations, and curated tour packages worldwide.';
    if (meta) meta.setAttribute('content', content);
    else {
      const m = document.createElement('meta');
      m.name = 'description'; m.content = content;
      document.head.appendChild(m);
    }
  }, []);

  const [filters, setFilters] = useState<TravelFiltersState>({
    query: '',
    travelType: 'all',
    priceRange: [PRICE_MIN, PRICE_MAX],
  });
  const [bookingPackage, setBookingPackage] = useState('');
  const [bookingDestination, setBookingDestination] = useState('');

  const filteredDestinations = useMemo(() => {
    const q = filters.query.trim().toLowerCase();
    return destinations.filter((d) => {
      if (q && !`${d.city} ${d.country}`.toLowerCase().includes(q)) return false;
      if (filters.travelType !== 'all' && !d.types.includes(filters.travelType as DestType)) return false;
      if (d.price < filters.priceRange[0] || d.price > filters.priceRange[1]) return false;
      return true;
    });
  }, [filters]);

  const scrollToBooking = (pkg = '', dest = '') => {
    setBookingPackage(pkg);
    setBookingDestination(dest);
    setTimeout(() => {
      document.getElementById('booking')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  return (
    <div className="flex flex-col min-h-screen">
      <Navbar />

      {/* JSON-LD */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'TravelAgency',
        name: 'Bridgefort Travels',
        description: 'Visa, flights, hotels and bespoke tour packages.',
        areaServed: 'Worldwide',
      }) }} />

      {/* HERO */}
      <section className="relative h-[88vh] min-h-[560px] w-full overflow-hidden">
        <img
          src={heroImg}
          alt="Airplane wing soaring above clouds at sunset"
          className="absolute inset-0 w-full h-full object-cover"
          width={1920}
          height={1024}
        />
        <div className="absolute inset-0 bg-gradient-to-br from-estate-darkBlue/85 via-estate-darkBlue/60 to-estate-blue/70" />
        <div className="relative z-10 container-custom h-full flex flex-col justify-center text-white">
          <motion.span
            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}
            className="inline-block px-4 py-1.5 rounded-full bg-white/10 border border-white/20 backdrop-blur-md text-sm font-semibold tracking-wide w-fit mb-6"
          >
            Bridgefort Travels
          </motion.span>
          <motion.h1
            initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.1 }}
            className="font-display text-4xl md:text-6xl lg:text-7xl font-bold leading-tight max-w-4xl"
          >
            Explore the World with <span className="text-gradient bg-gradient-to-r from-white to-estate-blue bg-clip-text text-transparent">Bridgefort Travels</span>
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.2 }}
            className="mt-6 text-lg md:text-xl text-white/85 max-w-2xl"
          >
            From visas and flights to luxury escapes — your trusted travel partner for seamless journeys to every corner of the globe.
          </motion.p>
          <motion.div
            initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.3 }}
            className="mt-10 flex flex-wrap gap-4"
          >
            <Button variant="cta" size="lg" className="text-base" onClick={() => scrollToBooking()}>
              Plan My Trip
            </Button>
            <Button asChild variant="outline" size="lg" className="text-base bg-white/10 backdrop-blur-md border-white/40 text-white hover:bg-white hover:text-estate-darkBlue">
              <a href="#packages">Browse Packages</a>
            </Button>
          </motion.div>
        </div>
      </section>

      {/* VALUE PROPS */}
      <section className="section-padding">
        <div className="container-custom">
          <div className="text-center mb-12">
            <h2 className="font-display text-3xl md:text-4xl font-bold mb-3">Everything you need to travel well</h2>
            <p className="text-muted-foreground max-w-2xl mx-auto">One trusted partner for every part of your journey.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {valueProps.map((v, i) => (
              <motion.div
                key={v.title}
                initial={{ opacity: 0, y: 30 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5, delay: i * 0.08 }}
                className="group bg-card border rounded-2xl p-6 hover:shadow-xl hover:-translate-y-1 transition-all duration-300"
              >
                <div className="w-14 h-14 rounded-xl bg-gradient-to-br from-estate-blue to-estate-red flex items-center justify-center mb-4 transition-transform">
                  <v.icon className="text-white" size={26} />
                </div>
                <h3 className="font-display text-xl font-semibold mb-2">{v.title}</h3>
                <p className="text-muted-foreground text-sm leading-relaxed">{v.desc}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* FILTERS */}
      <TravelsFilters
        value={filters}
        onChange={setFilters}
        min={PRICE_MIN}
        max={PRICE_MAX}
        resultCount={filteredDestinations.length}
      />

      {/* DESTINATIONS */}
      <section className="section-padding pt-6 bg-muted/40">
        <div className="container-custom">
          <div className="flex flex-col md:flex-row md:items-end md:justify-between mb-10 gap-4">
            <div>
              <h2 className="font-display text-3xl md:text-4xl font-bold mb-2">Featured Destinations</h2>
              <p className="text-muted-foreground">Trending getaways our travelers love right now.</p>
              <p className="mt-1 max-w-2xl text-xs text-muted-foreground">Displayed starting prices are planning guides, not confirmed fares or package quotes. Final costs depend on travel dates, availability, visa requirements and selected services.</p>
            </div>
            <a href="#booking" className="text-estate-blue font-semibold hover:underline">Request a custom destination →</a>
          </div>

          {filteredDestinations.length === 0 ? (
            <div className="text-center py-16 bg-card border rounded-2xl">
              <SearchX className="mx-auto text-muted-foreground mb-3" size={40} />
              <h3 className="font-display text-xl font-semibold mb-1">No destinations match your filters</h3>
              <p className="text-muted-foreground mb-4">Try widening the price range or clearing the search.</p>
              <Button variant="cta" onClick={() => scrollToBooking('Custom', filters.query)}>
                Request a custom trip
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4">
              {filteredDestinations.map((d, i) => (
                <Link
                  key={d.city}
                  to={`/travels/destination/${d.city.toLowerCase().replace(/[^a-z0-9]+/g, '-')}${referralQuery}`}
                  className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-estate-blue focus-visible:ring-offset-2"
                  aria-label={`Read the ${d.country} travel guide`}
                >
                <motion.div
                  initial={{ opacity: 0, scale: 0.95 }}
                  whileInView={{ opacity: 1, scale: 1 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.45, delay: i * 0.06 }}
                  className="group flex h-full flex-col overflow-hidden rounded-xl border border-border bg-card shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-xl"
                >
                  <div className="relative aspect-[16/10] overflow-hidden bg-gradient-to-br from-estate-blue via-estate-darkBlue to-estate-red">
                    <div className="absolute inset-0 flex items-center justify-center" aria-hidden="true">
                      <Globe2 className="h-12 w-12 text-white/85" />
                    </div>
                    {d.img && (
                      <img
                        src={d.img}
                        alt={`${d.city}, ${d.country}`}
                        className="relative h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                        loading="lazy"
                        onError={(event) => { event.currentTarget.style.display = 'none'; }}
                      />
                    )}
                    {d.workProgram && (
                      <span className="absolute left-2 top-2 rounded-full bg-emerald-600 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-white shadow-sm sm:left-3 sm:top-3">
                        Work Abroad
                      </span>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col p-3 sm:p-4">
                    <h3 className="font-display text-sm font-bold leading-tight text-foreground sm:text-base">{d.country}</h3>
                    {d.city !== d.country && <p className="mt-1 text-xs leading-5 text-muted-foreground sm:text-sm">{d.city}</p>}
                    <p className="mt-2 line-clamp-2 min-h-9 text-[11px] leading-5 text-muted-foreground sm:text-xs">
                      {d.workProgram ? 'Work-abroad programme enquiries' : d.types.map((type) => travelTypeLabels[type]).join(' · ')}
                    </p>
                    <div className="mt-auto flex flex-wrap items-end justify-between gap-2 border-t border-border pt-3">
                      <span className="text-[10px] text-muted-foreground sm:text-xs">Indicative from <strong className="block text-sm font-bold text-estate-blue dark:text-blue-300 sm:text-base">₦{d.from}</strong></span>
                      <span className="rounded-full bg-estate-blue px-2.5 py-1.5 text-[10px] font-semibold text-white sm:text-xs">View details</span>
                    </div>
                  </div>
                </motion.div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* PACKAGES */}
      <section id="packages" className="section-padding">
        <div className="container-custom">
          <div className="text-center mb-12">
            <h2 className="font-display text-3xl md:text-4xl font-bold mb-3">Travel Packages</h2>
            <p className="text-muted-foreground max-w-2xl mx-auto">Pre-designed itineraries with full transparency — pick a tier or let us tailor it.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8">
            {packages.map((p, i) => (
              <motion.div
                key={p.name}
                initial={{ opacity: 0, y: 40 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5, delay: i * 0.1 }}
                className={`relative rounded-2xl p-8 border-2 transition-all ${
                  p.featured
                    ? 'border-estate-blue bg-gradient-to-br from-estate-blue to-estate-red text-white shadow-2xl scale-[1.03]'
                    : 'border-border bg-card hover:border-estate-blue hover:shadow-xl'
                }`}
              >
                {p.featured && (
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 bg-white text-estate-blue px-4 py-1 rounded-full text-xs font-bold shadow-md">
                    MOST POPULAR
                  </span>
                )}
                <h3 className="font-display text-2xl font-bold mb-1">{p.name}</h3>
                <p className={`text-sm mb-6 ${p.featured ? 'text-white/85' : 'text-muted-foreground'}`}>{p.tagline}</p>
                <div className="mb-6">
                  <span className="text-sm align-top">from ₦</span>
                  <span className="font-display text-4xl font-bold">{p.price}</span>
                  <span className={`text-sm ml-1 ${p.featured ? 'text-white/85' : 'text-muted-foreground'}`}>/ person</span>
                </div>
                <ul className="space-y-3 mb-8">
                  {p.perks.map((perk) => (
                    <li key={perk} className="flex items-start gap-2 text-sm">
                      <Check size={18} className={p.featured ? 'text-white shrink-0 mt-0.5' : 'text-estate-blue shrink-0 mt-0.5'} />
                      <span>{perk}</span>
                    </li>
                  ))}
                </ul>
                <Button
                  className={`w-full ${p.featured ? 'bg-white text-estate-blue hover:bg-white/90' : ''}`}
                  variant={p.featured ? 'default' : 'cta'}
                  onClick={() => scrollToBooking(p.name)}
                >
                  Enquire Now
                </Button>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* VISA SERVICES */}
      <section className="section-padding bg-gradient-to-br from-estate-darkBlue to-estate-blue text-white">
        <div className="container-custom">
          <div className="text-center mb-12">
            <h2 className="font-display text-3xl md:text-4xl font-bold mb-3">Visa Services</h2>
            <p className="text-white/80 max-w-2xl mx-auto">Expert documentation and embassy liaison across every major category.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {visaCategories.map((v, i) => (
              <motion.div
                key={v.label}
                initial={{ opacity: 0, x: -20 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.4, delay: i * 0.06 }}
                className="bg-white/10 backdrop-blur-md border border-white/15 rounded-xl p-6 hover:bg-white/15 transition"
              >
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
                    <v.icon size={22} className="text-white" />
                  </div>
                  <div>
                    <div className="font-display text-lg font-semibold">{v.label}</div>
                    <div className="text-sm text-white/75">{v.desc}</div>
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* TRAVEL & WORK IN EUROPE CAMPAIGN */}
      <section className="section-padding bg-gradient-to-br from-[#0a1a3a] via-[#0f2452] to-[#0a1a3a] text-white overflow-hidden relative">
        <div className="container-custom">
          <div className="grid lg:grid-cols-2 gap-10 items-center">
            <div>
              <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/10 border border-amber-400/40 text-xs uppercase tracking-[0.2em] text-amber-300 mb-5">
                <Plane className="h-3.5 w-3.5" /> Bridgefort Travels
              </span>
              <h2 className="font-display text-3xl md:text-5xl font-bold leading-tight mb-3">
                Travel &amp; <span className="text-amber-400">Work</span> in Europe
              </h2>
              <p className="text-lg text-white/85 mb-2">
                Indicative salary: <span className="font-bold text-amber-300">€500 to €1,500 monthly</span>
              </p>
              <p className="text-white/70 mb-6 max-w-lg">
                Work-abroad and residence application support across eight destinations. The campaign artwork lists estimated total costs from ₦6.5M to ₦12M, with instalment options and processing timelines of approximately 1–5 months. Eligibility, job availability, visa decisions and final costs depend on the employer, country and official requirements; no visa outcome is guaranteed.
              </p>

              <p className="text-sm font-semibold uppercase tracking-wide text-amber-300 mb-3">
                Featured Work-Abroad Destinations:
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-8 max-w-lg">
                {destinations.filter((d) => d.workProgram).map((d) => (
                  <button
                    key={d.city}
                    onClick={() => scrollToBooking('Work & Travel Europe', d.city)}
                    className="flex items-center gap-2 bg-white/10 hover:bg-white/20 border border-white/15 rounded-lg px-3 py-2 text-sm transition-colors text-left"
                  >
                    <Globe2 className="h-4 w-4 shrink-0" aria-hidden="true" /> {d.city}
                  </button>
                ))}
              </div>

              <div className="grid sm:grid-cols-2 gap-3 mb-7">
                {[
                  { country: 'Poland', roles: 'Warehouse, metal production, field work', age: '18–50', salary: '€1,100–€1,500' },
                  { country: 'Czech Republic', roles: 'Warehouse, lawn care, forestry, cleaning', age: '18–52', salary: '€700–€1,300' },
                  { country: 'Serbia', roles: 'Fruit and vegetable packing, solar installation, courier', age: '18–55', salary: '€550–€950' },
                  { country: 'Romania', roles: 'Meat factory', age: '18–55', salary: '€800–€900' },
                  { country: 'Portugal', roles: 'Fruit and vegetable farm', age: '18–45', salary: '€800–€1,100' },
                  { country: 'Belarus', roles: 'Farm work', age: '18–55', salary: '€700–€900' },
                  { country: 'Moldova', roles: 'Hotel housekeeping', age: '18–50', salary: '€600–€700' },
                  { country: 'Ukraine', roles: 'Food warehouse, factory, pasta production, postal and transport work', age: '18–55', salary: '€500–€1,000' },
                ].map((item) => (
                  <button key={item.country} onClick={() => scrollToBooking('Work & Travel Europe', item.country)} className="text-left rounded-xl border border-white/15 bg-white/10 hover:bg-white/15 p-4 transition-colors">
                    <div className="flex items-start justify-between gap-3">
                      <span className="font-bold text-white">{item.country}</span>
                      <span className="text-xs font-semibold text-amber-300 whitespace-nowrap">{item.salary} / month</span>
                    </div>
                    <p className="text-sm text-white/75 mt-2">{item.roles}</p>
                    <div className="flex items-center gap-2 text-xs text-white/60 mt-3"><Clock className="h-3.5 w-3.5" /> Age range shown in campaign: {item.age}</div>
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-3 mb-7 text-sm text-white/80">
                <span className="inline-flex items-center gap-2"><House className="h-4 w-4 text-amber-300" /> Accommodation support may be available</span>
                <span className="inline-flex items-center gap-2"><Shield className="h-4 w-4 text-amber-300" /> Document and permit guidance</span>
                <span className="inline-flex items-center gap-2"><Wallet className="h-4 w-4 text-amber-300" /> Instalment plans subject to terms</span>
              </div>
              <div className="flex flex-wrap gap-4">
                <Button variant="cta" size="lg" onClick={() => scrollToBooking('Work & Travel Europe')}>
                  Apply for Work &amp; Travel
                </Button>
                <Button asChild size="lg" variant="outline" className="bg-transparent border-white/40 text-white hover:bg-white hover:text-estate-darkBlue">
                  <a href="tel:+2348130046939">Call +234 813 004 6939</a>
                </Button>
              </div>
            </div>

            <div className="space-y-6">
              {/* Embedded flyer */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.6 }}
                className="rounded-2xl overflow-hidden border border-white/15 shadow-2xl max-w-xs mx-auto lg:mx-0"
              >
                <picture>
                  <source srcSet="/lovable-uploads/travels-flyer.webp" type="image/webp" />
                  <img
                    src="/lovable-uploads/travels-flyer.jpg"
                    alt="Bridgefort Travels — Travel & Work in Europe flyer"
                    className="w-full h-auto"
                    loading="lazy"
                  />
                </picture>
              </motion.div>

              {/* Fees covered */}
              <div className="bg-white/5 border border-white/10 rounded-2xl p-5">
                <p className="text-sm font-semibold uppercase tracking-wide text-amber-300 mb-3">
                  Depending on the written service agreement, fees may cover:
                </p>
                <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm text-white/85">
                  {[
                    'Visa application support (outcome not guaranteed)', 'Flight Ticket',
                    'Work Permit', 'Accommodation',
                    'Residence Permit', 'Processing Fees (Abroad)',
                    'Job/Employment Offer', 'Processing Fees (Nigeria)',
                    'Travel Itinerary', 'Government Taxes/Fees',
                  ].map((f) => (
                    <div key={f} className="flex items-center gap-2">
                      <Check className="h-3.5 w-3.5 text-emerald-400 shrink-0" /> {f}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section className="section-padding">
        <div className="container-custom">
          <div className="text-center mb-12">
            <h2 className="font-display text-3xl md:text-4xl font-bold mb-3">How It Works</h2>
            <p className="text-muted-foreground max-w-2xl mx-auto">Four simple steps from idea to take-off.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 relative">
            {steps.map((s, i) => (
              <motion.div
                key={s.n}
                initial={{ opacity: 0, y: 30 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5, delay: i * 0.1 }}
                className="relative bg-card border rounded-2xl p-6 hover:shadow-xl transition-all hover:-translate-y-1"
              >
                <div className="absolute -top-4 -right-4 font-display text-5xl font-bold text-estate-blue/15">{s.n}</div>
                <div className="w-12 h-12 rounded-xl bg-estate-blue/10 flex items-center justify-center mb-4">
                  <s.icon size={22} className="text-estate-blue" />
                </div>
                <h3 className="font-display text-xl font-semibold mb-2">{s.title}</h3>
                <p className="text-muted-foreground text-sm">{s.desc}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* WHY CHOOSE */}
      <section className="section-padding bg-muted/40">
        <div className="container-custom">
          <div className="text-center mb-12">
            <h2 className="font-display text-3xl md:text-4xl font-bold mb-3">Why Choose Bridgefort Travels</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              { icon: Shield, title: 'Travel Planning Support', desc: 'We help coordinate travel arrangements and explain supplier and booking details before confirmation.' },
              { icon: Headphones, title: '24/7 Support', desc: 'Live travel concierge before, during, and after your trip.' },
              { icon: BadgeDollarSign, title: 'Clear, Indicative Pricing', desc: 'Compare the written quote, inclusions and supplier terms before confirming a booking.' },
            ].map((w, i) => (
              <motion.div
                key={w.title}
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5, delay: i * 0.1 }}
                className="text-center p-8 bg-card rounded-2xl border hover:shadow-xl transition-shadow"
              >
                <div className="w-16 h-16 mx-auto rounded-full bg-gradient-to-br from-estate-blue to-estate-red flex items-center justify-center mb-4">
                  <w.icon size={28} className="text-white" />
                </div>
                <h3 className="font-display text-xl font-semibold mb-2">{w.title}</h3>
                <p className="text-muted-foreground">{w.desc}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* TESTIMONIALS */}
      <section className="section-padding">
        <div className="container-custom">
          <div className="text-center mb-12">
            <h2 className="font-display text-3xl md:text-4xl font-bold mb-3">Travelers Love Us</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {testimonials.map((t, i) => (
              <motion.div
                key={t.name}
                initial={{ opacity: 0, scale: 0.95 }}
                whileInView={{ opacity: 1, scale: 1 }}
                viewport={{ once: true }}
                transition={{ duration: 0.4, delay: i * 0.08 }}
                className="bg-card border rounded-2xl p-6 hover:shadow-xl transition-shadow"
              >
                <div className="flex gap-1 mb-3">
                  {Array.from({ length: 5 }).map((_, idx) => (
                    <Star key={idx} size={18} className="fill-estate-blue text-estate-blue" />
                  ))}
                </div>
                <p className="text-foreground italic mb-5">"{t.quote}"</p>
                <div className="font-display font-semibold">{t.name}</div>
                <div className="text-sm text-muted-foreground">{t.trip}</div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="section-padding bg-muted/40">
        <div className="container-custom max-w-3xl">
          <div className="text-center mb-10">
            <h2 className="font-display text-3xl md:text-4xl font-bold mb-3">Frequently Asked Questions</h2>
          </div>
          <Accordion type="single" collapsible className="space-y-3">
            {faqs.map((f, i) => (
              <AccordionItem
                key={i}
                value={`item-${i}`}
                className="bg-card border rounded-xl px-5"
              >
                <AccordionTrigger className="font-display font-semibold text-left hover:text-estate-blue">
                  {f.q}
                </AccordionTrigger>
                <AccordionContent className="text-muted-foreground">{f.a}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </section>

      {/* LIVE BOOKING.COM SEARCH */}
      <TravelPartnerSearch />

      {/* BOOKING / ENQUIRY FORM */}
      <TravelsBookingForm initialPackage={bookingPackage} initialDestination={bookingDestination} />


      {/* CTA */}
      <section className="relative py-20 bg-gradient-to-r from-estate-blue via-estate-darkBlue to-estate-red text-white overflow-hidden">
        <div className="absolute inset-0 opacity-20" style={{ backgroundImage: 'radial-gradient(circle at 20% 30%, white 1px, transparent 1px), radial-gradient(circle at 70% 60%, white 1px, transparent 1px)', backgroundSize: '40px 40px' }} />
        <div className="relative container-custom text-center">
          <h2 className="font-display text-4xl md:text-5xl font-bold mb-4">Ready to Take Off?</h2>
          <p className="text-lg md:text-xl text-white/85 max-w-2xl mx-auto mb-8">
            Speak with a Bridgefort travel consultant today and start planning your next unforgettable journey.
          </p>
          <div className="flex flex-wrap justify-center gap-4">
            <Button asChild size="lg" className="bg-white text-estate-blue hover:bg-white/90 text-base font-semibold">
              <Link to="/contact">Start Planning</Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="bg-transparent border-white text-white hover:bg-white hover:text-estate-blue text-base font-semibold">
              <a href="https://wa.me/2348030624059?text=Hello!%20I%20would%20like%20to%20know%20more%20about%20how%20I%20can%20plan%20my%20travels" target="_blank" rel="noopener noreferrer">Chat on WhatsApp</a>
            </Button>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
};

export default Travels;
