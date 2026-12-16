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
      keyframes: {
        flicker: {
          '0%, 100%': { transform: 'scale(1, 1) rotate(-1deg)', opacity: '0.95' },
          '25%': { transform: 'scale(0.94, 1.08) rotate(1.5deg)', opacity: '1' },
          '50%': { transform: 'scale(1.05, 0.95) rotate(-1.5deg)', opacity: '0.9' },
          '75%': { transform: 'scale(0.97, 1.05) rotate(1deg)', opacity: '1' },
        },
        firelight: {
          '0%, 100%': { opacity: '0.55', transform: 'scale(1)' },
          '50%': { opacity: '0.85', transform: 'scale(1.08)' },
        },
        twinkle: {
          '0%, 100%': { opacity: '0.25' },
          '50%': { opacity: '1' },
        },
        bobbing: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-3px)' },
        },
        ember: {
          '0%': { transform: 'translateY(0) scale(1)', opacity: '0' },
          '20%': { opacity: '1' },
          '100%': { transform: 'translateY(-34px) scale(0.3)', opacity: '0' },
        },
      },
      animation: {
        flicker: 'flicker 0.9s ease-in-out infinite',
        firelight: 'firelight 2.4s ease-in-out infinite',
        twinkle: 'twinkle 3s ease-in-out infinite',
        bobbing: 'bobbing 2.8s ease-in-out infinite',
        ember: 'ember 2.2s ease-out infinite',
      },
    },
  },
  plugins: [],
} satisfies Config;
