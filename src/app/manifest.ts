import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'LoopLess',
    short_name: 'LoopLess',
    description: 'LoopLess FinTech Platform',
    start_url: '/',
    display: 'standalone',
    background_color: '#0b0e0d',
    theme_color: '#0b0e0d',
    icons: [
      {
        src: '/icon.png',
        sizes: '512x512',
        type: 'image/png',
      },
      {
        src: '/apple-icon.png',
        sizes: '180x180',
        type: 'image/png',
      },
    ],
  };
}
