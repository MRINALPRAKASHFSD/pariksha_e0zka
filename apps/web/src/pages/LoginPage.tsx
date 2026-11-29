import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { CheckCircle2, Eye, EyeOff, Loader2, ShieldAlert, ShieldCheck } from "lucide-react";
import { loginSchema, type UserRole } from "@pariksha/shared";
import { getHomeRouteForRole, useAuth } from "@/context/auth-context";
import { useToast } from "@/context/toast-context";
import { ApiClientError } from "@/lib/api";
import { ParikshaLogo } from "@/components/ParikshaLogo";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
    <div className="mx-auto grid max-w-4xl gap-10 py-6 lg:grid-cols-12 lg:items-center lg:py-12">
      <div className="hidden space-y-6 lg:col-span-6 lg:block">
        <ParikshaLogo variant="full" size="lg" />
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Institutional Portal Access
          </h1>
          <p className="max-w-[46ch] text-sm leading-relaxed text-muted-foreground">
            Use your university-provisioned email and password to access Administrator, Faculty, or
            Candidate tools on Pariksha by EOZKA.
          </p>
        </div>
        <div className="divide-y divide-border border-y border-border text-xs text-muted-foreground">
          <div className="flex items-start gap-2.5 py-3">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <span>
              Sessions rely on <strong className="text-foreground">HttpOnly</strong> cookies bound
              to per-session HMAC CSRF protection.
            </span>
          </div>
          <div className="flex items-start gap-2.5 py-3">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
            <span>Credentials and exam secrets are never stored in localStorage or sessionStorage.</span>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Accounts are provisioned by institutional administrators. Need help? Contact your exam
          office or review{" "}
          <Link to="/security" className="font-medium text-primary underline underline-offset-4">
            proctoring &amp; browser limits
          </Link>
          .
        </p>
      </div>

      <div className="space-y-4 lg:col-span-6">
        <Card className="mx-auto max-w-md">
          <CardHeader className="space-y-2">
            <div className="lg:hidden">
              <ParikshaLogo variant="compact" size="md" />
            </div>
            <CardTitle className="text-xl">Sign in to Pariksha</CardTitle>
            <CardDescription>
              Enter your institutional credentials to begin your authenticated session.
            </CardDescription>
          </CardHeader>

          <CardContent>
            {sessionNotice && (
              <Alert variant="warning" className="mb-4">
                <div className="flex items-start gap-2">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{sessionNotice}</span>
                </div>
              </Alert>
            )}

            {formError && (
              <Alert variant="destructive" className="mb-4">
                {formError}
              </Alert>
            )}

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4" noValidate>
              <div className="space-y-1.5">
                <Label htmlFor="login-email">Institutional Email</Label>
                <Input
                  id="login-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="name@institution.edu"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={submitting}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="login-password">Password</Label>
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
                    className="pr-10"
                    required
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <Button type="submit" className="w-full" disabled={submitting}>
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Signing in...
                  </>
                ) : (
                  "Sign In"
                )}
              </Button>
            </form>
          </CardContent>
        </Card>
        <p className="mx-auto max-w-md text-center text-xs text-muted-foreground lg:hidden">
          Accounts are provisioned by administrators. Review{" "}
          <Link to="/security" className="font-medium text-primary underline underline-offset-4">
            proctoring &amp; browser limits
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
