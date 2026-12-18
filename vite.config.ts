import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// Les variables VITE_* sont écrites en clair dans le JavaScript envoyé aux navigateurs.
// Un nom qui évoque un secret signale une erreur de configuration : on bloque la compilation.
const SECRET_NAME = /SECRET|PASSWORD|PRIVATE|CREDENTIAL/i

function assertNoSecretInClientEnv(mode: string) {
  const env = { ...loadEnv(mode, process.cwd(), 'VITE_'), ...process.env }
  const leaked = Object.keys(env).filter((k) => k.startsWith('VITE_') && SECRET_NAME.test(k) && String(env[k] ?? '').trim() !== '')
  if (leaked.length > 0) {
    throw new Error(
      `Variables secrètes exposées au navigateur : ${leaked.join(', ')}. ` +
        'Supprimez-les (Vercel > Settings > Environment Variables) : un secret ne doit jamais être préfixé par VITE_.',
    )
  }
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  assertNoSecretInClientEnv(mode)
  return {
  plugins: [react()],
  optimizeDeps: {
    include: ['three', '@react-three/fiber', '@react-three/drei', 'pannellum', 'pdfjs-dist', 'pdfjs-dist/build/pdf.mjs'],
  },
  server: {
    port: 5174,
    allowedHosts: true,
    fs: {
      allow: ['.', 'node_modules'],
    },
  },
  build: {
    commonjsOptions: {
      include: [/node_modules/],
    },
  },
  }
})

