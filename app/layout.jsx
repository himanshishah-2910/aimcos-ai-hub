import './globals.css';

export const metadata = {
  title: 'AIMCOS AI Hub',
  description: 'Live AI systems by AIMCOS — AI Implementation & Consultancy Services',
};

export const viewport = { width: 'device-width', initialScale: 1, themeColor: '#6d28d9' };

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Noto+Sans+Gujarati:wght@400;600;700&family=Noto+Sans+Devanagari:wght@400;600;700&display=swap"
          rel="stylesheet"
        />
        <link
          rel="icon"
          href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='%237c3aed'/><stop offset='1' stop-color='%23ec4899'/></linearGradient></defs><rect width='64' height='64' rx='16' fill='url(%23g)'/><text x='32' y='42' font-size='26' font-family='Arial' font-weight='bold' fill='white' text-anchor='middle'>AI</text></svg>"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
