import Navbar from '../components/Navbar';
import { Link } from 'react-router-dom';
import Footer from '../components/Footer';
import PropertySearch from '../components/PropertySearch';
import WhatsAppChat from '../components/WhatsAppChat';
import MissionStatement from '../components/MissionStatement';
import FeaturedProperties from '../components/home/FeaturedProperties';
import InvestmentServices from '../components/home/InvestmentServices';
import WhyChooseUs from '../components/home/WhyChooseUs';
import Testimonials from '../components/home/Testimonials';
import Partners from '../components/home/Partners';
import CTASection from '../components/home/CTASection';
import SeminarAndTraining from '../components/home/SeminarAndTraining';
import HomeHeroImage from '@/components/HomeHeroImage';
import YouTubeSection from '../components/home/YouTubeSection';
import { PropertyProvider } from '../contexts/property';
import MondayMotivationHero from '../components/home/MondayMotivationHero';
import FeaturedAnnouncementsCarousel from '../components/blog/FeaturedAnnouncementsCarousel';
import FeaturedCenterSeminar from '../components/home/FeaturedCenterSeminar';
import GoogleDataTransparency from '../components/home/GoogleDataTransparency';
import AgriculturalTrainingProgramme from '../components/training/AgriculturalTrainingProgramme';
import CMSSection from '@/components/cms/CMSSection';

const Home = () => {
  // Wrap all property-dependent sections with the provider for shared data (for search, FeaturedProperties, etc)
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Navbar />

      {/* Hero Section - begins immediately below the fixed navbar (navbar is h-[72px] lg:h-[96px]) */}
      <div className="pt-[72px] lg:pt-[96px]">
        <HomeHeroImage />
      </div>

      {/* Property Provider wraps both search and featured! */}
      <PropertyProvider>
        <div className="container-custom -mt-8 relative z-10">
          <div className="glass-strong rounded-2xl p-4 md:p-6">
            <PropertySearch />
          </div>
        </div>

        {/* Featured Announcements Carousel */}
        <FeaturedAnnouncementsCarousel />

        {/* Featured agricultural training event */}
        <AgriculturalTrainingProgramme compact />

        {/* Featured Properties uses context data */}
        <FeaturedProperties />
        
        {/* Luxury Homes & Apartments Marketing Section */}
        <section className="section-padding relative overflow-hidden">
          <div className="container-custom text-center">
            <div className="glass-strong rounded-3xl p-8 md:p-14 max-w-4xl mx-auto">
              <h2 className="text-3xl md:text-4xl font-bold mb-6 font-display text-estate-purple">
                Luxury Homes & Apartments
              </h2>
              <p className="text-lg text-muted-foreground max-w-3xl mx-auto mb-4">
                At Bridgefort Homes Development Ltd, we don't just sell land — we also deliver premium residential properties.
                From modern apartments to fully detached luxury homes, our developments span prime locations
                across Lagos, Abuja, Asaba, and Ogun State.
              </p>
              <p className="text-muted-foreground/80 max-w-2xl mx-auto mb-8">
                Whether you're looking for a family home, a rental investment, or a turnkey property,
                we offer flexible payment plans and end-to-end support from purchase to possession.
              </p>
              <Link to="/homes-sales" className="btn-cta">
                Explore Our Homes →
              </Link>
            </div>
          </div>
        </section>
      </PropertyProvider>
      
      {/* Mission Statement */}
      <MissionStatement />
      
      {/* Investment Services */}
      <InvestmentServices />
      
      {/* Monday Motivation Animated Hero */}
      <MondayMotivationHero />

      {/* Featured Center Seminar */}
      <FeaturedCenterSeminar />

      {/* Seminar And Training (Upcoming Events) */}
      {/*<SeminarAndTraining />*/}
      
      {/* Why Choose Us */}
      <WhyChooseUs />
      
      {/* Testimonials */}
      <Testimonials />
      <CMSSection page="home" contentType="page_section" excludeMetadata={{ key: "section_key", value: "testimonial" }} title="More from Bridgefort" />
      
      {/* YouTube Section */}
      <YouTubeSection />
      
      {/* Partners */}
      <Partners />
      
      {/* CTA */}
      <CTASection />

      {/* Google OAuth Transparency — required for Google OAuth verification */}
      <GoogleDataTransparency />
      <Footer />
      <WhatsAppChat />
    </div>
  );
};

export default Home;
