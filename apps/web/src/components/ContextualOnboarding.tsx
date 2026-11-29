import { Compass, X } from "lucide-react";
import { useTheme } from "@/context/theme-context";
import { Button } from "@/components/ui/button";

export interface OnboardingStepItem {
  title: string;
  detail: string;
}

interface ContextualOnboardingProps {
  guideId:
    | "admin-overview"
    | "admin-courses"
    | "teacher-exams"
    | "teacher-grading"
    | "student-exams"
    | "student-preflight";
  badgeLabel: string;
  title: string;
  description: string;
  steps: OnboardingStepItem[];
}

export function ContextualOnboarding({
  guideId,
  badgeLabel,
  title,
  description,
  steps,
}: ContextualOnboardingProps) {
  const { dismissedGuides, dismissGuide } = useTheme();

  if (dismissedGuides.includes(guideId)) {
    return null;
  }

  return (
    <section
      aria-label={title}
      className="rounded-lg border border-champagne-border bg-champagne/35 px-4 py-3 text-foreground"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <Compass className="h-3.5 w-3.5 shrink-0 text-champagne-foreground" aria-hidden="true" />
            <span className="text-xs font-semibold text-foreground">
              {badgeLabel}: {title}
            </span>
          </div>
          <p className="max-w-2xl text-xs text-muted-foreground leading-relaxed">{description}</p>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label={`Dismiss ${title} guide`}
          onClick={() => dismissGuide(guideId)}
          className="h-8 shrink-0 px-2.5 text-xs text-muted-foreground hover:text-foreground"
        >
          <X className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Dismiss</span>
        </Button>
      </div>

      <ol className="mt-3 grid divide-y divide-champagne-border/60 border-t border-champagne-border/60 pt-2.5 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        {steps.map((step, index) => (
          <li
            key={step.title}
            className="py-1.5 text-xs first:pt-0 sm:px-3 sm:py-0 sm:first:pl-0 sm:last:pr-0"
          >
            <p className="font-semibold text-foreground">
              <span className="mr-1.5 font-mono text-primary">{index + 1}.</span>
              {step.title}
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
              {step.detail}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}
