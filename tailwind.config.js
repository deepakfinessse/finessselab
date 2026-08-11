/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Matte near-black ground. Barely-blue so it reads as ink, not soot.
        ink: {
          1000: '#050506',
          950: '#08080A',
          900: '#0C0C0F',
          850: '#111114',
          800: '#16161A',
          750: '#1C1C21',
          700: '#232328',
        },
        // The only near-white. Primary actions are white pills, CRED-style.
        bone: {
          DEFAULT: '#FFFFFF',
          dim: '#D6D6DB',
        },
        // Restrained brand signature — a matte sage-mint, not the site's neon.
        signature: {
          DEFAULT: '#7FBFA8',
          dim: '#5E9683',
        },
        /**
         * Indicators only. Powdered VIBGYOR — every value desaturated to ~30% and
         * dimmed to ~60–75% lightness so nothing shouts. Used for state, never decoration.
         */
        hue: {
          violet: '#9B8FB5',
          indigo: '#7F8BB8',
          blue: '#7BA3C0',
          green: '#85AF95',
          yellow: '#C9B77E',
          orange: '#C79A78',
          red: '#BE8585',
          slate: '#6E6E76',
        },
      },
      fontFamily: {
        sans: ['Geist', 'Inter Tight', 'ui-sans-serif', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['Geist Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      borderRadius: {
        lg: '12px',
        xl: '16px',
        '2xl': '22px',
        '3xl': '28px',
        '4xl': '34px',
      },
      letterSpacing: {
        display: '-0.045em',
        numeric: '-0.03em',
      },
      keyframes: {
        sweep: { '100%': { transform: 'translateX(220%)' } },
        rise: {
          from: { opacity: '0', transform: 'translateY(10px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        sweep: 'sweep 3.4s cubic-bezier(0.4,0,0.2,1) infinite',
        rise: 'rise 0.5s cubic-bezier(0.32,0.72,0,1) both',
      },
      transitionTimingFunction: {
        smooth: 'cubic-bezier(0.32, 0.72, 0, 1)',
        spring: 'cubic-bezier(0.34, 1.4, 0.64, 1)',
      },
    },
  },
  plugins: [],
}
