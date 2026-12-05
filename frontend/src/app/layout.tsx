import type { Metadata, Viewport } from "next";
import { Geist_Mono, Inter, Space_Grotesk } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { ThemeProvider } from "@/components/theme-provider";

// Body / UI typeface — clean neo-grotesque with excellent small-size
// readability (Stripe-style hierarchy).
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  style: ["normal"],
  display: "swap",
});

// Display typeface — headlines, brand lockups and hero numerals.
const spaceGrotesk = Space_Grotesk({
  variable: "--font-space-grotesk",
  subsets: ["latin"],
  style: ["normal"],
  display: "swap",
});

// Data & code typeface.
const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "AttendX — AI Attendance Platform for Institutions",
  description:
    "AttendX: AI-powered smart attendance platform for institutions. Real-time face recognition, liveness verification, automated attendance, live analytics & reports — built as multi-tenant SaaS.",
  keywords: [
    "AttendX",
    "smart attendance",
    "AI attendance",
    "face recognition attendance",
    "attendance management system",
    "biometric attendance",
    "multi-tenant SaaS",
  ],
  authors: [{ name: "AttendX" }],
  icons: {
    icon: "/attendx-favicon.png",
    apple: "/attendx-icon.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#101114",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} ${spaceGrotesk.variable} ${geistMono.variable}`}
    >
      <body className="font-sans antialiased bg-background text-foreground">
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          {children}
          <Toaster richColors position="top-right" closeButton />
        </ThemeProvider>
      </body>
    </html>
  );
}
