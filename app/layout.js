import './globals.css';

export const metadata = {
  title: 'AI Recognition Study',
  description: 'Experimental study on AI-based social engineering',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased bg-white text-slate-900" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
