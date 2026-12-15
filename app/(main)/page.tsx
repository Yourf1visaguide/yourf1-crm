import React from "react";

export const metadata = { title: "Dashboard" };

function page() {
  return (
    <div className="flex gap-x-4  ">
      <div className="rounded-xl border shadow-sm border-border bg-card p-5 text-card-foreground w-96 h-32">
        <p className="text-sm text-muted-foreground">Total Leads</p>
        
        <h2 className="mt-2 text-2xl font-semibold">1,248</h2>
      </div>
      <div className="rounded-xl border shadow-sm border-border bg-card p-5 text-card-foreground w-96 h-32">
        <p className="text-sm text-muted-foreground">Total Leads</p>
        
        <h2 className="mt-2 text-2xl font-semibold">1,248</h2>
      </div>
      <div className="rounded-xl border shadow-sm border-border bg-card p-5 text-card-foreground w-96 h-32">
        <p className="text-sm text-muted-foreground">Total Leads</p>
        
        <h2 className="mt-2 text-2xl font-semibold">1,248</h2>
      </div>
    </div>
  );
}

export default page;
