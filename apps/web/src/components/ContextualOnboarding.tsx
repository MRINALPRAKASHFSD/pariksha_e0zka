import { Compass, X } from "lucide-react";
import { useTheme } from "@/context/theme-context";
import { Badge } from "@/components/ui/badge";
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
      className="rounded-lg border border-champagne-border bg-champagne/40 p-4 text-foreground"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="champagne" className="gap-1">
              <Compass className="h-3 w-3" aria-hidden="true" />
              {badgeLabel}
            </Badge>
            <span className="text-xs font-semibold text-foreground">{title}</span>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">{description}</p>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label={`Dismiss ${title} guide`}
          onClick={() => dismissGuide(guideId)}
          className="h-7 shrink-0 px-2 text-xs text-muted-foreground hover:text-foreground"
        >
          <X className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Dismiss</span>
        </Button>
      </div>

      <ol className="mt-3 grid gap-2.5 sm:grid-cols-3">
        {steps.map((step, index) => (
          <li
            key={step.title}
            className="rounded-md border border-border bg-card px-3 py-2 text-xs"
          >
            <p className="font-semibold text-foreground">
              <span className="mr-1.5 font-mono text-primary">{index + 1}.</span>
              {step.title}
            </p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
              {step.detail}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}
