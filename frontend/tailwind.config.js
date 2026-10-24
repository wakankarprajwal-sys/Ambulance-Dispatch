/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['IBM Plex Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      animation: {
        'pulse-ring': 'pulse-ring 1.8s cubic-bezier(0.215, 0.61, 0.355, 1) infinite',
      },
      keyframes: {
        'pulse-ring': {
          '0%': { transform: 'scale(0.95)', boxShadow: '0 0 0 0 rgba(225, 29, 72, 0.7)' },
          '70%': { transform: 'scale(1)', boxShadow: '0 0 0 20px rgba(225, 29, 72, 0)' },
          '100%': { transform: 'scale(0.95)', boxShadow: '0 0 0 0 rgba(225, 29, 72, 0)' },
        },
      },
      colors: {
        resq: {
          950: '#05070c',
          900: '#0b0f18',
          850: '#111722',
          800: '#171e2c',
          750: '#1d2636',
          700: '#273044',
          650: '#334056',
          600: '#3e4d66',
          500: '#6a7890',
          400: '#93a0b5',
          300: '#bcc6d6',
          200: '#dce3ee',
          100: '#eef2f8',
        },
        ops: {
          red: '#d24a4a',
          'red-muted': '#2a1214',
          'red-border': '#6a2428',
          amber: '#c9923a',
          'amber-muted': '#261c10',
          'amber-border': '#6a4e1c',
          teal: '#3ea572',
          'teal-bright': '#54c489',
          'teal-muted': '#0e2218',
          'teal-border': '#1d5a3a',
          blue: '#5b8fd4',
          'blue-muted': '#121a2c',
          'blue-border': '#2a4570',
          cyan: '#6aa8b8',
          'cyan-muted': '#102026',
          'cyan-border': '#2a5c68',
        },
        brand: {
          50: '#fef2f2',
          100: '#fee2e2',
          500: '#d24a4a',
          600: '#b83c3c',
          700: '#9a3232',
        }
      }
    },
  },
  plugins: [],
}
