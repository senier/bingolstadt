import {defineConfig} from 'vite'

// Relative URLs, so the build works under any path (GitHub Pages serves it at /bingolstadt/).
export default defineConfig({base: './', build: {target: 'es2023'}})
