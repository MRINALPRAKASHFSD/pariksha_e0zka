import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Moon,
  ShieldAlert,
  ShieldCheck,
  Sun,
} from "lucide-react";
import { loginSchema, type UserRole } from "@pariksha/shared";
import { getHomeRouteForRole, useAuth } from "@/context/auth-context";
import { useTheme } from "@/context/theme-context";
import { useToast } from "@/context/toast-context";
import { ApiClientError } from "@/lib/api";
import { MEDIA_ASSETS } from "@/lib/mediaAssets";
import { ParikshaLogo } from "@/components/ParikshaLogo";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function isPathAllowedForRole(path: string, role: UserRole): boolean {
  if (path.startsWith("/admin")) return role === "ADMIN";
  if (path.startsWith("/teacher")) return role === "TEACHER";
  if (path.startsWith("/student")) return role === "STUDENT";
  return true;
}

export function LoginPage() {
  const { status, user, login, sessionNotice, clearSessionNotice } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const submittingLoginRef = useRef(false);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const intendedPath = (location.state as { from?: string } | null)?.from;

  useEffect(() => {
    if (status === "authenticated" && user && !submittingLoginRef.current) {
      if (user.mustChangePassword) {
        navigate("/settings/security", { replace: true });
        return;
      }
      const target =
        intendedPath &&
        intendedPath !== "/login" &&
        intendedPath !== "/unauthorized" &&
        isPathAllowedForRole(intendedPath, user.role)
          ? intendedPath
          : getHomeRouteForRole(user.role);
      navigate(target, { replace: true });
    }
  }, [status, user, navigate, intendedPath]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    clearSessionNotice();

    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message ?? "Please enter valid credentials.";
      setFormError(firstIssue);
      return;
    }

    setSubmitting(true);
    submittingLoginRef.current = true;
    try {
      const authenticatedUser = await login(parsed.data.email, parsed.data.password);
      pushToast({
        title: "Signed in",
        description: authenticatedUser.mustChangePassword
          ? "Please change your temporary password to continue."
          : `Welcome back, ${authenticatedUser.fullName}`,
      });
      navigate(
        authenticatedUser.mustChangePassword
          ? "/settings/security"
          : getHomeRouteForRole(authenticatedUser.role),
        { replace: true },
      );
    } catch (err) {
      submittingLoginRef.current = false;
      if (err instanceof ApiClientError) {
        setFormError(err.message);
      } else {
        setFormError("Unable to reach authentication service. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid bg-background text-foreground lg:grid-cols-12">
      {/* Left Institutional Deep Navy Brand & Photography Column */}
      <div className="flex flex-col justify-between bg-brand-institutional p-5 text-brand-institutional-foreground sm:p-8 lg:col-span-6 lg:p-10 xl:p-12">
        <div className="flex items-center justify-between gap-4">
          <Link to="/" aria-label="Pariksha by EOZKA overview">
            <ParikshaLogo variant="full" size="md" tone="dark" decorative />
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-institutional-gold transition-opacity hover:opacity-90 sm:text-sm"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Overview</span>
          </Link>
        </div>

        {/* Authentic Collegiate Architectural Frame (Desktop Split Stage) */}
        <div className="my-6 hidden overflow-hidden rounded-xl border border-brand-institutional-gold/40 bg-brand-institutional-foreground/5 shadow-overlay lg:block">
          <div className="aspect-[2/1] w-full overflow-hidden">
            <img
              {...MEDIA_ASSETS.campusHeritage}
              loading="eager"
              decoding="sync"
              className="academic-photo h-full w-full object-cover object-[62%_40%]"
            />
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-brand-institutional-foreground/15 bg-brand-institutional px-4 py-2.5 text-[11px] font-medium uppercase tracking-[0.12em] text-brand-institutional-gold">
            <span>Pariksha by EOZKA</span>
            <span className="text-brand-institutional-foreground/75">Augmenting Sentient.</span>
          </div>
        </div>

        <div className="hidden space-y-2 lg:block">
          <h2 className="font-display text-2xl font-semibold tracking-tight text-brand-institutional-foreground xl:text-[1.9rem] xl:leading-tight">
            Empowering education. Preserving integrity.
          </h2>
          <p className="max-w-[50ch] text-sm leading-relaxed text-brand-institutional-foreground/85">
            Institutional Portal Access for administrators, faculty examiners, and enrolled
            candidates under Pariksha by EOZKA governance.
          </p>
        </div>
      </div>

      {/* Right Warm Ivory Authentication Column */}
      <div className="flex flex-col justify-between p-6 sm:p-10 lg:col-span-6 lg:p-12 xl:p-16">
        <div className="flex items-center justify-between gap-4 text-xs text-muted-foreground">
          <span className="font-medium">Authenticated Academic Access</span>
          <div className="flex items-center gap-3">
            <span className="hidden font-mono sm:inline">HttpOnly + HMAC CSRF</span>
            <Button
              variant="outline"
              size="sm"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
              className="rounded-full"
            >
              {theme === "light" ? (
                <>
                  <Moon className="h-3.5 w-3.5" />
                  <span>Dark</span>
                </>
              ) : (
                <>
                  <Sun className="h-3.5 w-3.5" />
                  <span>Light</span>
                </>
              )}
            </Button>
          </div>
        </div>

        <main className="mx-auto my-8 w-full max-w-[430px] lg:my-auto">
          <div className="mb-7 space-y-2">
            <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-[2.2rem]">
              Sign in to Pariksha
            </h1>
            <p className="text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
              Enter your university-provisioned email and password to open your authorized
              workspace.
            </p>
          </div>

          {sessionNotice && (
            <Alert variant="warning" className="mb-5">
              <div className="flex items-start gap-2">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{sessionNotice}</span>
              </div>
            </Alert>
          )}

          {formError && (
            <Alert variant="destructive" className="mb-5">
              {formError}
            </Alert>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5" noValidate>
            <div className="space-y-2">
              <Label htmlFor="login-email" className="text-sm font-semibold text-foreground">
                Institutional Email
              </Label>
              <Input
                id="login-email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="name@institution.edu"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={submitting}
                className="h-12 bg-card px-4 text-base"
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="login-password" className="text-sm font-semibold text-foreground">
                Password
              </Label>
              <div className="relative">
                <Input
                  id="login-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={submitting}
                  className="h-12 bg-card px-4 pr-12 text-base"
                  required
                />
                <button
                  type="button"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <Button
              type="submit"
              size="lg"
              className="h-12 w-full rounded-full text-[15px] font-semibold"
              disabled={submitting}
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Signing in...
                </>
              ) : (
                <>
                  <span>Sign In</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </Button>
          </form>

          <div className="mt-7 space-y-2.5 border-t border-border pt-5 text-xs leading-relaxed text-muted-foreground">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <span>
                Sessions rely on <strong className="text-foreground">HttpOnly</strong> cookies bound
                to per-session HMAC CSRF protection with immediate revocation on password change.
              </span>
            </div>
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
              <span>
                Accounts are provisioned by institutional administrators; credentials and exam secrets
                never touch localStorage or sessionStorage.
              </span>
            </div>
          </div>
        </main>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-xs text-muted-foreground">
          <div className="flex items-center gap-2.5">
            <ParikshaLogo variant="full" size="xs" decorative />
          </div>
          <Link to="/security" className="font-medium text-primary underline underline-offset-4">
            Proctoring &amp; Browser Limits
          </Link>
        </div>
      </div>
    </div>
  );
}
