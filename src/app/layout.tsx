import type { Metadata, Viewport } from "next";
import { Poppins } from "next/font/google";
import { cookies } from "next/headers";
import { Providers } from "@/components/providers";
import { A11Y_COOKIE, THEME_COOKIE, parseA11y, parseTheme } from "@/config/appearance";
import "./globals.css";

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-poppins",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Klasio", template: "%s · Klasio" },
  description: "A learning management system for classrooms, schools and universities.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/images/klasio-mark-32.png", sizes: "32x32", type: "image/png" },
      { url: "/images/klasio-mark-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: "/images/klasio-mark-192.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [{ color: "#ffffff" }],
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const jar = await cookies();
  const theme = parseTheme(jar.get(THEME_COOKIE)?.value);
  const a11y = parseA11y(jar.get(A11Y_COOKIE)?.value);
  return (
    <html
      lang="en"
      className={poppins.variable}
      data-theme={theme}
      data-contrast={a11y.highContrast ? "high" : undefined}
      data-motion={a11y.reducedMotion ? "reduce" : undefined}
      style={{ ["--font-scale" as string]: String(a11y.fontScale / 100) }}
      suppressHydrationWarning
    >
      <body className="font-sans">
        <Providers reducedMotion={a11y.reducedMotion}>{children}</Providers>
      </body>
    </html>
  );
}
