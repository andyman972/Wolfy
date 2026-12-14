import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#080a0f',
        panel: '#11151d',
        ember: '#f97316',
        mist: '#9ca3af',
      },
      boxShadow: {
        glow: '0 0 40px rgb(249 115 22 / 0.18)',
      },
    },
  },
  plugins: [],
} satisfies Config;
