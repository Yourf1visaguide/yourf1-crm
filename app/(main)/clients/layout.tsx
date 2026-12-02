import React from "react";

// Clients list (every lead) is Admin + Reception: gated in clients/page.tsx.
// Client profiles (/clients/[id]) are also opened by telecallers, counsellors and Filing for their
// own leads: gated in clients/[id]/page.tsx and decided per lead by the profile API.
function ClientsLayout({ children }: { children: React.ReactNode }) {
  return <div>{children}</div>;
}

export default ClientsLayout;
