import React from 'react';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import WhatsAppChat from '../components/WhatsAppChat';
import TrainingHero from '../components/training/TrainingHero';
import TrainingCategories from '../components/training/TrainingCategories';
import TrainingContent from '../components/training/TrainingContent';
import UpcomingEvents from '../components/training/UpcomingEvents';
import TrainingCTA from '../components/training/TrainingCTA';
import FeaturedTraining from '../components/training/FeaturedTraining';
import CenterTrainingSection from '../components/training/CenterTrainingSection';
import FeaturedEventsCarousel from '../components/training/FeaturedEventsCarousel';
import WealthSummit from '../components/training/WealthSummit';
import UpcomingTrainingEvents from '../components/training/UpcomingTrainingEvents';
import TrainingCalendar from '../components/training/TrainingCalendar';
import PastEventsSection from '../components/training/PastEventsSection';
import AgriculturalTrainingProgramme from '../components/training/AgriculturalTrainingProgramme';
import CMSSection from '../components/cms/CMSSection';

const Training = () => {
  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-background text-foreground">
      <Navbar />

      {/* Hero Section */}
      <TrainingHero />

      {/* Calendar View */}
      <TrainingCalendar />

      {/* Featured upcoming agricultural event — intentionally above Wealth Summit */}
      <AgriculturalTrainingProgramme />

      {/* Wealth Summit Series 2026 */}
      <WealthSummit />

      {/* Featured Training Events Carousel */}
      <FeaturedEventsCarousel />

      {/* Featured Training */}
      <FeaturedTraining />

      {/* Center Training Section */}
      <CenterTrainingSection />

      {/* Upcoming Training Events */}
      <UpcomingTrainingEvents />

      {/* Past Events Section */}
      <PastEventsSection />

      {/* Training Categories */}
      <TrainingCategories />

      {/* Training Content */}
      <TrainingContent />

      {/* Upcoming Events */}
      <UpcomingEvents />

      <CMSSection page="training" title="More from Training" />

      {/* CTA Section */}
      <TrainingCTA />

      <Footer />
      <WhatsAppChat />
    </div>
  );
};

export default Training;
