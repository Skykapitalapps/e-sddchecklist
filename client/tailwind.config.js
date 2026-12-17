// Tailwind is compiled at build time (react-scripts picks this file up), not
// loaded from cdn.tailwindcss.com at runtime. The CDN build is a script that
// runs in every visitor's browser and needs 'unsafe-inline' and 'unsafe-eval'
// in the Content-Security-Policy; compiled CSS needs neither, so the policy can
// refuse every script that is not one of our own files.
//
// The theme below is the one that used to sit in an inline <script> in
// public/index.html, unchanged.
//
// Class names must appear whole in the source for Tailwind to find them:
// `bg-${tone}` built at runtime is never generated. Write the full names, e.g.
// `tone === 'ok' ? 'bg-green-100' : 'bg-red-100'`.
module.exports = {
  content: ['./src/**/*.{js,jsx,ts,tsx}', './public/index.html'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
      },
      colors: {
        navy: '#1a3c5e',
        'navy-dark': '#122d47',
        complete: '#2e7d32',
        'complete-light': '#e8f5e9',
        progress: '#f59e0b',
        'progress-light': '#fffbeb',
        neutral: '#74777c',
        'neutral-light': '#f3f4f6',
        ink: '#1e1c10',
        body: '#1e1c10',
        muted: '#74777c',
        faint: '#8c826e',
        line: '#ebdcc0',
        divider: '#e5dcbf',
        ctrl: '#d9ccb2',
        surface: '#ffffff',
        canvas: '#faf3e0',
        subtle: '#efe8d5',
      },
    },
  },
  plugins: [],
};
