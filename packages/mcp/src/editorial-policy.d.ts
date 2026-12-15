export const editorialPolicy: {
  standard: string;
  evidence: string;
  sponsorship: string;
  review: string;
  examples: {
    submission: string;
    decision: "Eligible" | "Show evidence" | "Clarify" | "Decline";
    guidance: string;
  }[];
};
