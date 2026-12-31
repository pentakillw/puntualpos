import { useState } from 'react';
import { Navbar } from '../components/landing/Navbar';
import { HeroSection } from '../components/landing/HeroSection';
import { OperacionShowcase, type VerticalMode } from '../components/landing/OperacionShowcase';
import { FeatureSpotlights } from '../components/landing/FeatureSpotlights';
import { AllInOneMatrix } from '../components/landing/AllInOneMatrix';
import { PricingSection } from '../components/landing/PricingSection';
import { TestimonialsAndFaq } from '../components/landing/TestimonialsAndFaq';
import { Footer } from '../components/landing/Footer';

export default function LandingPage() {
  const [vertical, setVertical] = useState<VerticalMode>('operacion');

  return (
    <div className="min-h-screen bg-white text-zinc-900">
      <Navbar onSelectVertical={setVertical} />
      <main>
        <HeroSection />
        <OperacionShowcase vertical={vertical} onChangeVertical={setVertical} />
        <FeatureSpotlights />
        <AllInOneMatrix />
        <PricingSection />
        <TestimonialsAndFaq />
      </main>
      <Footer />
    </div>
  );
}
