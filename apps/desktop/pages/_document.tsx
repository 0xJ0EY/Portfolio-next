import { Html, Head, Main, NextScript } from 'next/document';
import Script from 'next/script';

export default function Document() {
  return (
    <Html lang="en">
      <Head />
      <body>
        <Main />
        <NextScript />
        <Script strategy="beforeInteractive" src="/emulators/emulators.js"/>
        <Script strategy="beforeInteractive" src="/emulators-ui/emulators-ui.js"/>
      </body>
    </Html>
  );
}
