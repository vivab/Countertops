import { defineConfig } from 'vite'
export default defineConfig({
  base: process.env.CAPACITOR ? './' : '/Countertops/',
  build: { target: 'es2022' },
})
