import './globals.css';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Nexora — Local Intelligence Workspace',
  description: 'Local AI, project planning and approved diagnostic workflows.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark bg-slate-950">
      <body className="font-sans antialiased bg-slate-950 text-slate-50 min-h-screen">
        {children}
      </body>
    </html>
  );
}
