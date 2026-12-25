const wide = require('../../assets/images/welcome_wide.webp');
const tall = require('../../assets/images/welcome_tall.webp');

// Welcome screen photo in the browser: a 2880px landscape shot for desktop windows, and a
// portrait crop of the same photo for phone browsers, so neither is ever stretched.
export const welcomeHero = (landscape: boolean): number => (landscape ? wide : tall);
