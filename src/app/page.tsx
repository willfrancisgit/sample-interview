"use client";

import { useCallback, useState } from "react";
import { CasePacketIntake } from "@/components/CasePacketIntake";
import { CaseAnalysisChat } from "@/components/CaseAnalysisChat";
import { Stepper, type StepKey } from "@/components/Stepper";
import type { CaseAnalysis, CriteriaMode } from "@/lib/schema";
import type { AppealLetter } from "@/lib/letter";

export default function Home() {
  const [step, setStep] = useState<StepKey>("upload");
  const [uploadVisited, setUploadVisited] = useState(false);

  const [criteriaMode, setCriteriaMode] = useState<CriteriaMode>("markdown");
  const [analysis, setAnalysis] = useState<CaseAnalysis | null>(null);
  const [letter, setLetter] = useState<AppealLetter | null>(null);

  const handleAnalysisComplete = useCallback((newAnalysis: CaseAnalysis) => {
    setAnalysis(newAnalysis);
    setLetter(null);
  }, []);

  const handleLetterComplete = useCallback((newLetter: AppealLetter) => {
    setLetter(newLetter);
  }, []);

  const goToAnalysis = useCallback(() => {
    setUploadVisited(true);
    setStep("analysis");
  }, []);

  const completed = new Set<StepKey>();
  if (uploadVisited) completed.add("upload");
  if (analysis) completed.add("analysis");

  const unlocked = new Set<StepKey>(["upload"]);
  if (uploadVisited) unlocked.add("analysis");

  return (
    <div className="flex flex-1 min-h-0 flex-col">
      <header className="border-b border-neutral-200 bg-white px-6 py-3 flex items-center justify-between">
        <div>
          <h1 className="font-semibold text-neutral-900 text-sm">Appeal Letter Assistant</h1>
          <p className="text-xs text-neutral-500">
            Deterministic case loading, with the model&apos;s reasoning bounded to tool-calling chats.
          </p>
        </div>
        <Stepper
          current={step}
          completed={completed}
          unlocked={unlocked}
          onNavigate={setStep}
        />
      </header>

      {/* Keep both steps mounted so chat transcript survives Upload ↔ Analysis navigation. */}
      <div className={step === "upload" ? "flex flex-1 min-h-0 flex-col" : "hidden"}>
        <CasePacketIntake onContinue={goToAnalysis} />
      </div>
      <div className={step === "analysis" ? "flex flex-1 min-h-0 flex-col" : "hidden"}>
        <CaseAnalysisChat
          criteriaMode={criteriaMode}
          onCriteriaModeChange={setCriteriaMode}
          analysis={analysis}
          letter={letter}
          onAnalysisComplete={handleAnalysisComplete}
          onLetterComplete={handleLetterComplete}
        />
      </div>
    </div>
  );
}
