import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ToastProvider } from "@/components/ui";

export const metadata: Metadata = {
  title: "Videostudio — Studio Presentasi & Avatar Ilustrasi",
  description:
    "Ubah PDF, gambar, URL, dan dokumen menjadi presentasi video otomatis dengan avatar ilustrasi bergerak. Dibangun untuk LSI Enterprise.",
  applicationName: "Videostudio",
  icons: {
    icon: [{ url: "/favicon.svg", type: "image/svg+xml" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#070b12",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" suppressHydrationWarning>
      <body className="min-h-screen bg-ink-950 font-sans">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
