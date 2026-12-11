import { useEffect, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { Building2, KeyRound, HardHat, Calculator, ArrowRight } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { Logo } from "../../components/logo";
import { Button, Field, Input, ErrorNote } from "../../components/ui/kit";
import { authClient, emailSignIn, emailSignUp } from "../../lib/auth";
import { client } from "../../lib/api";
import { homeFor } from "../../components/session";
import { cn } from "../../lib/utils";

const DEMOS = [
  { role: "landlord", label: "Landlord", who: "Jordan Rivera · Pro plan", icon: Building2 },
  { role: "tenant", label: "Tenant", who: "Maya Chen · 1428 Maple St", icon: KeyRound },
  { role: "vendor", label: "Vendor", who: "Marco Diaz · Ace Plumbing", icon: HardHat },
  { role: "cpa", label: "CPA", who: "Dana Brooks, CPA", icon: Calculator },
] as const;

export default function SignIn() {
  const search = new URLSearchParams(useSearch());
  const next = search.get("next");
  const [mode, setMode] = useState<"signin" | "signup">(search.get("mode") === "signup" ? "signup" : "signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, nav] = useLocation();
  const qc = useQueryClient();
  const { data: session } = authClient.useSession();

  const finish = async () => {
    await qc.invalidateQueries();
    if (next) return nav(next);
    const me = await client.me.get();
    nav(homeFor(me.profile.role));
  };

  useEffect(() => {
    if (session && !busy) void finish();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  const run = async (key: string, fn: () => Promise<{ error?: { message?: string } | null } | void>) => {
    setBusy(key);
    setError(null);
    try {
      const r = await fn();
      if (r && r.error) throw new Error(r.error.message || "Could not sign in");
      await finish();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(null);
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    void run("email", () => (mode === "signin" ? emailSignIn(email, password) : emailSignUp(name, email, password)));
  };

  const demo = (role: (typeof DEMOS)[number]["role"]) =>
    run(role, async () => {
      const c = await client.demo.credentials({ role });
      return emailSignIn(c.email, c.password);
    });

  return (
    <div className="min-h-screen grid lg:grid-cols-[1fr_1.05fr] bg-white">
      <div className="flex flex-col px-6 sm:px-12 py-8">
        <Link href="/"><Logo /></Link>
        <div className="flex-1 flex items-center">
          <div className="w-full max-w-[420px] mx-auto py-10 page-enter">
            <h1 className="text-[32px] font-extrabold text-navy">{mode === "signin" ? "Welcome back" : "Create your free account"}</h1>
            <p className="text-body mt-1.5">{mode === "signin" ? "Sign in to manage your rentals." : "Essentials is free forever. No credit card needed."}</p>

            <form onSubmit={submit} className="space-y-4 mt-7">
              {mode === "signup" && (
                <Field label="Full name"><Input value={name} onChange={(e) => setName(e.target.value)} required placeholder="Jordan Rivera" /></Field>
              )}
              <Field label="Email"><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="you@example.com" /></Field>
              <Field label="Password"><Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} placeholder="At least 8 characters" /></Field>
              <ErrorNote error={error} />
              <Button type="submit" size="lg" className="w-full" loading={busy === "email"}>
                {mode === "signin" ? "Sign In" : "Create Account"}
              </Button>
            </form>
            <p className="mt-5 text-sm text-center text-body">
              {mode === "signin" ? "New to Keystone? " : "Already have an account? "}
              <button onClick={() => setMode(mode === "signin" ? "signup" : "signin")} className="font-semibold text-brand hover:underline cursor-pointer">
                {mode === "signin" ? "Create a free account" : "Sign in"}
              </button>
            </p>

            <div className={cn("mt-9 rounded-xl border p-4", search.get("demo") ? "border-brand bg-tint/60" : "border-line bg-app/50")}>
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-brand">Explore the live demo</p>
              <p className="text-sm text-body mt-1">One click signs you into a seeded workspace as:</p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {DEMOS.map((d) => (
                  <button key={d.role} onClick={() => demo(d.role)} disabled={!!busy} className="group text-left rounded-lg bg-white border border-line px-3 py-2.5 hover:border-brand cursor-pointer disabled:opacity-60">
                    <span className="flex items-center gap-2 text-sm font-bold text-ink">
                      <d.icon className="size-4 text-brand" /> {busy === d.role ? "Signing in…" : d.label}
                      <ArrowRight className="size-3.5 ml-auto text-muted group-hover:text-brand" />
                    </span>
                    <span className="block text-[11px] text-muted mt-0.5 truncate">{d.who}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="hidden lg:block relative bg-[#eaf2fb] overflow-hidden">
        <img src="/images/street.jpg" alt="" className="absolute inset-0 size-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-navy/90 via-navy/30 to-transparent" />
        <div className="absolute bottom-0 p-12 text-white max-w-lg">
          <p className="text-[13px] font-bold uppercase tracking-[0.2em] text-[#a9cbf0]">Keystone</p>
          <p className="mt-3 text-[30px] font-extrabold leading-tight">Screening, leases, rent, repairs and taxes — handled.</p>
        </div>
      </div>
    </div>
  );
}
