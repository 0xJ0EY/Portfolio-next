import '@/styles/globals.css';
import type { AppProps } from 'next/app';
import Head from 'next/head';
import { useEffect } from 'react';

function preventBrowserSaveDialog(evt: KeyboardEvent) {
  if ((evt.metaKey || evt.ctrlKey) && evt.key.toLowerCase() === 's') {
    evt.preventDefault();
  }
}

export default function App({ Component, pageProps }: AppProps) {
  useEffect(() => {
    window.addEventListener('keydown', preventBrowserSaveDialog);
    return () => window.removeEventListener('keydown', preventBrowserSaveDialog);
  }, []);

  return (
    <>
      <Head>
        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1"/>
      </Head>
      <Component {...pageProps} />
    </>
  );
}
