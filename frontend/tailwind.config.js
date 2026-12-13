/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/app/**/*.{js,jsx,ts,tsx,mdx}",
    "./src/components/**/*.{js,jsx,ts,tsx,mdx}",
    "./src/context/**/*.{js,jsx,ts,tsx,mdx}",
  ],
  theme: {
    extend: {
      boxShadow: {
        orb: "0 0 32px rgba(16, 185, 129, 0.55), 0 0 64px rgba(6, 182, 212, 0.35)",
      },
    },
  },
  plugins: [],
};
