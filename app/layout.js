import './globals.css';

export const metadata = {
  title: 'Awaaz — WhatsApp Business Assistant',
  description: 'AI-powered multilingual WhatsApp business assistant (Next.js port)',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
