/** Physiolize theme from the design system tokens (docs/design-system/tokens.css). */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: { sans: ['"Readex Pro"', 'Tahoma', 'Arial', 'sans-serif'] },
      colors: {
        brand: { 50: '#f2f8f7', 100: '#e5f0ef', 200: '#cbe2de', 300: '#aed1cc', 400: '#86bab2', 500: '#5da399', 600: '#0b3954', 700: '#093047', 800: '#08283b', 900: '#061f2e' },
        teal: { DEFAULT: '#5da399', strong: '#41726b', soft: '#e5f0ef' },
        accent: { 50: '#f6ebee', 100: '#eed7de', 200: '#dcaebc', 300: '#c98196', 400: '#ae4262', 500: '#93032e', 600: '#93032e', 700: '#7d0327', 800: '#670220', 900: '#510219' },
        ink: { 50: '#f5f7f8', 100: '#ebeff1', 200: '#d9e0e4', 300: '#b1c0c8', 400: '#859caa', 500: '#5e6f7b', 600: '#4a5d6a', 700: '#2f4352', 800: '#1d3342', 900: '#0f2433' },
        surface: { DEFAULT: '#fffffa', raised: '#ffffff', soft: '#e5f0ef' },
        ok: { 50: '#e6f2ec', 100: '#d3e9dd', 600: '#2f7a55', 700: '#25603f' },
        warn: { 50: '#fbf1e0', 100: '#f6e2bd', 400: '#d99a2b', 600: '#9a5b00', 700: '#7d4a00' },
        bad: { 50: '#fbeae9', 100: '#f6d4d2', 600: '#c2271f', 700: '#9e1f19' },
        night: { bg: '#06202f', surface: '#0d2c3e', elevated: '#123a50', border: '#1e4459', text: '#f4f6f2', muted: '#afc0ca' },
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
