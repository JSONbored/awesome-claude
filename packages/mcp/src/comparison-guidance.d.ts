type Guidance = {
  task: string;
  first: string;
  check: string;
  question: string;
  advice: Partial<Record<string, string>>;
};

export const comparisonGuidance: Partial<Record<string, Guidance>>;
