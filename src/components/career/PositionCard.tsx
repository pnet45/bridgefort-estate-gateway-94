
import React, { useId } from "react";
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Briefcase, MapPin, Clock, ChevronDown, ChevronUp, Banknote } from 'lucide-react';
import { Position } from './positionsData';

interface PositionCardProps {
  position: Position;
  expanded: boolean;
  onToggle: () => void;
  onApply: (title: string) => void;
}

const PositionCard: React.FC<PositionCardProps> = ({ position, expanded, onToggle, onApply }) => {
  const detailsId = useId();

  return (
  <Card className={`overflow-hidden transition-all duration-300 ${expanded ? 'shadow-lg' : 'shadow-md'}`}>
    <button
      type="button"
      aria-expanded={expanded}
      aria-controls={detailsId}
      className="flex w-full items-center justify-between p-6 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-estate-blue"
      onClick={onToggle}
    >
      <div className="flex-grow">
        <h3 className="text-xl font-semibold">{position.title}</h3>
        <div className="flex flex-wrap gap-4 mt-2 text-sm text-muted-foreground">
          <div className="flex items-center">
            <MapPin size={16} className="mr-1" />
            {position.location}
          </div>
          <div className="flex items-center">
            <Clock size={16} className="mr-1" />
            {position.type}
          </div>
          <div className="flex items-center">
            <Banknote size={16} className="mr-1" />
            {position.salary}
          </div>
        </div>
      </div>
      <div className="text-estate-blue">
        {expanded ? <ChevronUp size={24} /> : <ChevronDown size={24} />}
      </div>
    </button>
    {expanded && (
      <CardContent id={detailsId} className="pb-6">
        <div className="border-t border-border pt-4">
          <p className="mb-4 text-foreground">{position.description}</p>
          <div className="mb-4">
            <h4 className="font-semibold text-lg mb-2">Responsibilities:</h4>
            <ul className="list-disc pl-5 space-y-1 text-gray-700">
              {position.responsibilities.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          </div>
          <div className="mb-4">
            <h4 className="font-semibold text-lg mb-2">Requirements:</h4>
            <ul className="list-disc pl-5 space-y-1 text-gray-700">
              {position.requirements.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          </div>
          <div className="mt-6">
            <Button 
              type="button"
              onClick={(e) => { 
                e.stopPropagation(); // Prevent card collapse on button click 
                onApply(position.title);
              }}
              className="bg-estate-blue hover:bg-estate-darkBlue flex items-left"
            >
              <Briefcase size={16} className="mr-2" />
              Apply for this position
            </Button>
          </div>
        </div>
      </CardContent>
    )}
  </Card>
  );
};

export default PositionCard;
