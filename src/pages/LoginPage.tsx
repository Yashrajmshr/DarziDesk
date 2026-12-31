import { useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  ReceiptIndianRupee,
  Ruler,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { loginSchema, signupSchema, type LoginInput, type SignupInput } from '@/lib/validation'
import { BrandMark } from '@/components/common/BrandMark'
import { ThemeSwitcher } from '@/components/common/ThemeSwitcher'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

export function LoginPage() {
  const { session, isConfigured, signIn, signUp } = useAuth()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from || '/dashboard'

  const [tab, setTab] = useState<'login' | 'signup'>('login')
  const [showPassword, setShowPassword] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const loginForm = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  })

  const signupForm = useForm<SignupInput>({
    resolver: zodResolver(signupSchema),
    defaultValues: { fullName: '', phone: '', email: '', password: '' },
  })

  if (session) {
    return <Navigate to={from} replace />
  }

  const onLogin = async (values: LoginInput) => {
    setFormError(null)
    setSuccessMessage(null)
    const { error } = await signIn(values.email, values.password)
    if (error) setFormError(error)
  }

  const onSignup = async (values: SignupInput) => {
    setFormError(null)
    setSuccessMessage(null)
    const { error, needsConfirmation } = await signUp(values)
    if (error) {
      setFormError(error)
      return
    }
    if (needsConfirmation) {
      setSuccessMessage('Account created! Check your email to verify, then sign in.')
      setTab('login')
      signupForm.reset()
    }
  }

  return (
    <div className="grid min-h-screen bg-background lg:grid-cols-[1.08fr_1fr]">
      {/* Left Atelier Editorial Panel */}
      <section className="atelier-hero-bg relative hidden flex-col justify-between overflow-hidden p-12 text-white lg:flex">
        {/* Faint bespoke pattern lines */}
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 h-[520px] w-[520px] opacity-[0.07]"
          viewBox="0 0 400 400"
          fill="none"
        >
          <circle cx="200" cy="200" r="180" stroke="#d4b26a" strokeWidth="1" strokeDasharray="6 8" />
          <circle cx="200" cy="200" r="130" stroke="#ffffff" strokeWidth="1" />
          <path d="M20 200 H380 M200 20 V380" stroke="#d4b26a" strokeWidth="0.8" strokeDasharray="4 6" />
        </svg>

        <div className="relative flex items-center gap-3">
          <BrandMark className="h-11 w-11 ring-1 ring-white/20" />
          <div>
            <div
              className="text-xl font-semibold tracking-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              DarziDesk
            </div>
            <div className="text-[11px] uppercase tracking-[0.16em] text-[#d4b26a]">
              Atelier &amp; Retail Suite
            </div>
          </div>
        </div>

        <div className="relative max-w-lg space-y-6">
          <div className="h-[2px] w-12 rounded-full bg-[#d4b26a]" />
          <h2
            className="text-4xl font-semibold leading-[1.12] tracking-tight text-white xl:text-[44px]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Tailored precision for every garment, order &amp; bill.
          </h2>
          <p className="text-[15px] leading-relaxed text-teal-50/80">
            One calm, counter-ready workspace for ready-made retail, fabric by the metre, custom stitching, alterations, and dry cleaning.
          </p>

          <div className="space-y-3.5 pt-2">
            {[
              {
                icon: Ruler,
                title: 'Versioned Measurements & Body Diagrams',
                desc: 'Gents & Ladies templates with automatic repeat-customer recognition.',
              },
              {
                icon: Sparkles,
                title: 'Immutable Stock & QR Garment Tracking',
                desc: 'Ledger-derived inventory across retail, fabric & workshop stages.',
              },
              {
                icon: ReceiptIndianRupee,
                title: 'GST Billing & Role-Protected Privacy',
                desc: 'Costs, profit & prices enforced inside PostgreSQL row-level security.',
              },
            ].map((item) => {
              const Icon = item.icon
              return (
                <div key={item.title} className="flex items-start gap-3.5">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-[#e6c989]">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-white">{item.title}</div>
                    <div className="text-xs leading-relaxed text-teal-100/70">{item.desc}</div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        <div className="relative flex items-center gap-2 text-xs text-teal-100/65">
          <ShieldCheck className="h-4 w-4 text-[#d4b26a]" />
          <span>Server-enforced permissions · INR integer paise · DD-MM-YYYY</span>
        </div>
      </section>

      {/* Right Authentication Panel */}
      <section className="relative flex flex-col items-center justify-center px-4 py-10 sm:px-8">
        <div className="absolute right-4 top-4 sm:right-6 sm:top-6">
          <ThemeSwitcher />
        </div>
        <div className="atelier-fade-in w-full max-w-[430px] space-y-6">
          {/* Mobile / Compact Brand Header */}
          <div className="flex flex-col items-center text-center space-y-2.5 lg:hidden">
            <BrandMark className="h-12 w-12" />
            <h1
              className="text-2xl font-semibold tracking-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              DarziDesk
            </h1>
            <p className="text-xs text-muted-foreground">
              Retail, fabric, custom tailoring, alteration &amp; dry-cleaning desk
            </p>
          </div>

          {!isConfigured && (
            <div
              role="alert"
              className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="space-y-1">
                  <p className="font-semibold">Supabase connection required</p>
                  <p className="text-xs leading-relaxed">
                    Copy <code className="rounded bg-amber-100 px-1 dark:bg-amber-900/60">.env.example</code> to{' '}
                    <code className="rounded bg-amber-100 px-1 dark:bg-amber-900/60">.env.local</code>, add{' '}
                    <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code>, then run{' '}
                    <code>supabase/migrations/0001_phase1_core.sql</code> in Supabase SQL Editor.
                  </p>
                </div>
              </div>
            </div>
          )}

          <Card className="border-border/90 p-1">
            <CardHeader className="pb-4">
              <div className="hidden lg:block mb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--brass)]">
                Shop Access
              </div>
              <CardTitle
                className="text-[22px] font-semibold tracking-tight"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Welcome back
              </CardTitle>
              <CardDescription className="text-[13px]">
                Sign in with your shop account. The first registered account automatically becomes{' '}
                <span className="font-semibold text-foreground">Owner</span>.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Tabs value={tab} onValueChange={(v) => { setTab(v as 'login' | 'signup'); setFormError(null) }}>
                <TabsList className="grid w-full grid-cols-2 rounded-lg bg-muted p-1">
                  <TabsTrigger value="login" className="rounded-md">Sign in</TabsTrigger>
                  <TabsTrigger value="signup" className="rounded-md">Create account</TabsTrigger>
                </TabsList>

                {formError && (
                  <div
                    role="alert"
                    className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{formError}</span>
                  </div>
                )}

                {successMessage && (
                  <div
                    role="status"
                    className="mt-4 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300"
                  >
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{successMessage}</span>
                  </div>
                )}

                <TabsContent value="login" className="mt-4">
                  <form onSubmit={loginForm.handleSubmit(onLogin)} className="space-y-4" noValidate>
                    <div className="space-y-1.5">
                      <Label htmlFor="login-email">Email</Label>
                      <Input
                        id="login-email"
                        type="email"
                        autoComplete="email"
                        placeholder="owner@yourshop.in"
                        className="h-11 bg-background"
                        {...loginForm.register('email')}
                      />
                      {loginForm.formState.errors.email && (
                        <p className="text-xs text-destructive">{loginForm.formState.errors.email.message}</p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="login-password">Password</Label>
                      <div className="relative">
                        <Input
                          id="login-password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="current-password"
                          placeholder="Enter password"
                          className="h-11 bg-background pr-10"
                          {...loginForm.register('password')}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                        >
                          {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                      {loginForm.formState.errors.password && (
                        <p className="text-xs text-destructive">{loginForm.formState.errors.password.message}</p>
                      )}
                    </div>

                    <Button type="submit" className="w-full" size="lg" disabled={loginForm.formState.isSubmitting}>
                      {loginForm.formState.isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                      Sign in to DarziDesk
                    </Button>
                  </form>
                </TabsContent>

                <TabsContent value="signup" className="mt-4">
                  <form onSubmit={signupForm.handleSubmit(onSignup)} className="space-y-4" noValidate>
                    <div className="space-y-1.5">
                      <Label htmlFor="signup-name">Full name</Label>
                      <Input id="signup-name" placeholder="Rajesh Verma" className="h-10.5 bg-background" {...signupForm.register('fullName')} />
                      {signupForm.formState.errors.fullName && (
                        <p className="text-xs text-destructive">{signupForm.formState.errors.fullName.message}</p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="signup-phone">Phone (optional)</Label>
                      <Input id="signup-phone" placeholder="9876543210" className="h-10.5 bg-background font-mono" {...signupForm.register('phone')} />
                      {signupForm.formState.errors.phone && (
                        <p className="text-xs text-destructive">{signupForm.formState.errors.phone.message}</p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="signup-email">Email</Label>
                      <Input
                        id="signup-email"
                        type="email"
                        autoComplete="email"
                        placeholder="you@yourshop.in"
                        className="h-10.5 bg-background"
                        {...signupForm.register('email')}
                      />
                      {signupForm.formState.errors.email && (
                        <p className="text-xs text-destructive">{signupForm.formState.errors.email.message}</p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="signup-password">Password</Label>
                      <Input
                        id="signup-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        placeholder="At least 8 characters"
                        className="h-10.5 bg-background"
                        {...signupForm.register('password')}
                      />
                      {signupForm.formState.errors.password && (
                        <p className="text-xs text-destructive">{signupForm.formState.errors.password.message}</p>
                      )}
                    </div>

                    <Button type="submit" className="w-full" size="lg" disabled={signupForm.formState.isSubmitting}>
                      {signupForm.formState.isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                      Create account
                    </Button>
                  </form>
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>

          <div className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground lg:hidden">
            <ShieldCheck className="h-4 w-4 text-primary" />
            <span>Role-based permissions enforced in PostgreSQL RLS</span>
          </div>
        </div>
      </section>
    </div>
  )
}
