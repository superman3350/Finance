import './ui/global.css';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Oluokun Law | Trusted legal advice',
  description:
    'Thoughtful legal support for life, family and business. Clear advice and a human approach from Oluokun Law.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
