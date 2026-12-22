import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: ['class'],
  content: [
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      backgroundImage: {
        'gradient-radial': 'radial-gradient(var(--tw-gradient-stops))',
        'gradient-conic':
          'conic-gradient(from 180deg at 50% 50%, var(--tw-gradient-stops))',
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
      fontFamily: {
        sans: ['var(--font-body)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['var(--font-display)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'ui-monospace', 'monospace'],
      },
      colors: {
        /* Industrial Ledger & Copper Signal palette */
        ledger: {
          canvas: '#F6F5F2',   // warm alabaster app background
          paper: '#FFFFFF',    // elevated cards
          hairline: '#E3E0D8', // 1px borders
          ink: '#14191F',      // deep foundry slate (sidebar)
          row: '#1F2730',      // sidebar active row tint
          bone: '#C8CFD6',     // muted bone text on slate
          stone: '#5C646D',    // muted stone (suppressed)
          stonetint: '#F1EFEA',
        },
        copper: {
          50: '#FDF3EC',
          100: '#FAE3D2',
          200: '#F4C4A4',
          300: '#EC9E6F',
          400: '#E27A3F',
          500: '#D4682C',
          600: '#C2591B',      // burnished copper primary
          700: '#A64913',      // hover
          800: '#873C13',
          900: '#6F3313',
          950: '#3F1A09',
        },
        rust: {
          light: '#FEF3F2',
          DEFAULT: '#B42318',
          dark: '#912018',
        },
        ochre: {
          light: '#FEF6EC',
          DEFAULT: '#9A5B13',
          dark: '#7E4A0F',
        },
        slateblue: {
          light: '#EFF4FF',
          DEFAULT: '#1D4ED8',
          dark: '#1E3FA8',
        },
        forest: {
          light: '#ECFDF3',
          DEFAULT: '#067647',
          dark: '#05603A',
        },
        cobalt: {
          50: '#eef4ff',
          100: '#dce7fe',
          200: '#c0d3fd',
          300: '#94b7fb',
          400: '#6191f7',
          500: '#3c6cf2',
          600: '#1e4de6',
          700: '#1a3bd4',
          800: '#1c33ab',
          900: '#1c3087',
          950: '#162054',
        },
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))',
        },
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
        },
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        chart: {
          '1': 'hsl(var(--chart-1))',
          '2': 'hsl(var(--chart-2))',
          '3': 'hsl(var(--chart-3))',
          '4': 'hsl(var(--chart-4))',
          '5': 'hsl(var(--chart-5))',
        },
      },
      keyframes: {
        'accordion-down': {
          from: {
            height: '0',
          },
          to: {
            height: 'var(--radix-accordion-content-height)',
          },
        },
        'accordion-up': {
          from: {
            height: '0',
          },
          to: {
            height: 'var(--radix-accordion-content-height)',
          },
        },
      },
      animation: {
        'accordion-down': 'accordion-down 0.2s ease-out',
        'accordion-up': 'accordion-up 0.2s ease-out',
      },
    },
  },
  plugins: [require('tailwindcss-animate')],
};
export default config;
