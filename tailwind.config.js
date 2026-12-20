/** Physiolize theme. Colour comes from CSS variables so one data-theme on <html>
 *  re-skins every screen; the five palettes live in src/index.css. */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: { sans: ['"Cairo"', 'Tahoma', 'Arial', 'sans-serif'] },
      colors: {
        brand: { 50: 'rgb(var(--brand-50) / <alpha-value>)', 100: 'rgb(var(--brand-100) / <alpha-value>)', 200: 'rgb(var(--brand-200) / <alpha-value>)', 300: 'rgb(var(--brand-300) / <alpha-value>)', 400: 'rgb(var(--brand-400) / <alpha-value>)', 500: 'rgb(var(--brand-500) / <alpha-value>)', 600: 'rgb(var(--brand-600) / <alpha-value>)', 700: 'rgb(var(--brand-700) / <alpha-value>)', 800: 'rgb(var(--brand-800) / <alpha-value>)', 900: 'rgb(var(--brand-900) / <alpha-value>)' },
        teal: { DEFAULT: 'rgb(var(--teal) / <alpha-value>)', strong: 'rgb(var(--teal-strong) / <alpha-value>)', soft: 'rgb(var(--teal-soft) / <alpha-value>)' },
        accent: { 50: 'rgb(var(--accent-50) / <alpha-value>)', 100: 'rgb(var(--accent-100) / <alpha-value>)', 200: 'rgb(var(--accent-200) / <alpha-value>)', 300: 'rgb(var(--accent-300) / <alpha-value>)', 400: 'rgb(var(--accent-400) / <alpha-value>)', 500: 'rgb(var(--accent-500) / <alpha-value>)', 600: 'rgb(var(--accent-600) / <alpha-value>)', 700: 'rgb(var(--accent-700) / <alpha-value>)', 800: 'rgb(var(--accent-800) / <alpha-value>)', 900: 'rgb(var(--accent-900) / <alpha-value>)' },
        ink: { 50: 'rgb(var(--ink-50) / <alpha-value>)', 100: 'rgb(var(--ink-100) / <alpha-value>)', 200: 'rgb(var(--ink-200) / <alpha-value>)', 300: 'rgb(var(--ink-300) / <alpha-value>)', 400: 'rgb(var(--ink-400) / <alpha-value>)', 500: 'rgb(var(--ink-500) / <alpha-value>)', 600: 'rgb(var(--ink-600) / <alpha-value>)', 700: 'rgb(var(--ink-700) / <alpha-value>)', 800: 'rgb(var(--ink-800) / <alpha-value>)', 900: 'rgb(var(--ink-900) / <alpha-value>)' },
        surface: { DEFAULT: 'rgb(var(--surface) / <alpha-value>)', raised: 'rgb(var(--surface-raised) / <alpha-value>)', soft: 'rgb(var(--surface-soft) / <alpha-value>)' },
        ok: { 50: '#e6f2ec', 100: '#d3e9dd', 600: '#2a7050', 700: '#25603f' },
        warn: { 50: '#fbf1e0', 100: '#f6e2bd', 400: '#d99a2b', 600: '#9a5b00', 700: '#7d4a00' },
        bad: { 50: '#fbeae9', 100: '#f6d4d2', 600: '#c2271f', 700: '#9e1f19' },
        /* night كان ألوان ثابتة، فكان بيتخطّى نظام المتغيّرات وما بيتغيّرش مع الثيم.
           القيم الافتراضية في src/index.css هي نفس الهيكسات القديمة بالظبط،
           فالثيمات الخمسة ما اتأثرتش. */
        night: {
          bg: 'rgb(var(--night-bg) / <alpha-value>)',
          surface: 'rgb(var(--night-surface) / <alpha-value>)',
          elevated: 'rgb(var(--night-elevated) / <alpha-value>)',
          border: 'rgb(var(--night-border) / <alpha-value>)',
          text: 'rgb(var(--night-text) / <alpha-value>)',
          muted: 'rgb(var(--night-muted) / <alpha-value>)',
        },
      },
      fontSize: {
        'title-1': ['28px', { lineHeight: '36px', fontWeight: '600' }],
        'title-2': ['22px', { lineHeight: '30px', fontWeight: '600' }],
        'title-3': ['18px', { lineHeight: '26px', fontWeight: '600' }],
        'body-l': ['17px', { lineHeight: '26px' }],
        body: ['15px', { lineHeight: '22px' }],
        'body-s': ['13px', { lineHeight: '20px' }],
        label: ['14px', { lineHeight: '20px', fontWeight: '500' }],
        'label-s': ['13px', { lineHeight: '18px', fontWeight: '500' }],
        caption: ['12px', { lineHeight: '16px' }],
      },
      borderRadius: { field: '12px', panel: '16px', xl2: '24px' },
      boxShadow: {
        card: '0 1px 2px rgba(11,57,84,0.06), 0 4px 16px rgba(11,57,84,0.06)',
        sheet: '0 -4px 24px rgba(11,57,84,0.12)',
        lifted: '0 8px 32px rgba(11,57,84,0.16)',
      },
    },
  },
  plugins: [],
};
