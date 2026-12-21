import { headers } from 'next/headers';
import './globals.css';

export const metadata = {
  title: 'Awaaz — WhatsApp Business Assistant',
  description: 'AI-powered multilingual WhatsApp business assistant (Next.js port)',
};

export default async function RootLayout({ children }) {
  // Reading the request headers renders every page per request, so each
  // response gets the CSP nonce set in middleware.js.
  await headers();
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
