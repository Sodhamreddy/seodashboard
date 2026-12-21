/**
 * The agency's sign-off, as its email signature has it: used by the report
 * email and by the PDF report's closing page, so both carry the same details.
 *
 * Pure and import-free (the Reports screen's email preview runs in the browser).
 */
export const AGENCY = {
  name: 'Kleza',
  signOff: 'Thanks & Regards,',
  team: 'DM Team',
  web: 'www.kleza.io',
  webUrl: 'https://www.kleza.io',
  address: ['5B, Unit-2, 5th Floor, Bizness Square,', 'Opp. Hitex Junction, Hitec City,', 'Madhapur, Telangana, India - 500081'],
  /** The signature's colours: its indigo text and the light blue rule between its columns. */
  ink: '#30387B',
  rule: '#84D8F4',
  /** Files under public/brand. */
  logo: '/brand/kleza-logo.png',
  logoWhite: '/brand/kleza-logo-white.png',
  badge: '/brand/badge-top-digital-marketing.png',
  badgeAlt: 'Top Digital Marketing Company',
  iconWeb: '/brand/icon-web.png',
  iconPin: '/brand/icon-pin.png',
} as const;
