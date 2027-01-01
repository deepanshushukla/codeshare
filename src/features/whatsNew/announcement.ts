// The current "What's new" announcement. To announce something else, change
// the id (so everyone who dismissed the last one sees this one) and the copy.

export type WhatsNewItemId = 'python' | 'explore' | 'support';

export type WhatsNewItem = {
  id: WhatsNewItemId;
  title: string;
  pitch: string;
  // Button text; the Support card uses each channel's own label instead.
  action: string;
};

export const ANNOUNCEMENT = {
  id: '2027-01-python-explore-support',
  barText: 'New: Python rooms · Explore gallery · Support CodeShare',
  shortText: "What's new",
  items: [
    {
      id: 'python',
      title: 'Python rooms',
      pitch: 'Run Python with numpy, pandas and matplotlib right in the browser.',
      action: 'Start a Python room',
    },
    {
      id: 'explore',
      title: 'Explore',
      pitch: 'Browse rooms other people have published.',
      action: 'Browse the gallery',
    },
    {
      id: 'support',
      title: 'Support CodeShare',
      pitch: 'Chip in to keep it free.',
      action: 'Support',
    },
  ] satisfies WhatsNewItem[],
} as const;
