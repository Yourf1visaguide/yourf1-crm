import type { Metadata } from "next";
import { Manrope } from "next/font/google";

import "./globals.css";
import { cn } from "@/lib/utils";
import QueryProviders from "@/providers/query-providers";
import { Toaster } from "@/components/ui/toast"

const manrope = Manrope({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-manrope",
});


export const metadata: Metadata = {
  title: {
    default: "Your F1 Visa Guide CRM",
    template: "%s | Your F1 Visa Guide CRM",
  },
  description: "CRM for Your F1 Visa Guide",
};

export default function RootLayout({
  children,
}: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn(
        "h-full",
        "antialiased",
        manrope.variable,
      )}
    >
      <body className="font-sans ">
        <QueryProviders>
          {children}
        </QueryProviders>
        <Toaster />
      </body>
    </html>
  );
}
