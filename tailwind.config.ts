import type { Config } from 'tailwindcss';

// CSS-variable colors need <alpha-value> support so Tailwind opacity
// modifiers (e.g. bg-jb-green/20) actually compile — raw var() strings
// silently drop the /opacity variants.
const withAlpha = (cssVar: string) =>
  `color-mix(in srgb, var(${cssVar}) calc(<alpha-value> * 100%), transparent)`;

export default {
  content: ['./src/renderer/**/*.{html,tsx,ts}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // JetBrains Darcula palette
        jb: {
          bg: withAlpha('--jb-bg'),
          'bg-light': withAlpha('--jb-bg-light'),
          'bg-dark': withAlpha('--jb-bg-dark'),
          border: withAlpha('--jb-border'),
          text: withAlpha('--jb-text'),
          'text-dim': withAlpha('--jb-text-dim'),
          accent: withAlpha('--jb-accent'),
          'accent-hover': withAlpha('--jb-accent-hover'),
          green: withAlpha('--jb-green'),
          blue: withAlpha('--jb-blue'),
          red: withAlpha('--jb-red'),
          orange: withAlpha('--jb-orange'),
          yellow: withAlpha('--jb-yellow'),
          purple: withAlpha('--jb-purple'),
          teal: withAlpha('--jb-teal'),
        },
      },
      fontFamily: {
        ui: ['Inter', 'system-ui', 'sans-serif'],
        code: ['JetBrains Mono', 'Consolas', 'monospace'],
      },
      fontSize: {
        // rem-based so the global UI font-size setting (root font-size) scales it
        '2xs': ['0.6875rem', '1.4'],
      },
    },
  },
  plugins: [],
} satisfies Config;
