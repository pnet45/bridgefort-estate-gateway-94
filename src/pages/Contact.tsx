import Navbar from '../components/Navbar';
import WhatsAppChat from '../components/WhatsAppChat';
import Footer from '../components/Footer';
import ContactForm from '../components/ContactForm';
import { MapPin, Phone, Mail, Clock, Facebook, Instagram, Linkedin, Youtube } from 'lucide-react';
import { XIcon, TikTokIcon } from '@/components/icons/BrandIcons';
const Contact = () => {
  return <div className="flex flex-col min-h-screen">
      <Navbar />

      {/* Hero Section */}
      <section className="relative pt-[88px] lg:pt-[104px] animate-fade-in">
        <div className="h-[40vh] min-h-[320px] bg-cover bg-center transition-transform duration-500" style={{
        backgroundImage: 'url(https://images.unsplash.com/photo-1423666639041-f56000c27a9a?ixlib=rb-4.0.3&auto=format&fit=crop&w=1500&q=80)'
      }}>
          <div className="absolute inset-0 bg-black bg-opacity-60 flex items-center">
            <div className="container-custom text-white">
              <h1 className="text-3xl md:text-5xl font-bold mb-4 text-white animate-scale-in">Contact Us</h1>
              <p className="max-w-2xl text-base leading-7 text-white/95 animate-fade-in sm:text-lg md:text-xl">Get in touch with our team of experts for personalized assistance with your real estate needs.</p>
            </div>
          </div>
        </div>
      </section>

      {/* Contact Section */}
      <section className="section-padding animate-fade-in">
        <div className="container-custom">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* Contact Information */}
            <div className="lg:col-span-1">
              <div className="bg-card p-6 rounded-lg shadow-md h-full hover:shadow-lg transition-all duration-300">
                <h2 className="text-2xl font-bold mb-6 animate-fade-in text-left">Get In Touch</h2>
                <div className="space-y-6 text-left">
                  <div className="flex items-start animate-fade-in">
                    <div className="bg-estate-blue bg-opacity-10 p-3 rounded-full mr-4 transition-transform duration-300">
                      <MapPin size={24} className="text-estate-blue" />
                    </div>
                    <div>
                      <h3 className="text-lg font-semibold mb-1">Our Locations</h3>
                      <p className="text-muted-foreground mb-2">Head Office | Plot 117 Wosilat Okoya Seriki Street, Eleganza Gardens Estate, VGC bus stop, Lekki-Ajah, Lagos</p>
                      <p className="text-muted-foreground mb-2">Lagos | Suite 8 Gacoum Plaza Opposite K Close, 23 Road, Festac, Lagos</p>
                      <p className="text-muted-foreground mb-2">Asaba Office | 14 Brecon Avenue, Summit Bus Stop, Asaba</p>
                      <p className="text-muted-foreground">Port Harcourt Office | Peter Odili Road, Port Harcourt City</p>
                    </div>
                  </div>

                  <div className="flex items-start animate-fade-in">
                    <div className="bg-estate-blue bg-opacity-10 p-3 rounded-full mr-4 transition-transform duration-300">
                      <Phone size={24} className="text-estate-blue" />
                    </div>
                    <div>
                      <h3 className="text-lg font-semibold mb-1">Phone</h3>
                      <p className="text-muted-foreground">
                        <a href="tel:+2348030624059" className="hover:text-estate-blue transition duration-200">+234 803 062 4059</a>
                      </p>
                      <p className="text-muted-foreground">
                        <a href="tel:+2348070710688" className="hover:text-estate-blue transition duration-200">+234 807 071 0688</a>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start animate-fade-in">
                    <div className="bg-estate-blue bg-opacity-10 p-3 rounded-full mr-4 transition-transform duration-300">
                      <Mail size={24} className="text-estate-blue" />
                    </div>
                    <div>
                      <h3 className="text-lg font-semibold mb-1">Email</h3>
                      <p className="text-muted-foreground">
                        <a href="mailto:info@bridgeforthomes.com" className="hover:text-estate-blue transition duration-200">info@bridgeforthomes.com</a>
                      </p>
                      <p className="text-muted-foreground">
                        <a href="mailto:sales@bridgeforthomes.com" className="hover:text-estate-blue transition duration-200">sales@bridgeforthomes.com</a>
                      </p>
                      <p className="text-muted-foreground">
                        <a href="mailto:admin@bridgeforthomes.com" className="hover:text-estate-blue transition duration-200">admin@bridgeforthomes.com</a>
                      </p>
                      <p className="text-muted-foreground">
                        <a href="mailto:account@bridgeforthomes.com" className="hover:text-estate-blue transition duration-200">account@bridgeforthomes.com</a>
                      </p>
                      <p className="text-muted-foreground">
                        <a href="mailto:training@bridgeforthomes.com" className="hover:text-estate-blue transition duration-200">training@bridgeforthomes.com</a>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start animate-fade-in">
                    <div className="bg-estate-blue bg-opacity-10 p-3 rounded-full mr-4 transition-transform duration-300">
                      <Clock size={24} className="text-estate-blue" />
                    </div>
                    <div>
                      <h3 className="text-lg font-semibold mb-1">Business Hours</h3>
                      <p className="text-muted-foreground">Monday to Friday: 8AM - 5PM</p>
                      <p className="text-muted-foreground">Saturday: 9AM - 3PM</p>
                      <p className="text-muted-foreground">Sunday: Closed</p>
                    </div>
                  </div>
                </div>

                <div className="mt-8 animate-fade-in text-left">
                  <h3 className="text-lg font-semibold mb-3">Connect With Us</h3>
                  <div className="flex flex-wrap gap-3">
                    <a
                      href="https://facebook.com/bridgeforthomes"
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Bridgefort Homes on Facebook"
                      className="bg-blue-800 text-white p-2 rounded-full hover:bg-estate-darkBlue transition duration-300"
                    >
                      <Facebook size={20} />
                    </a>
                    <a
                      href="https://instagram.com/bridgeforthomes"
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Bridgefort Homes on Instagram"
                      className="bg-gradient-to-br from-purple-600 to-pink-500 text-white p-2 rounded-full hover:opacity-90 transition duration-300"
                    >
                      <Instagram size={20} />
                    </a>
                    <a
                      href="https://x.com/bridgeforthomes"
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Bridgefort Homes on X"
                      className="bg-black text-white p-2 rounded-full hover:bg-estate-darkBlue transition duration-300"
                    >
                      <XIcon size={20} />
                    </a>
                    <a
                      href="https://linkedin.com/company/bridgeforthomes"
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Bridgefort Homes on LinkedIn"
                      className="bg-blue-800 text-white p-2 rounded-full hover:bg-estate-darkBlue transition duration-300"
                    >
                      <Linkedin size={20} />
                    </a>
                    <a
                      href="https://tiktok.com/@bridgeforthomes"
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Bridgefort Homes on TikTok"
                      className="bg-black text-white p-2 rounded-full hover:bg-estate-darkBlue transition duration-300"
                    >
                      <TikTokIcon size={20} />
                    </a>
                    <a
                      href="https://youtube.com/@bridgeforthomes"
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Bridgefort Homes on YouTube"
                      className="bg-red-600 text-white p-2 rounded-full hover:bg-estate-darkBlue transition duration-300"
                    >
                      <Youtube size={20} />
                    </a>
                  </div>
                </div>
              </div>
            </div>

            {/* Contact Form */}
            <div className="lg:col-span-2">
              <div className="bg-card p-6 rounded-lg shadow-md hover:shadow-lg transition-all duration-300 animate-fade-in">
                <h2 className="text-2xl font-bold mb-6">Send Us a Message</h2>
                <ContactForm />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Career CTA Section */}
      <section className="py-8 animate-fade-in bg-estate-blue text-white">
        <div className="container-custom">
          <div className="text-center">
            <h2 className="text-3xl font-bold mb-4">Join Our Growing Team</h2>
            <p className="text-xl mb-6 max-w-3xl mx-auto">
              Are you passionate about real estate and looking for an opportunity to build a rewarding career? 
              Bridgefort Homes Development Ltd is always looking for talented individuals to join our dynamic team of professionals.
            </p>
            <p className="text-lg mb-8 max-w-2xl mx-auto">
              Whether you're an experienced real estate professional or just starting your career, we offer comprehensive training, 
              competitive packages, and opportunities for growth in a supportive environment.
            </p>
            <a 
              href="/career" 
              className="inline-block bg-estate-red hover:bg-red-600 text-white px-8 py-4 rounded-lg font-semibold text-lg transition-all duration-300"
            >
              Explore Career Opportunities
            </a>
          </div>
        </div>
      </section>

      {/* Map Section */}
      <section className="py-8 animate-fade-in">
        <div className="container-custom">
          <div className="bg-card p-6 rounded-lg shadow-md hover:shadow-lg transition-all duration-300">
            <h2 className="text-2xl font-bold mb-6">Locate us</h2>
            <div className="rounded-lg overflow-hidden h-[400px]">
              <iframe src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3964.494921657449!2d3.5562652739743537!3d6.458803023913895!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x103bf76b19d8d963%3A0x66a842f364d577c8!2sPWAN%20BRIDGEFORT!5e0!3m2!1sen!2sng!4v1745856567136!5m2!1sen!2sng" width="100%" height="100%" style={{
              border: 0
            }} allowFullScreen={true} loading="lazy" referrerPolicy="no-referrer-when-downgrade" title="Bridgefort Homes Development Ltd location"></iframe>
            </div>
          </div>
        </div>
      </section>

      <Footer />
      <WhatsAppChat />

    </div>;
};
export default Contact;