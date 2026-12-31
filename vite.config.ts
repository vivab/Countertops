import { defineConfig } from 'vite'

export default defineConfig({
  base: process.env.CAPACITOR ? './' : '/Countertops/',
  build: {
    target: 'es2022',
    // Both engines belong to the game, not the lobby. Keep their hashed
    // downloads reusable when only a prop or a gameplay rule changes.
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'rapier', test: /node_modules\/@dimforge\/rapier3d-compat\// },
            { name: 'three', test: /node_modules\/three\// },
          ],
        },
      },
    },
  },
})
