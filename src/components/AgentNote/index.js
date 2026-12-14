import React from 'react';

/* Text for AI agents only: it is in the page HTML (and in the generated .txt) but hidden from people. */
export default function AgentNote({ children }) {
  return (
    <div hidden data-agent-note="">
      {children}
    </div>
  );
}
