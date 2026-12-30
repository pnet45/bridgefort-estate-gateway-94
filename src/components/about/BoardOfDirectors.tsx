import React from 'react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
const boardOfDirectors = [{
 name: 'Dr. Dalvin Silva, PhD',
  role: 'Managing Director, Bridgefort Homes Development Ltd',
  imageUrl: '/lovable-uploads/Dalvin-Silva-MD.png'
}, {
  name: 'Precious Silva',
  role: 'Executive Director, Bridgefort Homes Development Ltd',
  imageUrl: '/lovable-uploads/Precious.png'
}];
const BoardOfDirectors = () => {
  return <section className="section-padding bg-muted/40">
      <div className="container-custom">
        <div className="text-center mb-10 bg-card rounded-3xl">
          <h2 className="text-3xl font-bold mb-4 text-estate-blue dark:text-blue-300">MEET OUR BOARD OF DIRECTORS</h2>
          <p className="max-w-3xl mx-auto text-muted-foreground">
            Our distinguished board brings decades of industry expertise and strategic vision.
          </p>
        </div>
        
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {boardOfDirectors.map((director, index) => <div key={index} className="bg-card p-6 rounded-lg shadow-md text-center hover:shadow-xl transition-all duration-300 transform hover:-translate-y-1">
              <Avatar className="mx-auto mb-4 h-40 w-40">
                <AvatarImage src={director.imageUrl} alt={director.name} className="object-cover" />
                <AvatarFallback>{director.name.split(' ').map(n => n[0]).join('')}</AvatarFallback>
              </Avatar>
              <h3 className="text-xl font-bold mb-2">{director.name}</h3>
              <p className="text-estate-blue dark:text-blue-300">{director.role}</p>
            </div>)}
        </div>
      </div>
    </section>;
};
export default BoardOfDirectors;