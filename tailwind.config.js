/**
 * Mirrors the YSC web app's Tailwind theme (ysc-redesign-ex/assets/tailwind.config.js)
 * and STYLE_GUIDE.md: zinc neutrals, the custom YSC blue scale as the primary
 * accent, and the four-tier radius system (rounded / rounded-md / rounded-xl /
 * rounded-2xl).
 *
 * @type {import('tailwindcss').Config}
 */
module.exports = {
  content: ['./App.{js,ts,tsx}', './components/**/*.{js,ts,tsx}'],

  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        brand: '#144993',
        primary: '#144993',
        blue: {
          50: '#eef8ff',
          100: '#d8efff',
          200: '#b9e3ff',
          300: '#89d3ff',
          400: '#52bbff',
          500: '#2a9dff',
          600: '#1381fd',
          700: '#0c69e9',
          800: '#1154bc',
          900: '#144993',
          950: '#112d5a',
        },
      },
    },
  },
  plugins: [],
};
