export interface Template { id: string; name: string; blurb: string; area: string; phases: string[]; starters: { title: string; estimate: number; priority?: 'must' | 'should' | 'could' }[] }
export const TEMPLATES: Template[] = [
  { id: 'business', name: 'Business launch', blurb: 'Idea to first customers', area: 'Business',
    phases: ['Validate the idea with real customers', 'Build the first version', 'Prepare the launch', 'Launch and win first customers', 'Grow and improve'],
    starters: [{ title: 'Write who the customer is and the problem in one page', estimate: 45, priority: 'must' }, { title: 'List 10 people to interview', estimate: 30 }, { title: 'Book 3 customer calls', estimate: 30 }] },
  { id: 'client', name: 'Client project', blurb: 'Scope, deliver, hand over', area: 'Business',
    phases: ['Discovery and scope', 'Build and deliver milestones', 'Review and hand over'],
    starters: [{ title: 'Confirm scope and deliverables in writing', estimate: 45, priority: 'must' }, { title: 'Break the work into milestones with dates', estimate: 60 }, { title: 'Send the client a kickoff plan', estimate: 30 }] },
  { id: 'fitness', name: 'Fitness transformation', blurb: 'Build the base, then push', area: 'Health',
    phases: ['Build the base habit', 'Increase intensity', 'Peak and maintain'],
    starters: [{ title: 'Record starting weight, measurements and a photo', estimate: 15, priority: 'must' }, { title: 'Plan three workouts for this week', estimate: 20 }, { title: 'Plan a simple weekly meal list', estimate: 30 }] },
  { id: 'exam', name: 'Exam or skill', blurb: 'Learn, practise, revise', area: 'Study',
    phases: ['Learn the basics', 'Practise and apply', 'Revise and test yourself'],
    starters: [{ title: 'List every topic and mark how confident you are', estimate: 45, priority: 'must' }, { title: 'Pick study materials and past papers', estimate: 30 }, { title: 'Build a weekly study schedule', estimate: 30 }] },
  { id: 'blank', name: 'Blank project', blurb: 'Start from scratch', area: 'Personal', phases: [], starters: [] },
];

/** Spread a template's phases over the months until the deadline (at most one phase per month). */
export function phaseMonths(phases: string[], months: number): { index: number; title: string }[] {
  const n = Math.min(phases.length, Math.max(1, months)); if (!phases.length) return [];
  return Array.from({ length: n }, (_, i) => { const idx = n === 1 ? 0 : Math.round((i * (phases.length - 1)) / (n - 1)); return { index: i, title: phases[idx] }; });
}
