
import React from 'react';
import { PropertyProvider } from '../contexts/property';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import WhatsAppChat from '../components/WhatsAppChat';
import CareerHero from '../components/career/CareerHero';
import OpenPositions from '../components/career/OpenPositions';
import WhyJoinUs from '../components/career/WhyJoinUs';
import TeamCulture from '../components/career/TeamCulture';
import RealtorsSection from '../components/career/RealtorsSection';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';

const Career = () => {
  const navigate = useNavigate();

  // Handler for OpenPositions child component
  const handleApplyClick = (position?: string) => {
    // Route to the application page with position as state
    navigate('/career/apply', { state: { position: position || '' } });
  };

  return (
    <PropertyProvider>
      <div className="flex flex-col min-h-screen">
        <Navbar />
        <CareerHero />
        <section className="border-y border-border bg-card px-4 py-6 sm:px-6">
          <div className="mx-auto flex max-w-7xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div><h2 className="text-lg font-semibold text-foreground">Bridgefort Group Applicant Information Form</h2><p className="mt-1 text-sm text-muted-foreground">Applying for a staff position? Complete the full Group Applicant Information Form for HR review.</p></div>
            <Link to="/staff-application"><Button>Open Staff Application Form</Button></Link>
          </div>
        </section>
        <WhyJoinUs />
        <TeamCulture />
        <RealtorsSection />
        {/* Pass apply handler to OpenPositions */}
        <OpenPositions onApply={handleApplyClick} />
        <Footer />
        <WhatsAppChat />
      </div>
    </PropertyProvider>
  );
};

export default Career;
