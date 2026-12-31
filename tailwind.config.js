/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['class'],
  content: [
    './index.html',
    './src/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        // Warna merek lewat variabel CSS. Nilai bawaannya (index.css, :root)
        // SAMA PERSIS dengan nilai heksa lama, jadi halaman di luar sistem
        // kontraktor tidak berubah. Di dalam `.tema-kontraktor` variabelnya
        // ditimpa ke tema keluarga "One" (design-system/kontraktor/MASTER.md).
        navy:      'rgb(var(--c-navy) / <alpha-value>)',
        steel:     'rgb(var(--c-steel) / <alpha-value>)',
        gold:      'rgb(var(--c-gold) / <alpha-value>)',
        'gold-lt': 'rgb(var(--c-gold-lt) / <alpha-value>)',
        cream:     'rgb(var(--c-cream) / <alpha-value>)',
        'green-dk': '#1B5E20',
        'green-lt': '#E8F5E9',
        'red-dk':   '#B71C1C',
        'red-lt':   '#FFEBEE',
        // `amber` dipakai sebagai warna merek (oranye tua). Dulu ditulis
        // sebagai satu nilai datar sehingga menimpa palet bawaan Tailwind dan
        // membuat semua kelas amber-50…amber-900 di aplikasi tidak menghasilkan
        // warna apa pun. DEFAULT menjaga `text-amber`/`bg-amber` tetap sama,
        // sisanya mengembalikan skala bawaan.
        amber: {
          DEFAULT: '#E65100',
          50:  '#fffbeb', 100: '#fef3c7', 200: '#fde68a', 300: '#fcd34d',
          400: '#fbbf24', 500: '#f59e0b', 600: '#d97706', 700: '#b45309',
          800: '#92400e', 900: '#78350f', 950: '#451a03',
        },
        'amber-lt':'#FFF3E0',
        'blue-dk': '#0D47A1',
        'blue-lt': '#E3F2FD',
        border:    'hsl(var(--border))',
        input:     'hsl(var(--input))',
        ring:      'hsl(var(--ring))',
        background:'hsl(var(--background))',
        foreground:'hsl(var(--foreground))',
        primary: {
          DEFAULT:   'hsl(var(--primary))',
          foreground:'hsl(var(--primary-foreground))',
        },
        secondary: {
          DEFAULT:   'hsl(var(--secondary))',
          foreground:'hsl(var(--secondary-foreground))',
        },
        destructive: {
          DEFAULT:   'hsl(var(--destructive))',
          foreground:'hsl(var(--destructive-foreground))',
        },
        muted: {
          DEFAULT:   'hsl(var(--muted))',
          foreground:'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT:   'hsl(var(--accent))',
          foreground:'hsl(var(--accent-foreground))',
        },
        card: {
          DEFAULT:   'hsl(var(--card))',
          foreground:'hsl(var(--card-foreground))',
        },
        popover: {
          DEFAULT:   'hsl(var(--popover))',
          foreground:'hsl(var(--popover-foreground))',
        },
      },
      fontFamily: {
        // Sama: bawaannya Playfair/DM Sans seperti dulu; tema kontraktor
        // memakai Fira Sans + Fira Code.
        serif:  ['var(--font-serif)', 'Georgia', 'serif'],
        sans:   ['var(--font-sans)', 'system-ui', 'sans-serif'],
        mono:   ['var(--font-mono)', 'Courier New', 'monospace'],
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
      keyframes: {
        'accordion-down': {
          from: { height: '0' },
          to:   { height: 'var(--radix-accordion-content-height)' },
        },
        'accordion-up': {
          from: { height: 'var(--radix-accordion-content-height)' },
          to:   { height: '0' },
        },
        'fade-in': {
          from: { opacity: '0', transform: 'translateY(8px)' },
          to:   { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'accordion-down': 'accordion-down 0.2s ease-out',
        'accordion-up':   'accordion-up 0.2s ease-out',
        'fade-in':        'fade-in 0.3s ease-out',
      },
    },
  },
  plugins: [],
}
