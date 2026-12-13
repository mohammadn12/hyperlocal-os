import "./globals.css";
import { OSProvider } from "@/context/OSContext";
import PortalBackdrop from "@/components/PortalBackdrop";
import TopBar from "@/components/TopBar";
import VoiceOrb from "@/components/VoiceOrb";

export const metadata = {
  title: "hyperlocal-os — Voice-First Hyperlocal Commerce OS",
  description:
    "Standalone, global, open-source Voice-First Hyperlocal Commerce OS with LTR/RTL support and AI Agent Skill.",
  manifest: "/manifest.json",
  icons: {
    icon: "/icon.svg",
  },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#10b981",
};

export default function RootLayout({ children }) {
  return (
    <html lang="ar" dir="rtl" data-theme="night" suppressHydrationWarning>
      <body className="antialiased selection:bg-emerald-500 selection:text-slate-950">
        <OSProvider>
          <PortalBackdrop />
          <div className="relative flex min-h-screen flex-col">
            <TopBar />
            <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-48 pt-6">
              {children}
            </main>
            <VoiceOrb />
          </div>
        </OSProvider>
      </body>
    </html>
  );
}
