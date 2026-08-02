/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // Brand: deep charcoal + barbershop gold
        gold: {
          50: '#FBF7EA',
          100: '#F5EBC8',
          200: '#EBD794',
          300: '#DEC05C',
          400: '#D2AC35',
          500: '#C9A227',
          600: '#A8831D',
          700: '#85661A',
          800: '#6B531C',
          900: '#5A461C',
        },
        ink: {
          50: '#F6F7F9',
          100: '#ECEEF2',
          200: '#D5D9E2',
          300: '#B0B7C7',
          400: '#8590A6',
          500: '#66728B',
          600: '#515B72',
          700: '#424A5C',
          800: '#39404E',
          900: '#1A1D25',
          950: '#111318',
        },
      },
      fontFamily: {
        sans: ['Inter', 'Cairo', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        arabic: ['Cairo', 'Tajawal', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 3px rgba(16,24,40,0.06), 0 1px 2px rgba(16,24,40,0.04)',
        'card-dark': '0 1px 3px rgba(0,0,0,0.4), 0 1px 2px rgba(0,0,0,0.3)',
        lift: '0 10px 30px -12px rgba(16,24,40,0.18)',
      },
      keyframes: {
        'fade-in': { from: { opacity: 0, transform: 'translateY(4px)' }, to: { opacity: 1, transform: 'none' } },
        'slide-in': { from: { opacity: 0, transform: 'translateY(-8px)' }, to: { opacity: 1, transform: 'none' } },
      },
      animation: {
        'fade-in': 'fade-in .25s ease-out',
        'slide-in': 'slide-in .2s ease-out',
      },
    },
  },
  plugins: [],
};
