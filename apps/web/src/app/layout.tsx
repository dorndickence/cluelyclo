import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'CluelyClo — Anti-Cheat Benchmark & Telemetry Dashboard',
  description: 'Session replay, Gemini/Deepgram quota protection, and Windows overlay telemetry',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
