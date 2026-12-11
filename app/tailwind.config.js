/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class', // <--- AGREGAR ESTA LÍNEA
  content: [
    "./public/index.html",
    "./public/js/**/*.js"
  ],



  theme: {
    extend: {
      colors: {
        slate: {
          150: '#eaeff5',
          250: '#d5dde8',
          350: '#b3c0d1',
          450: '#7e8da3',
          650: '#3f4b5e',
          750: '#293548',
          850: '#162032',
        },
        indigo: {
          650: '#493ee0',
          750: '#3b30b8',
        },
        red: {
          650: '#c92323',
        },
        emerald: {
          650: '#05865e',
        },
      },
      // --- INICIO DE MODIFICACIÓN ---
      // Añade este bloque para crear la clase z-60
      zIndex: {
        '60': '60',
      },
      // --- FIN DE MODIFICACIÓN ---
      aspectRatio: {
        '1': '1',
        'square': '1 / 1',
      }
    },
  },
  plugins: [
    require('@tailwindcss/aspect-ratio'), // <-- Asegúrate que esta línea esté
  ],
}