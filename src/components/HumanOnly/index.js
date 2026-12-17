import React from 'react';

/* Content for people only: shown on the page, left out of the generated .txt (a plain-text file for agents). */
export default function HumanOnly({ children }) {
  return <>{children}</>;
}
