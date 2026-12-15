import { siteConfig } from "@/lib/site";

const subjects = {
  sponsorship: "HeyClaude sponsorship inquiry",
  tool: "HeyClaude featured tool inquiry",
  job: "HeyClaude featured job inquiry",
};

export type PlacementTopic = keyof typeof subjects;

// Only public, purpose-specific aliases. Never include a visitor's form fields in a link.
export function placementContact(topic: PlacementTopic) {
  const address = topic === "job" ? siteConfig.jobsEmail : siteConfig.sponsorshipEmail;
  return { address, href: `mailto:${address}?subject=${encodeURIComponent(subjects[topic])}` };
}
