"use client";

import { useState } from "react";
import { SectionTabs } from "./quiz-nav";

/** Client-side tab switcher for the builder; panels are rendered on the server. */
export function BuilderTabs({ questions, settings, accommodations, accommodationCount }: { questions: React.ReactNode; settings: React.ReactNode; accommodations: React.ReactNode; accommodationCount: number }) {
  const [tab, setTab] = useState("questions");
  return (
    <div>
      <SectionTabs
        tabs={[
          { key: "questions", label: "Questions" },
          { key: "settings", label: "Settings" },
          { key: "accommodations", label: accommodationCount ? `Accommodations (${accommodationCount})` : "Accommodations" },
        ]}
        active={tab}
        onChange={setTab}
      />
      <div role="tabpanel" hidden={tab !== "questions"}>
        {questions}
      </div>
      <div role="tabpanel" hidden={tab !== "settings"} className="max-w-3xl">
        {settings}
      </div>
      <div role="tabpanel" hidden={tab !== "accommodations"} className="max-w-3xl">
        {accommodations}
      </div>
    </div>
  );
}
