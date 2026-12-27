import React from 'react';
import { Link } from 'react-router-dom';

const BRIDGEFORT_LOGO = '/images/bridgefort-logo-2027.webp';

/**
 * The current approved Bridgefort wordmark is shared across light and dark
 * themes. Keep a single source until the dedicated dark-mode artwork is supplied.
 */
const LogoSlideIn = () => (
  <Link
    to="/"
    className="flex items-center shrink-0 bf-logo-slide"
    aria-label="Bridgefort Homes Development Ltd home"
  >
    <img
      src={BRIDGEFORT_LOGO}
      alt="Bridgefort Homes Development Ltd — Bringing your dreams home"
      width={320}
      height={151}
      className="h-10 sm:h-12 lg:h-14 w-auto max-w-[min(42vw,240px)] object-contain"
      decoding="async"
    />
  </Link>
);

export default LogoSlideIn;
