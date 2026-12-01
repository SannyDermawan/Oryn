/** Single source for every outbound and in-app link. Check each target before release. */
const env = import.meta.env

export const links = {
  home: '/',
  howItWorks: '/#how-it-works',
  faq: '/#faq',
  app: '/app',
  tryExample: '/app?example=tasks',
  tryOrders: '/app?example=orders',
  paste: '/app?mode=paste',
  repo: (env.VITE_REPO_URL as string | undefined) || '/README.md',
  readme: (env.VITE_README_URL as string | undefined) || '/README.md',
  sdk: 'https://github.com/openminion/openminion',
  hackathon: 'https://docs.cortensor.network/community-and-ecosystem/hackathon/hackathon-5',
} as const
