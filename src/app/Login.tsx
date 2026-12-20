import { useQueryClient } from '@tanstack/react-query'
import { motion } from 'motion/react'
import { useState, type FormEvent } from 'react'
import { Logo } from '@/components/brand'
import { ease } from '@/components/motion'
import { Button, Field, TextInput } from '@/components/ui'
import { api, errorMessage } from '@/lib/api'
import { keys } from '@/lib/queries'

/** Login (owner with password, washers with PIN), or the one-time owner setup the very first time. */
export function Login({ setupNeeded }: { setupNeeded: boolean }) {
  const qc = useQueryClient()
  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [secret, setSecret] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      await api(setupNeeded ? 'auth/setup' : 'auth/login', { body: setupNeeded ? { name, username, password: secret } : { username, secret } })
      await qc.invalidateQueries({ queryKey: keys.auth })
    } catch (err) {
      setError(errorMessage(err))
      setLoading(false)
    }
  }

  return (
    <main className="min-h-dvh md:grid md:grid-cols-[1.1fr_1fr]">
      <div className="relative isolate overflow-hidden bg-hero px-6 pt-[max(2.5rem,env(safe-area-inset-top))] pb-16 md:flex md:flex-col md:justify-end md:p-14 text-on-hero">
        <svg aria-hidden className="absolute -top-16 -right-20 -z-10 size-[26rem] opacity-25" viewBox="0 0 140 140" fill="none" stroke="var(--color-aqua)" strokeWidth="0.8">
          <circle className="bubble" cx="70" cy="70" r="44" />
          <circle className="bubble [animation-delay:-3s]" cx="118" cy="120" r="12" />
          <circle className="bubble [animation-delay:-5s]" cx="24" cy="116" r="6" />
          <circle className="bubble [animation-delay:-2s]" cx="26" cy="34" r="3" />
        </svg>
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease }}>
          <Logo className="size-14 rounded-2xl bg-white/10 ring-1 ring-white/20" />
          <p className="mt-8 text-sm font-semibold tracking-[0.18em] text-hero-text uppercase">{setupNeeded ? 'Bienvenido' : 'Control diario'}</p>
          <h1 className="mt-2 font-display text-[44px] leading-[0.98] font-bold tracking-tight md:text-7xl">
            Lava Autos
            <br />
            <span className="text-aqua">La 11</span>
          </h1>
          <p className="mt-4 max-w-sm text-hero-text md:text-lg">Cada carro, cada peso y lo de cada lavador, sin hacer cuentas en papel.</p>
        </motion.div>
      </div>
      <div className="relative -mt-8 rounded-t-[2rem] bg-foam px-6 pt-8 pb-12 md:mt-0 md:flex md:flex-col md:justify-center md:rounded-none md:px-14">
        <motion.form onSubmit={submit} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease, delay: 0.1 }} className="mx-auto flex w-full max-w-sm flex-col gap-4" noValidate>
          <h2 className="font-display text-2xl font-bold">{setupNeeded ? 'Crea la cuenta del dueño' : 'Entrar'}</h2>
          {setupNeeded && (
            <>
              <p className="rounded-2xl bg-soft px-4 py-3 text-sm text-deep">Primera vez: esta es la cuenta del dueño, con acceso a todo. Después, desde la app, creas a cada lavador con su PIN.</p>
              <Field label="Tu nombre" htmlFor="name">
                <TextInput id="name" value={name} onChange={e => setName(e.target.value)} autoComplete="name" required />
              </Field>
            </>
          )}
          <Field label="Usuario" htmlFor="username" hint={setupNeeded ? 'Una palabra, sin espacios. Ej: carlos' : undefined}>
            <TextInput id="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="username" value={username} onChange={e => setUsername(e.target.value)} required />
          </Field>
          <Field label={setupNeeded ? 'Contraseña' : 'Contraseña o PIN'} htmlFor="secret" hint={setupNeeded ? 'Mínimo 8 caracteres. Guárdala bien.' : 'Los lavadores entran con su PIN de 4 a 6 números.'}>
            <TextInput id="secret" type="password" autoComplete={setupNeeded ? 'new-password' : 'current-password'} value={secret} onChange={e => setSecret(e.target.value)} required />
          </Field>
          {error && (
            <p role="alert" className="rounded-xl bg-danger/8 px-3 py-2 text-sm font-medium text-danger">
              {error}
            </p>
          )}
          <Button type="submit" size="lg" block loading={loading} className="mt-2">
            {setupNeeded ? 'Crear cuenta' : 'Entrar'}
          </Button>
        </motion.form>
      </div>
    </main>
  )
}
