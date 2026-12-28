import '@/styles/globals.css';
import { appWithTranslation } from 'next-i18next/pages';
import type { AppProps } from 'next/app';
import { useEffect } from 'react';

function preventBrowserSaveDialog(evt: KeyboardEvent) {
  if ((evt.metaKey || evt.ctrlKey) && evt.key.toLowerCase() === 's') {
    evt.preventDefault();
  }
}

const App = ({ Component, pageProps }: AppProps) => {
  useEffect(() => {
    window.addEventListener('keydown', preventBrowserSaveDialog);
    return () => window.removeEventListener('keydown', preventBrowserSaveDialog);
  }, []);

  return <Component {...pageProps} />;
};

export default appWithTranslation(App);
